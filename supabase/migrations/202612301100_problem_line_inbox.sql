-- กล่อง "เรื่องจากไลน์" ของแท็บปัญหา /order-ops/returns?tab=problems (เจ้าของเลือก 2026-11-30: แบบ A + ข้อเสนอ 1-5)
-- คนส่งต่อแชทลูกค้า (ข้อความ + รูป) เข้ากลุ่มไลน์ "แจ้งปัญหาออเดอร์" (slot problem_intake) → บอทเก็บเป็นร่างที่นี่
--   → ทีมกด "เปิดเรื่อง" ในแท็บปัญหา → ได้ after_sales_cases kind problem จริง
-- แบบเดียวกับกล่องงานออกแบบจากไลน์ (design_sheet_line_inbox) แต่แยกตาราง ไม่แตะงาน design
-- เปิดผ่าน API /api/order-ops/problems/line-inbox เท่านั้น (RLS ไม่มี policy + revoke anon/authenticated)

create table if not exists public.order_problem_line_inbox (
  id uuid primary key default gen_random_uuid(),
  status text not null default 'pending' check (status in ('pending', 'converted', 'rejected', 'merged')),
  source text not null default 'line' check (source in ('line', 'manual')),
  text_body text,
  image_keys jsonb not null default '[]'::jsonb,          -- R2 keys (problem-inbox/YYYY-MM/uuid.ext)
  image_hashes jsonb not null default '[]'::jsonb,        -- sha256 — ป้าย "อาจซ้ำ" รูปเดิม
  line_message_ids jsonb not null default '[]'::jsonb,    -- กันไลน์ส่งซ้ำ
  line_group_id text,
  sender_line_user_id text,
  sender_name text,
  parsed jsonb,                                           -- เลขที่แยกได้ {orders, trackings, phones, type} (lib/order-problems parsePastedProblem)
  order_id uuid references public.platform_orders(id) on delete set null,   -- ออเดอร์ที่จับคู่ได้
  order_no text,
  problem_case_id uuid references public.after_sales_cases(id) on delete set null,   -- เปิดเรื่องแล้ว / รวมเข้าเรื่องนี้
  converted_at timestamptz,
  converted_by uuid,
  converted_by_name text,
  rejected_at timestamptz,
  rejected_by text,                                       -- ชื่อคน หรือ 'ระบบ' (ข้อความคุยเล่น ย้ายเอง)
  reject_reason text,
  merged_into uuid references public.order_problem_line_inbox(id) on delete set null,
  merged_at timestamptz,
  merged_by uuid,
  merged_by_name text,
  replied_at timestamptz,
  replied_images int,
  replied_text boolean not null default false,
  last_message_at timestamptz not null default now(),
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists order_problem_line_inbox_status_idx on public.order_problem_line_inbox (status, created_at desc);
create index if not exists order_problem_line_inbox_msg_idx on public.order_problem_line_inbox using gin (line_message_ids);
create index if not exists order_problem_line_inbox_open_idx on public.order_problem_line_inbox (line_group_id, sender_line_user_id, last_message_at desc);
create index if not exists order_problem_line_inbox_case_idx on public.order_problem_line_inbox (problem_case_id);

alter table public.order_problem_line_inbox enable row level security;
revoke all on table public.order_problem_line_inbox from anon, authenticated;

-- รับข้อความ/รูปทีละชิ้นแบบไม่ชนกัน (ล็อกต่อ กลุ่ม+คนส่ง)
--   ข้อความเดิมที่เคยรับ = duplicate · p_force_new (ขึ้นต้น "เรื่องใหม่") = เปิดร่างใหม่เสมอ
--   มีร่างของคนเดิมที่ยังรอ (หรือที่ระบบย้ายเอง) และข้อความล่าสุดไม่เกิน p_window_seconds → ต่อท้าย · ไม่มี → ร่างใหม่
create or replace function public.problem_line_inbox_ingest(
  p_group text, p_sender text, p_sender_name text, p_message_id text,
  p_text text, p_image_key text, p_image_hash text, p_window_seconds int default 300, p_force_new boolean default false
) returns table (inbox_id uuid, is_new boolean, had_text boolean, prev_status text, duplicate boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_had_text boolean; v_status text;
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  perform pg_advisory_xact_lock(hashtext('problem_line_inbox:' || coalesce(p_group, '') || ':' || coalesce(p_sender, '')));

  select i.id into v_id from order_problem_line_inbox i where i.line_message_ids @> jsonb_build_array(p_message_id) limit 1;
  if v_id is not null then
    return query select v_id, false, true, null::text, true; return;
  end if;

  if not coalesce(p_force_new, false) then
    select i.id, coalesce(i.text_body, '') <> '', i.status into v_id, v_had_text, v_status
      from order_problem_line_inbox i
     where i.source = 'line' and i.line_group_id = p_group and i.sender_line_user_id is not distinct from p_sender
       and (i.status = 'pending' or (i.status = 'rejected' and i.rejected_by = 'ระบบ'))
       and i.last_message_at > now() - make_interval(secs => p_window_seconds)
     order by i.last_message_at desc limit 1;
  end if;

  if v_id is null then
    insert into order_problem_line_inbox (source, text_body, image_keys, image_hashes, line_message_ids,
      line_group_id, sender_line_user_id, sender_name, created_by)
    values ('line', v_text,
      case when p_image_key is null then '[]'::jsonb else jsonb_build_array(p_image_key) end,
      case when p_image_hash is null then '[]'::jsonb else jsonb_build_array(p_image_hash) end,
      jsonb_build_array(p_message_id), p_group, p_sender, p_sender_name, coalesce(p_sender_name, 'line'))
    returning id into v_id;
    return query select v_id, true, false, 'pending'::text, false; return;
  end if;

  update order_problem_line_inbox set
    text_body = case when v_text is null then text_body
                     when coalesce(text_body, '') = '' then v_text
                     else text_body || E'\n' || v_text end,
    image_keys = case when p_image_key is null then image_keys else image_keys || jsonb_build_array(p_image_key) end,
    image_hashes = case when p_image_hash is null then image_hashes else image_hashes || jsonb_build_array(p_image_hash) end,
    line_message_ids = line_message_ids || jsonb_build_array(p_message_id),
    sender_name = coalesce(sender_name, p_sender_name),
    last_message_at = now(), updated_at = now()
  where id = v_id;
  return query select v_id, false, v_had_text, v_status, false;
end $$;

revoke all on function public.problem_line_inbox_ingest(text, text, text, text, text, text, text, int, boolean) from public, anon, authenticated;
grant execute on function public.problem_line_inbox_ingest(text, text, text, text, text, text, text, int, boolean) to service_role;

-- "รวมกับเรื่อง…" ร่างนี้เข้าร่างอื่นที่ยังรอ (ล็อก 2 แถว · ต่อข้อความ/รูป/เลขข้อความไลน์ท้ายปลายทาง) → ร่างต้นทาง merged
create or replace function public.problem_line_inbox_merge(p_source uuid, p_target uuid, p_actor_id uuid, p_actor_name text)
returns table (ok boolean, error text, images int, had_text boolean)
language plpgsql security definer set search_path = public as $$
declare s record; t record;
begin
  if p_source = p_target then return query select false, 'เลือกเรื่องอื่นที่จะรวม'::text, 0, false; return; end if;
  select * into s from order_problem_line_inbox where id = p_source for update;
  select * into t from order_problem_line_inbox where id = p_target for update;
  if s.id is null or t.id is null then return query select false, 'ไม่พบเรื่องในกล่อง'::text, 0, false; return; end if;
  if s.status <> 'pending' then return query select false, 'เรื่องนี้ไม่ได้รอเปิดเรื่องแล้ว'::text, 0, false; return; end if;
  if t.status <> 'pending' then return query select false, 'ปลายทางไม่ได้รอเปิดเรื่องแล้ว — เลือกเรื่องอื่น'::text, 0, false; return; end if;
  update order_problem_line_inbox set
    text_body = case when coalesce(s.text_body, '') = '' then text_body
                     when coalesce(text_body, '') = '' then s.text_body
                     else text_body || E'\n' || s.text_body end,
    image_keys = image_keys || s.image_keys,
    image_hashes = image_hashes || s.image_hashes,
    line_message_ids = line_message_ids || s.line_message_ids,
    updated_at = now()
  where id = p_target;
  update order_problem_line_inbox set
    status = 'merged', merged_into = p_target, merged_at = now(), merged_by = p_actor_id, merged_by_name = p_actor_name, updated_at = now()
  where id = p_source;
  return query select true, null::text, jsonb_array_length(s.image_keys), coalesce(s.text_body, '') <> '';
end $$;

revoke all on function public.problem_line_inbox_merge(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.problem_line_inbox_merge(uuid, uuid, uuid, text) to service_role;
