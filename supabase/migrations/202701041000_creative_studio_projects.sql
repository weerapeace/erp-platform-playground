-- 🎨 Creative Studio รอบ 1 — โปรเจกต์แบนเนอร์ (studio_projects)
--
-- เจ้าของอนุมัติตาราง 2026-12-04 (widget รอบ 1: แบบ A การ์ดรูป + ข้อเสนอ 1 ผูกใบงาน Creative · 2 ขนาดแพลตฟอร์มตั้งค่าได้ · 3 ทำซ้ำ · 5 มือถือดู/อนุมัติ)
-- แผนทั้งหมด: memory ai_creative_studio_plan · หน้า /tasks/studio · กติกา lib/creative-studio.ts (ที่เดียว)
-- ลบ = ลบแบบเก็บไว้ก่อน (is_active=false + deleted_at) กู้คืนได้ที่ถังขยะ · ลบถาวรได้เฉพาะของในถังขยะ
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/studio/* — guardApi + audit)
-- ขนาดแพลตฟอร์ม (ชุดให้เลือก) เก็บใน ui_config key "studio_sizes" ไม่ใช่ตารางนี้ · แต่ละโปรเจกต์จำสำเนาขนาดที่เลือกไว้ใน sizes (แก้ชุดทีหลังไม่กระทบงานเก่า)
-- รอบ 2 จะเพิ่ม studio_versions (แบบร่างแต่ละเวอร์ชัน) — ขออนุมัติแยก

do $$ begin
  if to_regclass('public.studio_projects') is not null then
    raise exception 'studio_projects มีอยู่แล้ว — ตรวจคอลัมน์ก่อน (ห้ามข้ามเงียบ)';
  end if;
end $$;

create table public.studio_projects (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(btrim(name)) between 1 and 200),
  brand_id          uuid references public.brands(id) on delete set null,
  sizes             jsonb not null default '[]'::jsonb check (jsonb_typeof(sizes) = 'array'),
  parent_sku_ids    uuid[] not null default '{}',
  creative_task_id  uuid references public.erp_creative_tasks(id) on delete set null,
  status            text not null default 'draft' check (status in ('draft', 'working', 'review', 'approved', 'sent')),
  cover_r2_key      text,
  note              text,
  created_by        uuid,
  duplicated_from   uuid references public.studio_projects(id) on delete set null,
  approved_by       uuid,
  approved_at       timestamptz,
  is_active         boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  deleted_at        timestamptz
);
create index studio_projects_list_idx on public.studio_projects (is_active, updated_at desc);
create index studio_projects_task_idx on public.studio_projects (creative_task_id) where creative_task_id is not null;
comment on table public.studio_projects is 'Creative Studio: โปรเจกต์แบนเนอร์ 1 งาน (หลายขนาด) · lib/creative-studio.ts · หน้า /tasks/studio';
comment on column public.studio_projects.sizes is 'สำเนาขนาดที่เลือก [{key,label,w,h}] จากชุด ui_config studio_sizes';
alter table public.studio_projects enable row level security;

-- ─── สิทธิ์ (เทียบสิทธิ์งาน Creative: ดู/แก้ = ทีมที่ทำงาน · อนุมัติ/ตั้งค่า = หัวหน้า) ──
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('studio.view',    'ดู Creative Studio',            'Creative Studio', 'เปิดดูโปรเจกต์แบนเนอร์', false, 9160),
  ('studio.edit',    'สร้าง/แก้โปรเจกต์ Studio',       'Creative Studio', 'สร้าง แก้ ทำซ้ำ ลบ (ลบแบบกู้คืนได้) โปรเจกต์แบนเนอร์', false, 9170),
  ('studio.approve', 'อนุมัติงาน Studio',              'Creative Studio', 'อนุมัติ / ตีกลับงานที่รอตรวจ', false, 9180),
  ('studio.manage',  'ตั้งค่า Studio',                 'Creative Studio', 'แก้ชุดขนาดแพลตฟอร์ม · ลบถาวรจากถังขยะ', false, 9190)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key)
select r, p from (values
  ('admin','studio.view'), ('manager','studio.view'), ('PR_manager','studio.view'), ('staff','studio.view'), ('designer','studio.view'),
  ('admin','studio.edit'), ('manager','studio.edit'), ('PR_manager','studio.edit'), ('staff','studio.edit'), ('designer','studio.edit'),
  ('admin','studio.approve'), ('manager','studio.approve'),
  ('admin','studio.manage'), ('manager','studio.manage')
) v(r, p)
on conflict do nothing;

-- ─── เมนู: แอปจัดการงาน ───────────────────────────────────────────────────
insert into public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides)
select '/tasks/studio', 'i:palette', 'Creative Studio', '📋 จัดการงาน', array['tasks'], 14, 15, 'studio.view', true, true, true, '{}'::jsonb
where not exists (select 1 from public.erp_menu_items where href = '/tasks/studio');
