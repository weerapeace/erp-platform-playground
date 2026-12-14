-- บอทไลน์ Ref (เจ้าของเลือก 2026-12-14 · ข้อ 1-5) — หัวหน้าแท็กบอทในกลุ่ม + ส่งรูป → บอทถาม "รูปนี้คืออะไร" ด้วยปุ่มตอบด่วน
--   → เปิดงานใหม่ / Ref ของงานที่มี / Ref คอนเทนต์ (แผนในปฏิทิน) / ไม่ต้อง · ไม่มีใครตอบ = ค้างใน "กล่องจากไลน์" (ป๊อปตั้งค่า Workflow หน้า /tasks)
--   ค่าตั้งเก็บใน china_app_settings skey 'line_ref_bot' (ไม่มีตารางตั้งค่าใหม่) · โค้ด lib/line-ref-bot*.ts · docs/line-ref-bot.md
--   เปิดผ่าน API ฝั่ง server เท่านั้น (RLS ไม่มี policy + revoke anon/authenticated) — แบบเดียวกับ design_sheet_line_inbox

create table if not exists public.line_ref_batches (
  id uuid primary key default gen_random_uuid(),
  -- loose = รูปที่ยังไม่มีใครแท็ก (เก็บแค่ id ข้อความ ยังไม่ดึงรูป · ลบเองหลัง 1 วัน)
  -- open = แท็กแล้ว กำลังคุย/รอคนตอบ (= กล่องจากไลน์) · done = ทำเสร็จ · dismissed = ทิ้ง (กู้คืนได้)
  status text not null default 'loose' check (status in ('loose', 'open', 'done', 'dismissed')),
  -- ขั้นที่บอทถามค้างอยู่: collect = กำลังรับรูป · kind = ถามว่าคืออะไร · task = ถามว่างานไหน · date = ถามวัน
  step text not null default 'collect' check (step in ('collect', 'kind', 'task', 'date')),
  line_group_id text not null,
  bot_key text,
  sender_line_user_id text,
  sender_name text,
  erp_user_id uuid references public.user_profiles(id) on delete set null,   -- บัญชี ERP ของคนแท็ก (ผู้สร้างงาน)
  text_body text,                                         -- ข้อความที่ส่งมากับรูป = บรีฟ
  image_msg_ids jsonb not null default '[]'::jsonb,       -- id ข้อความรูปในไลน์ (ดึงรูปตอนจบชุด)
  image_keys jsonb not null default '[]'::jsonb,          -- R2 keys (line-ref/YYYY-MM/uuid.ext)
  fetched_msg_ids jsonb not null default '[]'::jsonb,     -- id รูปที่ดึงขึ้น R2 แล้ว (รูปที่ส่งตามมาหลังบอทถาม = ดึงตอนสร้าง)
  line_message_ids jsonb not null default '[]'::jsonb,    -- กันไลน์ส่งซ้ำ (redelivery)
  choice text check (choice in ('new_task', 'existing_task', 'content_ref', 'none')),
  task_id uuid references public.erp_creative_tasks(id) on delete set null,   -- งานที่จะแนบ (Ref ของงานที่มี)
  due_date date,
  result_kind text,                                       -- task / content / task_ref
  result_id uuid,
  result_no text,
  tagged_at timestamptz,
  asked_at timestamptz,
  last_message_at timestamptz not null default now(),     -- ภายใน "ช่วงรวมรูป" (ค่าเริ่ม 5 นาที) จากคนเดิม = ชุดเดียว
  done_at timestamptz,
  done_by uuid,
  done_by_name text,
  dismissed_at timestamptz,
  dismissed_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists line_ref_batches_status_idx on public.line_ref_batches (status, last_message_at desc);
create index if not exists line_ref_batches_msg_idx on public.line_ref_batches using gin (line_message_ids);
create index if not exists line_ref_batches_open_idx on public.line_ref_batches (line_group_id, sender_line_user_id, last_message_at desc);

alter table public.line_ref_batches enable row level security;
revoke all on table public.line_ref_batches from anon, authenticated;

-- รับข้อความ/รูปจากไลน์ทีละชิ้นแบบไม่ชนกัน (ล็อกต่อ กลุ่ม+คนส่ง)
--   ข้อความเดิมที่เคยรับแล้ว = duplicate
--   มีชุด (loose/open ที่ยังรับรูปอยู่) ของคนเดิม และข้อความล่าสุดไม่เกิน p_window_seconds → ต่อท้าย · แท็ก = เปลี่ยน loose เป็น open
--   ไม่มี → รูป/แท็ก = เปิดชุดใหม่ · ข้อความเฉย ๆ ที่ไม่มีชุด = ไม่เก็บ (คุยเล่น)
create or replace function public.line_ref_ingest(
  p_group text, p_bot text, p_sender text, p_sender_name text, p_erp_user uuid, p_message_id text,
  p_text text, p_image_msg_id text, p_tagged boolean, p_window_seconds int default 300
) returns table (batch_id uuid, batch_status text, duplicate boolean)
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid; v_status text;
  v_text text := nullif(btrim(coalesce(p_text, '')), '');
begin
  perform pg_advisory_xact_lock(hashtext('line_ref:' || coalesce(p_group, '') || ':' || coalesce(p_sender, '')));

  select b.id, b.status into v_id, v_status from line_ref_batches b
   where b.line_message_ids @> jsonb_build_array(p_message_id) limit 1;
  if v_id is not null then
    return query select v_id, v_status, true; return;
  end if;

  select b.id, b.status into v_id, v_status from line_ref_batches b
   where b.line_group_id = p_group and b.sender_line_user_id is not distinct from p_sender
     and b.status in ('loose', 'open')   -- รูปที่ส่งตามมาหลังบอทถามแล้ว ยังเข้าชุดเดิมถ้าอยู่ในช่วงรวมรูป
     and b.last_message_at > now() - make_interval(secs => p_window_seconds)
   order by b.last_message_at desc limit 1;

  if v_id is null then
    if p_image_msg_id is null and not coalesce(p_tagged, false) then
      return query select null::uuid, null::text, false; return;
    end if;
    delete from line_ref_batches where status = 'loose' and last_message_at < now() - interval '1 day';
    insert into line_ref_batches (status, line_group_id, bot_key, sender_line_user_id, sender_name, erp_user_id,
      text_body, image_msg_ids, line_message_ids, tagged_at)
    values (case when coalesce(p_tagged, false) then 'open' else 'loose' end, p_group, p_bot, p_sender, p_sender_name, p_erp_user,
      v_text,
      case when p_image_msg_id is null then '[]'::jsonb else jsonb_build_array(p_image_msg_id) end,
      jsonb_build_array(p_message_id),
      case when coalesce(p_tagged, false) then now() else null end)
    returning id, status into v_id, v_status;
    return query select v_id, v_status, false; return;
  end if;

  update line_ref_batches set
    status = case when coalesce(p_tagged, false) then 'open' else status end,
    tagged_at = case when coalesce(p_tagged, false) and tagged_at is null then now() else tagged_at end,
    text_body = case when v_text is null then text_body
                     when coalesce(text_body, '') = '' then v_text
                     else text_body || E'\n' || v_text end,
    image_msg_ids = case when p_image_msg_id is null then image_msg_ids else image_msg_ids || jsonb_build_array(p_image_msg_id) end,
    line_message_ids = line_message_ids || jsonb_build_array(p_message_id),
    erp_user_id = coalesce(erp_user_id, p_erp_user),
    sender_name = coalesce(sender_name, p_sender_name),
    last_message_at = now(), updated_at = now()
  where id = v_id
  returning status into v_status;
  return query select v_id, v_status, false;
end $$;

revoke all on function public.line_ref_ingest(text, text, text, text, uuid, text, text, text, boolean, int) from public, anon, authenticated;
grant execute on function public.line_ref_ingest(text, text, text, text, uuid, text, text, text, boolean, int) to service_role;
