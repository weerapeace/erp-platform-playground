-- บอทไลน์รับของออนไลน์ (เจ้าของสั่ง 2026-12-19 · แบบ B ยืนยัน 2 ครั้ง)
-- จำ "ขั้นที่ค้างอยู่" ของแต่ละแชต: บอทถามตัวไหน · รอ "ใช่" ขั้นไหน · ใบรับที่บันทึกแล้ว (ย้อนได้ใน 10 นาที)
-- ไม่แตะสต็อก — สต็อกเดินผ่าน lib/online-receive-server (ของเดิม) · ใช้ฝั่ง server เท่านั้น (ปิด anon/authenticated)
create table if not exists public.online_receive_line_sessions (
  id uuid primary key default gen_random_uuid(),
  line_group_id text not null,
  line_user_id text not null,
  erp_user_id uuid,
  sender_name text,
  raw_text text,
  step text not null default 'pick' check (step in ('pick','confirm_qc','confirm_online','done','cancelled','undone')),
  good integer not null default 0 check (good >= 0),
  bad jsonb not null default '[]'::jsonb,
  candidates jsonb not null default '[]'::jsonb,
  mo_id uuid,
  attachments text[] not null default '{}',
  receipt_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists online_receive_line_sessions_chat_idx on public.online_receive_line_sessions (line_group_id, line_user_id, updated_at desc);
alter table public.online_receive_line_sessions enable row level security;
revoke all on public.online_receive_line_sessions from anon, authenticated;
