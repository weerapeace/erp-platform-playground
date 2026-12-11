-- จ่ายงานเหมา 3 แบบ (2026-12-11 เจ้าของเลือก): พนักงานจ่ายเองที่ "จุดจ่ายงาน" + คิวรอยืนยัน + คิวรอใส่ราคา
-- เหตุผล:
--   1) status ใหม่ 'awaiting_confirm' = พนักงานบันทึกเองจากจุดจ่ายงาน/ใบจดงาน รอหัวหน้ายืนยัน → ยืนยันแล้วเป็น 'pending' (เหมือนแอดมินจ่าย)
--      ปัดตก = status 'rejected' + is_active false (เก็บไว้ ย้อนได้) · รายงานค่าแรงนับเฉพาะ status 'done' อยู่แล้ว → รอยืนยันไม่ถูกนับ
--   2) needs_rate = ยังไม่มีราคา (งานใหม่ที่พนักงานเพิ่มเอง/ไม่รู้ราคา) — แยกจากสถานะงาน เพราะงานเดินต่อได้ระหว่างรอราคา
--      รายงานค่าแรงต้องข้ามแถว needs_rate = true จนกว่าแอดมินใส่ราคา
--   3) source/station_id/confirmed_* = ที่มาของแถว + ใครยืนยัน (ตรวจย้อนได้)
--   4) erp_dispatch_stations = อุปกรณ์จุดจ่ายงานที่แอดมินผูกไว้ (โทเคนเก็บแบบ hash เหมือนทีวีโรงงาน · ยกเลิกได้ทันที)
--      โทเคนนี้ทำได้แค่ อ่านใบงาน/รายชื่อ/งาน + บันทึกแถว 'awaiting_confirm' เท่านั้น
alter table public.mo_piecework
  add column if not exists needs_rate boolean not null default false,
  add column if not exists source text not null default 'admin',
  add column if not exists station_id uuid,
  add column if not exists confirmed_by uuid,
  add column if not exists confirmed_at timestamptz;

create index if not exists mo_piecework_status_active_idx on public.mo_piecework (status) where is_active;
create index if not exists mo_piecework_needs_rate_idx on public.mo_piecework (needs_rate) where needs_rate and is_active;

create table if not exists public.erp_dispatch_stations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  token_hash text not null unique,
  token_hint text,
  last_seen_at timestamptz,
  last_agent text,
  revoked_at timestamptz,
  deleted_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now()
);
alter table public.erp_dispatch_stations enable row level security;
revoke all on public.erp_dispatch_stations from anon, authenticated;
