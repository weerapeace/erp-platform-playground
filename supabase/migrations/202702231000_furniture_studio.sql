-- 🪑 Furniture Studio — ออกแบบเฟอร์นิเจอร์แผ่นไม้ 3D + คู่มือประกอบ (แอป "งานอื่นๆ") รอบ 1
-- เจ้าของสั่ง 2026-12-21 (widget · ข้อเสนอ 1,2,3,4,5,7) · คู่มือ docs/furniture-studio.md · สูตร lib/furniture-studio.ts
-- furniture_designs          = แบบ 1 ชิ้น · doc (jsonb) = FurnDoc (ขนาด · ชั้น · บาน · ลิ้นชัก · แก้ทีละแผ่น · ผิว · ราคา)
-- furniture_design_versions  = ทุกครั้งที่กดบันทึก = 1 เวอร์ชัน (ย้อนเวอร์ชันได้)
-- ลบ = ถังขยะก่อน (is_active=false + deleted_at) กู้คืนได้ · ลบถาวรได้เฉพาะของในถังขยะ
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/furniture-studio/* — guardApi + audit)

create table if not exists public.furniture_designs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  note        text,
  kind        text not null default 'cabinet',
  doc         jsonb not null default '{}'::jsonb,
  version     integer not null default 0,
  created_by  text,
  updated_by  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
comment on table public.furniture_designs is 'Furniture Studio: แบบเฟอร์นิเจอร์ (doc = FurnDoc) · lib/furniture-studio.ts · หน้า /misc/furniture-studio';
create index if not exists furniture_designs_active_idx on public.furniture_designs (is_active, updated_at desc);

create table if not exists public.furniture_design_versions (
  id          uuid primary key default gen_random_uuid(),
  design_id   uuid not null references public.furniture_designs(id) on delete cascade,
  version     integer not null,
  label       text,
  doc         jsonb not null,
  created_by  text,
  created_at  timestamptz not null default now(),
  unique (design_id, version)
);
comment on table public.furniture_design_versions is 'Furniture Studio: ประวัติทุกครั้งที่บันทึก (ย้อนเวอร์ชันได้)';
create index if not exists furniture_design_versions_idx on public.furniture_design_versions (design_id, version desc);

alter table public.furniture_designs enable row level security;
alter table public.furniture_design_versions enable row level security;
revoke all on public.furniture_designs from anon, authenticated;
revoke all on public.furniture_design_versions from anon, authenticated;

-- ─── สิทธิ์ (ให้แอดมินก่อน · คนอื่นให้ที่ ⚙️ ตั้งค่าแอป → สิทธิ์ตามเมนู) ─────────────
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('furniture_studio.view', 'ดูแบบเฟอร์นิเจอร์ (Furniture Studio)',        'ออกแบบเฟอร์นิเจอร์ (Furniture Studio)', 'เปิดดูแบบ 3D รายการตัดไม้ คู่มือประกอบ และต้นทุน', false, 2520),
  ('furniture_studio.edit', 'สร้าง/แก้แบบเฟอร์นิเจอร์ (Furniture Studio)', 'ออกแบบเฟอร์นิเจอร์ (Furniture Studio)', 'สร้าง แก้ บันทึกเวอร์ชัน ทำสำเนา ลบ (กู้คืนได้)', false, 2525)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'furniture_studio.view'), ('admin', 'furniture_studio.edit')
on conflict do nothing;

-- ─── เมนู: แอปงานอื่นๆ (ถัดจากออกแบบกล่อง) ─────────────────────────────────
insert into public.erp_menu_items (href, icon, label, label_en, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/misc/furniture-studio', 'i:armchair', 'ออกแบบเฟอร์นิเจอร์ (3D)', 'Furniture Studio (3D)', 'งานอื่นๆ', array['misc'], 26, 85, 'furniture_studio.view', true, true, true, '{}'::jsonb
where not exists (select 1 from public.erp_menu_items where href = '/misc/furniture-studio');
