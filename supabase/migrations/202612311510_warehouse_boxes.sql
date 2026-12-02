-- ผังคลัง 3D: กองกล่อง (เจ้าของเลือก 2026-12-02: กองแบบ A ซ้อนทีละกล่อง · ของในกล่อง = เลือกสินค้าจากระบบ · ขนาดสำเร็จ + ตั้งเอง + บันทึกขนาดใหม่
--   + ข้อเสนอ 1 ค้นสินค้าแล้วไฮไลต์กล่อง · 2 รหัส BX + ป้าย QR · 3 ย้าย/ยุบกอง · 5 กล่องในช่องชั้นวาง · 6 สีตามสินค้า)
-- กล่อง 1 ใบ = อยู่ในกอง (stack_id = วัตถุชนิดกองกล่อง) หรือในช่องชั้นวาง (rack_id + level + bin) อย่างใดอย่างหนึ่ง · layer = ชั้นที่ (1 = ล่างสุด)
-- ของในกล่อง (contents) = [{sku_id, code, name, parent_code, qty, unit}] — แค่จดไว้ ยังไม่ตัด/เพิ่มสต็อกจริง (รอรอบใส่ของเข้าช่อง)
-- ลบแบบเก็บไว้ก่อน (deleted_at) · RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API /api/inventory/layout เท่านั้น

create sequence if not exists public.erp_wh_box_code_seq;

create table if not exists public.erp_wh_boxes (
  id uuid primary key default gen_random_uuid(),
  code text not null unique default ('BX-' || lpad(nextval('public.erp_wh_box_code_seq')::text, 4, '0')),
  floor_id uuid not null references public.erp_wh_floors(id),
  stack_id uuid references public.erp_wh_floor_items(id),
  rack_id uuid references public.erp_wh_racks(id),
  level int check (level is null or level between 1 and 12),
  bin int check (bin is null or bin between 1 and 20),
  layer int not null default 1 check (layer between 1 and 50),
  w_cm numeric not null default 40 check (w_cm between 5 and 300),
  d_cm numeric not null default 30 check (d_cm between 5 and 300),
  h_cm numeric not null default 25 check (h_cm between 5 and 300),
  size_name text not null default '',
  color text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  contents jsonb not null default '[]'::jsonb,
  note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((stack_id is not null and rack_id is null) or (stack_id is null and rack_id is not null and level is not null and bin is not null))
);
create index if not exists erp_wh_boxes_floor_idx on public.erp_wh_boxes(floor_id);
create index if not exists erp_wh_boxes_stack_idx on public.erp_wh_boxes(stack_id);
create index if not exists erp_wh_boxes_rack_idx on public.erp_wh_boxes(rack_id);
alter table public.erp_wh_boxes enable row level security;

create table if not exists public.erp_wh_box_sizes (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  w_cm numeric not null check (w_cm between 5 and 300),
  d_cm numeric not null check (d_cm between 5 and 300),
  h_cm numeric not null check (h_cm between 5 and 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
alter table public.erp_wh_box_sizes enable row level security;
-- เลขรหัสกล่องเดินจาก API (service role) เท่านั้น
revoke all on sequence public.erp_wh_box_code_seq from anon, authenticated;
