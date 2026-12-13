-- จ่ายงานเหมา: QR ชุดงานพร้อมเบิก + บัตรพนักงาน RFID (เจ้าของเลือก 2026-12-13: แบบ A + ข้อเสนอ 1,2,3,4,6)
-- 1) employee_cards   = เลขบัตร RFID ของพนักงาน (แยกตาราง ไม่ใส่ใน employees — กันหลุดไปกับหน้าที่อ่านข้อมูลพนักงานทั่วไป)
--    1 คน = บัตรใช้งานได้ 1 ใบ · 1 บัตร = 1 คน · ยกเลิก = เก็บประวัติไว้ (revoked_at) ไม่ลบแถว
-- 2) piecework_bundles = ชุดงานพร้อมเบิก (ใบสั่งผลิต + งาน + จำนวน) รหัส PWB-0001 พิมพ์เป็น QR แปะกองงาน
--    เบิก = สร้างแถว mo_piecework (รอหัวหน้ายืนยัน) โดย batch_id = claim_batch_id
--    สถานะ "เบิกแล้ว" ดูจากแถว mo_piecework ที่ยังใช้อยู่ของ claim_batch_id — หัวหน้าปัดตก = ชุดกลับมาเบิกได้เอง
--    ลบ = deleted_at (ถังขยะ กู้คืนได้)
-- ทั้ง 2 ตาราง: เซิร์ฟเวอร์อ่าน/เขียนด้วย service role เท่านั้น
-- ลงฐานข้อมูลแล้ว (execute_sql) · รันซ้ำได้

create table if not exists public.employee_cards (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  card_uid text not null,
  bound_at timestamptz not null default now(),
  bound_by uuid,
  bound_by_name text,
  revoked_at timestamptz,
  revoked_by uuid,
  revoked_by_name text,
  revoke_reason text,
  last_used_at timestamptz
);
create unique index if not exists employee_cards_uid_active_uq on public.employee_cards (upper(card_uid)) where revoked_at is null;
create unique index if not exists employee_cards_emp_active_uq on public.employee_cards (employee_id) where revoked_at is null;
create index if not exists employee_cards_emp_idx on public.employee_cards (employee_id);
alter table public.employee_cards enable row level security;
revoke all on public.employee_cards from anon, authenticated;

create table if not exists public.piecework_bundles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  group_id uuid not null,
  mo_no text not null,
  jobs jsonb not null default '[]'::jsonb,
  qty numeric not null check (qty > 0),
  seq integer not null default 1,
  total integer not null default 1,
  note text,
  claim_batch_id uuid,
  claimed_by uuid,
  claimed_name text,
  claimed_at timestamptz,
  claimed_station_id uuid,
  claimed_leader_id uuid,
  claimed_leader_name text,
  deleted_at timestamptz,
  deleted_by uuid,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists piecework_bundles_mo_idx on public.piecework_bundles (mo_no) where deleted_at is null;
create index if not exists piecework_bundles_claim_idx on public.piecework_bundles (claim_batch_id) where claim_batch_id is not null;
create index if not exists piecework_bundles_group_idx on public.piecework_bundles (group_id);
alter table public.piecework_bundles enable row level security;
revoke all on public.piecework_bundles from anon, authenticated;
