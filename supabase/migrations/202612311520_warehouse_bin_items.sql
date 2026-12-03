-- ผังคลัง 3D: ของในช่องชั้นวาง (เจ้าของเลือก 2026-12-03: แบบ A รายการตามระดับ + แบบ B ตารางช่อง · ข้อเสนอ 1-6)
-- ของ 1 แถว = สินค้า 1 รายการ วางตรงในช่อง (ชั้นวาง + ระดับ + ช่อง) ไม่ต้องมีกล่อง · ของในกล่องยังเก็บใน erp_wh_boxes.contents เหมือนเดิม
-- แค่จดไว้ในผัง ยังไม่ตัด/เพิ่มสต็อกจริง (รอรอบผูกสต็อก)
-- ลบแบบเก็บไว้ก่อน (deleted_at) · RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API /api/inventory/layout เท่านั้น

create table if not exists public.erp_wh_bin_items (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.erp_wh_floors(id),
  rack_id uuid not null references public.erp_wh_racks(id),
  level int not null check (level between 1 and 12),
  bin int not null check (bin between 1 and 20),
  sku_id uuid,
  code text not null default '',
  name text not null default '',
  parent_code text,
  qty numeric not null default 1 check (qty > 0),
  unit text,
  image_url text,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists erp_wh_bin_items_floor_idx on public.erp_wh_bin_items(floor_id);
create index if not exists erp_wh_bin_items_rack_idx on public.erp_wh_bin_items(rack_id, level, bin);
alter table public.erp_wh_bin_items enable row level security;
revoke all on table public.erp_wh_bin_items from anon, authenticated;
