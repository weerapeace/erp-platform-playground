-- คลัง 3D รอบ 1.5 (เจ้าของสั่ง 2026-12-02): ตั้งสีได้ + ความสูงแต่ละระดับไม่เท่ากัน
-- 1) ชั้นวาง: color = สีเฉพาะตัว (ว่าง = ใช้สีตามโซนสต็อก) · level_heights = ความสูงแต่ละระดับ (เมตร, ล่าง→บน · ว่าง = เท่ากันหมด)
-- 2) สีของโซนสต็อก (FG/RAW/WIP…) เป็นค่าตั้งของหน้าคลัง 3D — แยกตารางเล็ก ไม่แตะตารางคลังสินค้าหลัก
--    ไม่มีแถว = ใช้สีเริ่มต้นตามประเภทโซน (lib/warehouse-layout STOCK_KIND_COLOR)
alter table public.erp_wh_racks
  add column if not exists color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists level_heights numeric[];

create table if not exists public.erp_wh_zone_colors (
  warehouse_id uuid primary key references public.erp_playground_warehouses(id),
  color text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  updated_at timestamptz not null default now()
);
alter table public.erp_wh_zone_colors enable row level security;
-- RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API /api/inventory/layout เท่านั้น (เหมือนตารางผังอื่น)
