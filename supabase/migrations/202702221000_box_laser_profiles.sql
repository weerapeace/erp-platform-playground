-- 📦 Box Studio — ค่าเครื่องตัดเลเซอร์ (เจ้าของเลือก 2026-12-21: ไฟล์ตัดเลเซอร์ ข้อเสนอ 2 "ตั้งค่าเครื่องเก็บไว้ ทุกคนใช้ร่วมกัน")
-- ทำไมต้องเป็นตารางใหม่: ยังไม่มีตารางไหนเก็บขนาดแท่น/ชดเชยลำแสง/วิธีทำรอยพับของเครื่องเลเซอร์ (box_cost_rates = ราคา · box_materials = กระดาษ)
-- RLS เปิดไม่มี policy = อ่าน/เขียนผ่าน API เท่านั้น (/api/box-studio/laser-profiles → crud-resource-api: guardApi + audit)
-- ลบ = เก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้
create table if not exists public.box_laser_profiles (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  name_en      text,
  bed_w        numeric(7,1) not null check (bed_w >= 50 and bed_w <= 5000),
  bed_h        numeric(7,1) not null check (bed_h >= 50 and bed_h <= 5000),
  format       text not null default 'svg' check (format in ('svg','dxf','both')),
  kerf         numeric(5,2) not null default 0.1 check (kerf >= 0 and kerf <= 2),
  crease_mode  text not null default 'score' check (crease_mode in ('score','perf','off')),
  perf_cut     numeric(5,2) not null default 3 check (perf_cut >= 0.3 and perf_cut <= 50),
  perf_gap     numeric(5,2) not null default 2 check (perf_gap >= 0.3 and perf_gap <= 50),
  margin       numeric(6,1) not null default 5 check (margin >= 0 and margin <= 100),
  gap          numeric(6,1) not null default 3 check (gap >= 0 and gap <= 100),
  dedupe       boolean not null default true,
  settings     jsonb,
  note         text,
  sort_order   integer not null default 100,
  is_active    boolean not null default true,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.box_laser_profiles is 'Box Studio: ค่าเครื่องตัดเลเซอร์ (แท่น ชดเชยลำแสง รอยพับ ค่าพลัง/ความเร็วแนะนำ) · แผงส่งออก > ไฟล์ตัดเลเซอร์ · ใครทำอะไรดูจาก audit_logs';
create index if not exists box_laser_profiles_active_idx on public.box_laser_profiles (is_active, sort_order, name);
alter table public.box_laser_profiles enable row level security;
revoke all on public.box_laser_profiles from anon, authenticated;
