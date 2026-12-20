-- 📦 Box Studio — ออกแบบบล็อกตัดกล่อง (แอป "งานอื่นๆ") รอบ 1
--
-- เจ้าของสั่ง 2026-12-20 (ดู widget · เลือกหน้าตา PC 3 แผง / มือถือ 4 แท็บ + ข้อเสนอ 1,2,3,4,6) · สเปก docs/box-studio/spec-1.0.md · คู่มือ docs/box-studio.md
-- box_projects          = งานออกแบบกล่อง 1 งาน · doc (jsonb) = พารามิเตอร์ + ตัวเลือก (BoxDoc · lib/box-studio.ts) · trials = ผลทดลองตัด/พับ (วัดจริง · ปัญหา · รูป r2_key)
--                         status: draft (ร่าง) / trial_cut (ตัดทดลอง) / trial_passed (ผ่านการทดลอง — ผู้ใช้เป็นคนยืนยันเอง)
-- box_project_versions  = ทุกครั้งที่กดบันทึก = 1 เวอร์ชัน (เปิดเวอร์ชันเก่าได้)
-- ลบ = เก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้ที่ "ถังขยะ" · ลบถาวรได้เฉพาะของในถังขยะ
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/box-studio/* — guardApi + audit)

create table if not exists public.box_projects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  owner_name  text,
  template_id text not null default 'sloped-bin',
  status      text not null default 'draft' check (status in ('draft', 'trial_cut', 'trial_passed')),
  doc         jsonb not null default '{}'::jsonb,
  trials      jsonb not null default '[]'::jsonb,
  note        text,
  version     integer not null default 0,
  created_by  text,
  updated_by  text,
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
comment on table public.box_projects is 'Box Studio: งานออกแบบบล็อกตัดกล่อง (doc = BoxDoc) · lib/box-studio.ts · หน้า /misc/box-studio';
create index if not exists box_projects_active_idx on public.box_projects (is_active, updated_at desc);

create table if not exists public.box_project_versions (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.box_projects(id) on delete cascade,
  version     integer not null,
  label       text,
  doc         jsonb not null,
  generator_version text,
  created_by  text,
  created_at  timestamptz not null default now(),
  unique (project_id, version)
);
comment on table public.box_project_versions is 'Box Studio: ประวัติทุกครั้งที่บันทึก (ย้อนเวอร์ชันได้)';
create index if not exists box_project_versions_idx on public.box_project_versions (project_id, version desc);

alter table public.box_projects enable row level security;
alter table public.box_project_versions enable row level security;
revoke all on public.box_projects from anon, authenticated;
revoke all on public.box_project_versions from anon, authenticated;

-- ─── สิทธิ์ (ให้แอดมินก่อน · คนอื่นให้ที่ ⚙️ ตั้งค่าแอป → สิทธิ์ตามเมนู) ─────────────
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('box_studio.view', 'ดูแบบกล่อง (Box Studio)',        'ออกแบบกล่อง (Box Studio)', 'เปิดดูแบบคลี่ 3D รายการชิ้นตัด และดาวน์โหลดไฟล์', false, 2500),
  ('box_studio.edit', 'สร้าง/แก้แบบกล่อง (Box Studio)', 'ออกแบบกล่อง (Box Studio)', 'สร้าง แก้ บันทึกเวอร์ชัน บันทึกผลทดลอง ลบ (กู้คืนได้)', false, 2505)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'box_studio.view'), ('admin', 'box_studio.edit')
on conflict do nothing;

-- ─── เมนู: แอปงานอื่นๆ ────────────────────────────────────────────────────
insert into public.erp_menu_items (href, icon, label, label_en, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/misc/box-studio', 'i:package', 'ออกแบบกล่อง (บล็อกตัด)', 'Box Studio (die-cut)', 'งานอื่นๆ', array['misc'], 25, 85, 'box_studio.view', true, true, true, '{}'::jsonb
where not exists (select 1 from public.erp_menu_items where href = '/misc/box-studio');
