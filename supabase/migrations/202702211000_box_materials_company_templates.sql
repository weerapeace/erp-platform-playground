-- 📦 Box Studio รอบ 1 (คลังแบบ) — ตารางวัสดุ + แบบของบริษัท
--
-- เจ้าของเลือก 2026-12-21 (widget รอบ 1: แบบ A + ข้อเสนอ 1, 2, 3, 4)
--   ข้อ 1 = ตารางวัสดุแก้เองได้ (แอดมิน) · ข้อ 3 = แบบของบริษัท ทุกคนที่มีสิทธิ์แก้ใช้ร่วมกัน แก้/ลบเก็บถังขยะ/กู้คืนได้
-- ทำไมต้องเป็นตารางใหม่:
--   box_materials — ยังไม่มีตารางไหนเก็บ "ความหนา + ค่าเผื่อพับ" ของกระดาษกล่อง (ตารางราคา box_cost_rates เก็บแค่ราคา/ขนาดแผ่น)
--   box_company_templates — งานใน box_projects คืองานจริง 1 ชิ้น มีเวอร์ชัน/ทดลองตัด · แบบของบริษัทคือ "จุดเริ่ม" ที่ใช้ซ้ำ (ไม่มีเวอร์ชัน)
-- RLS เปิดไม่มี policy = อ่าน/เขียนผ่าน API เท่านั้น (/api/box-studio/materials · /company-templates → crud-resource-api: guardApi + audit)
-- ลบ = เก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้

create table if not exists public.box_materials (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'corrugated' check (kind in ('corrugated','board','other')),
  name        text not null,
  name_en     text,
  flute       text,
  gsm         integer,
  thickness   numeric(6,2) not null check (thickness > 0 and thickness <= 20),
  fold_allow  numeric(6,2) check (fold_allow >= 0 and fold_allow <= 20),
  note        text,
  sort_order  integer not null default 100,
  is_active   boolean not null default true,
  deleted_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.box_materials is 'Box Studio: วัสดุกล่อง (ความหนา + ค่าเผื่อพับ) · เลือกตอนสร้าง/แก้แบบ · หน้า /misc/box-studio/materials';
create index if not exists box_materials_sort_idx on public.box_materials (is_active, kind, sort_order);
alter table public.box_materials enable row level security;
revoke all on public.box_materials from anon, authenticated;

create table if not exists public.box_company_templates (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  name_en      text,
  note         text,
  template_id  text not null,
  doc          jsonb not null,
  sort_order   integer not null default 100,
  is_active    boolean not null default true,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.box_company_templates is 'Box Studio: แบบของบริษัท (ขนาด + วัสดุที่บันทึกไว้ใช้ซ้ำ) · การ์ดในคลังแบบ · ใครทำอะไรดูจาก audit_logs';
create index if not exists box_company_templates_active_idx on public.box_company_templates (is_active, sort_order, name);
alter table public.box_company_templates enable row level security;
revoke all on public.box_company_templates from anon, authenticated;

-- วัสดุตั้งต้น (แก้/ลบได้ในหน้าตารางวัสดุ) · ความหนาโดยประมาณจากผู้ผลิตทั่วไป · ค่าเผื่อพับ = ความหนา
insert into public.box_materials (kind, name, name_en, flute, gsm, thickness, fold_allow, sort_order)
select * from (values
  ('corrugated', 'ลูกฟูก 3 ชั้น ลอน E', 'Single wall E-flute', 'E', null::int, 1.5, 1.5, 10),
  ('corrugated', 'ลูกฟูก 3 ชั้น ลอน B', 'Single wall B-flute', 'B', null::int, 3.0, 3.0, 20),
  ('corrugated', 'ลูกฟูก 3 ชั้น ลอน C', 'Single wall C-flute', 'C', null::int, 4.0, 4.0, 30),
  ('corrugated', 'ลูกฟูก 5 ชั้น ลอน BC', 'Double wall BC-flute', 'BC', null::int, 6.5, 6.5, 40),
  ('board', 'กระดาษอาร์ตการ์ด 300 แกรม', 'Art card 300 gsm', null, 300, 0.35, 0.35, 50),
  ('board', 'กระดาษอาร์ตการ์ด 350 แกรม', 'Art card 350 gsm', null, 350, 0.42, 0.42, 60),
  ('board', 'กระดาษกล่องแป้งหลังขาว 350 แกรม', 'White-back boxboard 350 gsm', null, 350, 0.5, 0.5, 70),
  ('board', 'กระดาษกล่องแป้งหลังเทา 450 แกรม', 'Grey-back boxboard 450 gsm', null, 450, 0.65, 0.65, 80)
) as v(kind, name, name_en, flute, gsm, thickness, fold_allow, sort_order)
where not exists (select 1 from public.box_materials);

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('box_studio.settings', 'ตั้งค่า Box Studio (ตารางวัสดุ)', 'ออกแบบกล่อง (Box Studio)', 'เพิ่ม แก้ ลบ วัสดุกล่อง (ความหนา ค่าเผื่อพับ) ที่ทุกคนเลือกใช้', false, 2520)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key) values ('admin', 'box_studio.settings')
on conflict do nothing;
