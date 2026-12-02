-- ผังคลัง 3D (รอบ 1: ผังอย่างเดียว ยังไม่แตะยอดสต็อก)
-- ลำดับ: สาขา › ตึก › ชั้นอาคาร › ชั้นวาง (ระดับ × ช่อง) + โซนพื้น (ลิฟต์/ประตู/โต๊ะแพ็ก)
-- ทุกตารางลบแบบเก็บไว้ก่อน (deleted_at) → ถังขยะในหน้า /inventory/layout คืนได้
-- ตำแหน่ง/ขนาดเป็นเมตร นับจากมุมพื้น (0,0) · โซนสต็อก (RAW/FG…) ผูกที่ชั้นวาง (เจ้าของเลือกแบบ 2 · 2026-12-02)
-- อ่าน/เขียนผ่าน API /api/inventory/layout เท่านั้น (service role) → ปิดสิทธิ์ตรงจากเบราว์เซอร์

create table public.erp_wh_sites (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sort int not null default 0,
  grid_w numeric not null default 40,
  grid_d numeric not null default 28,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table public.erp_wh_buildings (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.erp_wh_sites(id),
  code text not null,
  name text not null,
  pos_x numeric not null default 0,
  pos_y numeric not null default 0,
  width numeric not null default 12,
  depth numeric not null default 8,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index erp_wh_buildings_site_idx on public.erp_wh_buildings(site_id);

create table public.erp_wh_floors (
  id uuid primary key default gen_random_uuid(),
  building_id uuid not null references public.erp_wh_buildings(id),
  name text not null,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index erp_wh_floors_building_idx on public.erp_wh_floors(building_id);

create table public.erp_wh_racks (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.erp_wh_floors(id),
  code text not null,
  pos_x numeric not null default 0,
  pos_y numeric not null default 0,
  width numeric not null default 3,
  depth numeric not null default 1,
  levels int not null default 4 check (levels between 1 and 12),
  bins int not null default 3 check (bins between 1 and 20),
  warehouse_id uuid references public.erp_playground_warehouses(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index erp_wh_racks_floor_idx on public.erp_wh_racks(floor_id);

create table public.erp_wh_floor_zones (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.erp_wh_floors(id),
  label text not null,
  kind text not null default 'other',
  pos_x numeric not null default 0,
  pos_y numeric not null default 0,
  width numeric not null default 3,
  depth numeric not null default 2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index erp_wh_floor_zones_floor_idx on public.erp_wh_floor_zones(floor_id);

alter table public.erp_wh_sites enable row level security;
alter table public.erp_wh_buildings enable row level security;
alter table public.erp_wh_floors enable row level security;
alter table public.erp_wh_racks enable row level security;
alter table public.erp_wh_floor_zones enable row level security;
revoke all on public.erp_wh_sites, public.erp_wh_buildings, public.erp_wh_floors, public.erp_wh_racks, public.erp_wh_floor_zones from anon, authenticated;
grant all on public.erp_wh_sites, public.erp_wh_buildings, public.erp_wh_floors, public.erp_wh_racks, public.erp_wh_floor_zones to service_role;
