-- 🛋️ แอปจัดร้าน (ทดลองจัดเฟอร์นิเจอร์แต่งร้าน · แอป "งานอื่นๆ") รอบ 1
--
-- เจ้าของสั่ง 2026-12-02 (ดู widget 2 รอบ · เลือกแบบ PC 3 ช่อง / มือถือแท็บล่าง + ข้อเสนอ 1,2,3,4,7,9) · คู่มือ docs/shop-planner.md
-- shop_plans          = ผัง 1 ผัง (ร้าน/สาขา) เก็บข้อมูลผังล่าสุดใน data (jsonb: ห้อง ประตู/หน้าต่าง ชิ้นเฟอร์นิเจอร์ เช็กลิสต์)
-- shop_plan_versions  = ทุกครั้งที่กดบันทึก = 1 เวอร์ชัน (ย้อนไปเวอร์ชันเก่าได้)
-- ลบผัง = ลบแบบเก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้ที่ "ถังขยะ" · ลบถาวรได้เฉพาะของในถังขยะ (เวอร์ชันหายตาม)
-- ใช้ร่วมกันทั้งทีม (ทุกคนที่มีสิทธิ์ shop_planner.view เห็นทุกผัง) · กติกาตรวจข้อมูล = lib/shop-planner.ts
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/shop-planner/* — guardApi + audit)

create table if not exists public.shop_plans (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  branch      text,
  note        text,
  data        jsonb not null default '{}'::jsonb,
  version     integer not null default 0,
  created_by  text,
  updated_by  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
comment on table public.shop_plans is 'แอปจัดร้าน: ผังร้าน 1 ผัง (data = ผังล่าสุด) · lib/shop-planner.ts · หน้า /misc/shop-planner';
create index if not exists shop_plans_active_idx on public.shop_plans (is_active, updated_at desc);

create table if not exists public.shop_plan_versions (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.shop_plans(id) on delete cascade,
  version     integer not null,
  label       text,
  data        jsonb not null,
  item_count  integer not null default 0,
  created_by  text,
  created_at  timestamptz not null default now(),
  unique (plan_id, version)
);
comment on table public.shop_plan_versions is 'แอปจัดร้าน: ประวัติผังทุกครั้งที่บันทึก (ย้อนเวอร์ชันได้)';
create index if not exists shop_plan_versions_plan_idx on public.shop_plan_versions (plan_id, version desc);

alter table public.shop_plans enable row level security;
alter table public.shop_plan_versions enable row level security;
revoke all on public.shop_plans from anon, authenticated;
revoke all on public.shop_plan_versions from anon, authenticated;

-- ─── สิทธิ์ (ให้แอดมินก่อน · คนอื่นให้ที่ ⚙️ ตั้งค่าแอป → สิทธิ์ตามเมนู) ─────────────
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('shop_planner.view', 'ดูผังจัดร้าน',        'แอปจัดร้าน (Shop planner)', 'เปิดดูผังร้าน 2D/3D รายการเฟอร์นิเจอร์และราคาประมาณ', false, 2490),
  ('shop_planner.edit', 'สร้าง/แก้ผังจัดร้าน', 'แอปจัดร้าน (Shop planner)', 'สร้าง แก้ บันทึกเวอร์ชัน ลบ (ลบแบบกู้คืนได้) ผังร้าน', false, 2495)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'shop_planner.view'), ('admin', 'shop_planner.edit')
on conflict do nothing;

-- ─── เมนู: แอปงานอื่นๆ ────────────────────────────────────────────────────
insert into public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/misc/shop-planner', 'i:sofa', 'จัดร้าน (ผัง 2D/3D)', 'งานอื่นๆ', array['misc'], 20, 85, 'shop_planner.view', true, true, true, '{}'::jsonb
where not exists (select 1 from public.erp_menu_items where href = '/misc/shop-planner');
