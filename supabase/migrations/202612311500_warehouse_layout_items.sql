-- ผังคลัง 3D รอบ 2.5 (เจ้าของเลือก 2026-12-02): โซนพื้นเป็นโมเดลตามชนิด + คลังวัตถุ (ตู้ ล็อกเกอร์ pegboard โต๊ะ ชั้นเลื่อน พาเลท ฯลฯ)
-- 1) erp_wh_floor_zones.style = แบบย่อยของโซน: ลิฟต์/บันได up|down|elevator · ทางเดิน both|fwd|back (ไม่ใส่ = ค่าเริ่ม)
-- 2) erp_wh_floor_items = วัตถุในชั้น: ชนิด · ป้าย/รหัส · ตำแหน่ง/ขนาด (เมตร) · สูง · ยกจากพื้น (elev: วางบนโต๊ะ) · หันหน้า (rot 0-3) · สี
--    ตู้/ล็อกเกอร์/pegboard/ชั้นเลื่อน มีระดับ × ช่อง (รหัสช่องแบบเดียวกับชั้นวาง · ข้อเสนอ 4)
-- ลบแบบเก็บไว้ก่อน (deleted_at) · RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API /api/inventory/layout เท่านั้น

alter table public.erp_wh_floor_zones add column if not exists style text;

create table if not exists public.erp_wh_floor_items (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.erp_wh_floors(id),
  kind text not null,
  label text not null default '',
  pos_x numeric not null default 0,
  pos_y numeric not null default 0,
  width numeric not null default 1,
  depth numeric not null default 1,
  height numeric not null default 1,
  elev numeric not null default 0,
  rot int not null default 0 check (rot between 0 and 3),
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  levels int not null default 1 check (levels between 1 and 12),
  bins int not null default 1 check (bins between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists erp_wh_floor_items_floor_idx on public.erp_wh_floor_items(floor_id);
alter table public.erp_wh_floor_items enable row level security;
