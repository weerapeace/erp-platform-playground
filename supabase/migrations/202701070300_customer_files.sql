-- ไฟล์จากลูกค้า (รอบ 6 คลังไฟล์กลาง · เจ้าของเลือก 2026-12-06)
--   บอทในกลุ่มแชตลูกค้า (LINE ตอนนี้ · ช่องทางอื่นเพิ่มได้ด้วย channel) เห็นไฟล์ที่ลูกค้าส่ง → เก็บลงคลังเอง
--   1 กลุ่ม = 1 ลูกค้า (customer_file_groups) · 1 การส่ง (ส่งรัวในช่วงเวลาเดียว) = 1 อัลบั้ม (customer_file_submissions)
--   ไฟล์แต่ละชิ้น + เหตุผลที่บอทเก็บ/ไม่เก็บ (customer_file_items = log) · ตัวไฟล์จริงเป็นแถวใน assets (source='customer_file')
--   ทุกตาราง RLS เปิด ไม่มี policy · เข้าผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น

create table if not exists public.customer_file_groups (
  id uuid primary key default gen_random_uuid(),
  channel text not null default 'line',
  bot_key text,
  external_id text not null,
  name text,
  partner_id uuid references public.partners_v2(id) on delete set null,
  so_order_id uuid references public.so_orders(id) on delete set null,
  reply_on boolean not null default true,
  active boolean not null default true,
  linked_by text,
  linked_at timestamptz,
  last_text text,
  last_text_at timestamptz,
  last_text_sender text,
  last_file_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_file_groups_ext_uniq unique (channel, external_id)
);

create table if not exists public.customer_file_submissions (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.customer_file_groups(id) on delete cascade,
  partner_id uuid references public.partners_v2(id) on delete set null,
  so_order_id uuid references public.so_orders(id) on delete set null,
  channel text not null default 'line',
  title text,
  sender_name text,
  message_text text,
  started_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  file_count int not null default 0,
  replied_count int not null default 0,
  notified_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists customer_file_submissions_group_idx on public.customer_file_submissions (group_id, last_at desc);
create index if not exists customer_file_submissions_partner_idx on public.customer_file_submissions (partner_id, started_at desc);
create index if not exists customer_file_submissions_so_idx on public.customer_file_submissions (so_order_id) where so_order_id is not null;

create table if not exists public.customer_file_items (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid references public.customer_file_submissions(id) on delete set null,
  group_id uuid references public.customer_file_groups(id) on delete set null,
  asset_id uuid references public.assets(id) on delete set null,
  channel text not null default 'line',
  external_message_id text not null,
  message_type text,
  original_name text,
  ext text,
  mime text,
  size_bytes bigint,
  sender_ref text,
  sender_name text,
  message_text text,
  reply_token text,
  status text not null default 'queued'
    check (status in ('queued','processing','stored','drive','pending_drive','skipped','failed')),
  storage text check (storage in ('r2','drive')),
  drive_file_id text,
  drive_url text,
  temp_r2_key text,
  reason text,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_file_items_msg_uniq unique (channel, external_message_id)
);
create index if not exists customer_file_items_status_idx on public.customer_file_items (status, updated_at);
create index if not exists customer_file_items_sub_idx on public.customer_file_items (submission_id);

alter table public.customer_file_groups enable row level security;
alter table public.customer_file_submissions enable row level security;
alter table public.customer_file_items enable row level security;
revoke all on public.customer_file_groups, public.customer_file_submissions, public.customer_file_items from anon, authenticated;

-- หา/เปิดอัลบั้มของการส่งครั้งนี้ (ล็อกต่อกลุ่ม กันส่งรัวพร้อมกันแตกเป็น 2 อัลบั้ม)
--   ไฟล์ใหม่ภายใน p_window_min นาทีจากชิ้นล่าสุดของกลุ่ม = อัลบั้มเดิม · p_force_new (ลูกค้าพิมพ์ "งานใหม่") = เปิดอัลบั้มใหม่
create or replace function public.customer_file_submission_for(
  p_group uuid, p_window_min int, p_force_new boolean, p_sender text, p_text text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  g record;
begin
  perform pg_advisory_xact_lock(hashtextextended('customer_file:' || p_group::text, 0));
  select partner_id, so_order_id into g from customer_file_groups where id = p_group;
  if not coalesce(p_force_new, false) then
    select id into v_id from customer_file_submissions
      where group_id = p_group and deleted_at is null
        and last_at > now() - make_interval(mins => greatest(1, coalesce(p_window_min, 10)))
      order by last_at desc limit 1;
  end if;
  if v_id is null then
    insert into customer_file_submissions (group_id, partner_id, so_order_id, sender_name, message_text, file_count)
      values (p_group, g.partner_id, g.so_order_id, nullif(p_sender, ''), nullif(p_text, ''), 1)
      returning id into v_id;
  else
    update customer_file_submissions
      set last_at = now(), file_count = file_count + 1, updated_at = now(),
          sender_name = coalesce(sender_name, nullif(p_sender, '')),
          message_text = case
            when nullif(p_text, '') is null then message_text
            when message_text is null then p_text
            when position(p_text in message_text) > 0 then message_text
            else left(message_text || E'\n' || p_text, 2000) end
      where id = v_id;
  end if;
  return v_id;
end $$;
revoke all on function public.customer_file_submission_for(uuid, int, boolean, text, text) from public, anon, authenticated;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
 ('customer_files.view',   'ดูไฟล์จากลูกค้า',          'คลังไฟล์ (Assets)', 'เห็นไฟล์/รูปที่ลูกค้าส่งในกลุ่มแชต (ข้อมูลส่วนตัวของลูกค้า)', false, 2460),
 ('customer_files.manage', 'จัดการไฟล์จากลูกค้า',       'คลังไฟล์ (Assets)', 'ผูกกลุ่มแชตกับลูกค้า/ใบสั่งขาย · ตั้งค่าการเก็บ · ย้าย/เปลี่ยนชื่อ/ลบอัลบั้ม', true, 2461)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
 ('admin','customer_files.view'), ('admin','customer_files.manage'),
 ('manager','customer_files.view'), ('manager','customer_files.manage')
on conflict do nothing;
