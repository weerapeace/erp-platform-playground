-- แผน vs จริง ของหน้ากระแสเงินสด (ข้อเสนอ 4 · เจ้าของอนุญาต 2026-12-08)
-- ทุกเช้าจดว่า "ระบบคาดว่าแต่ละวันจะมีเงินเข้า-ออกเท่าไร" ไว้ 1 แถวต่อวัน แล้วเทียบกับยอดที่ปิดไปจริง (จ่าย/รับแล้ว หรือยกเลิก)
-- planned  = { "<บริษัท>": { "overdue": [เข้า, ออก], "YYYY-MM-DD": [เข้า, ออก], ... } }  บริษัท = all | id บริษัท | none
-- settled  = { "<บริษัท>": [เข้า, ออก] }  ยอดที่หายไปจากรายการค้างตั้งแต่รอบก่อน (null = รอบแรก ยังไม่มีอะไรให้เทียบ)
-- open_keys = รายการค้างของรอบนี้ (ใช้คิด settled ของรอบถัดไป) — เก็บเฉพาะแถวล่าสุด แถวเก่าล้างเป็น null ให้ตารางเล็ก
-- ไม่เก็บชื่อคู่ค้า/เลขเอกสาร · อ่าน/เขียนผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น (เปิด RLS ไม่มี policy = anon/ผู้ใช้ทั่วไปแตะตรงไม่ได้)
create table if not exists public.cashflow_forecast_snapshots (
  snap_date      date primary key,
  prev_snap_date date,
  planned        jsonb not null default '{}'::jsonb,
  settled        jsonb,
  open_keys      jsonb,
  event_count    integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.cashflow_forecast_snapshots enable row level security;
revoke all on public.cashflow_forecast_snapshots from anon, authenticated;

comment on table public.cashflow_forecast_snapshots is 'แผน vs จริง กระแสเงินสด — จดแผนทุกเช้า 1 แถว/วัน (lib/cashflow-snapshot-server · docs/cashflow.md)';
