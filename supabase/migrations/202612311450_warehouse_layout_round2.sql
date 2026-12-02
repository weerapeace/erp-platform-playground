-- ผังคลัง 3D รอบ 2 (เจ้าของเลือก 2026-12-02: เทมเพลต A · โครงอาคาร A · ประวัติผัง A · พิมพ์ A + ข้อเสนอ 1, 2, 3)
-- 1) โครงอาคารในชั้น: ผังภายใน/เสา/ประตู/หน้าต่าง/บันได (ผนังรอบตึกวาดให้เองจากขนาดตึก ไม่เก็บเป็นแถว)
--    ประตู/หน้าต่าง = กรอบบนแนวผนัง (ผนังรอบตึกอยู่นอกพื้น → ตำแหน่งติดลบได้ถึง -1 ม.)
-- 2) เทมเพลตชั้นวางของเรา (ชุดสำเร็จจากระบบอยู่ในโค้ด lib/warehouse-layout)
-- 3) ประวัติเวอร์ชันผังชั้น: ภาพผังทั้งชั้น (ชั้นวาง + โซนพื้น + โครงอาคาร) เก็บเป็น jsonb · ย้อนเวอร์ชัน = หน้าเว็บส่งชุดนั้นกลับไป save_floor
-- ทุกตารางลบแบบเก็บไว้ก่อน (deleted_at) · RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API /api/inventory/layout เท่านั้น

create table if not exists public.erp_wh_floor_parts (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.erp_wh_floors(id),
  kind text not null check (kind in ('wall', 'column', 'door', 'window', 'stairs')),
  label text not null default '',
  pos_x numeric not null default 0,
  pos_y numeric not null default 0,
  width numeric not null default 1,
  depth numeric not null default 0.2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists erp_wh_floor_parts_floor_idx on public.erp_wh_floor_parts(floor_id);
alter table public.erp_wh_floor_parts enable row level security;

create table if not exists public.erp_wh_rack_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  width numeric not null default 2,
  depth numeric not null default 0.6,
  levels int not null default 4 check (levels between 1 and 12),
  bins int not null default 3 check (bins between 1 and 20),
  level_heights numeric[],
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  warehouse_id uuid references public.erp_playground_warehouses(id),
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.erp_wh_rack_templates enable row level security;

create table if not exists public.erp_wh_floor_versions (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null references public.erp_wh_floors(id),
  label text not null default '',
  auto boolean not null default false,
  snapshot jsonb not null,
  rack_count int not null default 0,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists erp_wh_floor_versions_floor_idx on public.erp_wh_floor_versions(floor_id, created_at desc);
alter table public.erp_wh_floor_versions enable row level security;
