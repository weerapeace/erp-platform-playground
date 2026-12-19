-- บอทไลน์รับของ: ประวัติข้อความที่บอทได้รับ + ทำไมไม่ตอบ (เจ้าของเลือก 2026-12-19 ข้อเสนอ 6) · เก็บ 30 วัน (cron stock-daily ลบเก่า)
create table if not exists public.online_receive_line_log (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  line_group_id text,
  line_user_id text,
  sender_name text,
  text text,
  is_trial boolean not null default false,
  outcome text not null,
  detail text
);
create index if not exists online_receive_line_log_created on public.online_receive_line_log (created_at desc);
alter table public.online_receive_line_log enable row level security;
revoke all on public.online_receive_line_log from anon, authenticated;
