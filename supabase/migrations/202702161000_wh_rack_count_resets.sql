-- คลัง 3D × นับสต๊อก: "เปิดให้นับใหม่" ต่อชั้นวาง/ตู้ (เจ้าของเลือก 2026-12-16 ข้อเสนอ 6)
--   หัวหน้ากดเปิดให้นับใหม่ → ผลนับก่อน reopened_at ไม่นับเป็นสถานะของชั้นวางนั้นแล้ว (ประวัติรอบนับเดิมยังอยู่ครบ)
--   ย้อนได้ = ใส่ undone_at (ไม่ลบแถว) · อ่าน/เขียนผ่าน /api/inventory/count/racks (service role) เท่านั้น
create table if not exists public.erp_wh_rack_count_resets (
  id uuid primary key default gen_random_uuid(),
  holder_id uuid not null,
  floor_id uuid not null,
  reopened_at timestamptz not null default now(),
  reopened_by text,
  reason text,
  undone_at timestamptz,
  undone_by text
);
create index if not exists erp_wh_rack_count_resets_floor_idx on public.erp_wh_rack_count_resets (floor_id, reopened_at desc);
alter table public.erp_wh_rack_count_resets enable row level security;
revoke all on public.erp_wh_rack_count_resets from anon, authenticated;
