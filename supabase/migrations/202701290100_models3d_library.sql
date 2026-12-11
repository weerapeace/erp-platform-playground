-- คลังโมเดล 3D กลาง รอบ 1 (2026-12-11 · เจ้าของเลือกข้อเสนอ 1-7)
-- ใช้ตารางเดิม shop_planner_models เป็น "คลังโมเดลกลางตัวเดียว" (ห้ามมีคลังโมเดล 2 ที่) — 4 โมเดลเดิม + แผนร้านที่อ้างอยู่ไม่พัง
-- อ่าน/เขียนผ่าน /api/models3d (สิทธิ์ models3d.*) และ /api/shop-planner/models เดิม (สิทธิ์ shop_planner.*) — ราคาเห็นเฉพาะ shop_planner.view
alter table public.shop_planner_models
  add column if not exists name_en text,
  add column if not exists category text not null default 'furniture',
  add column if not exists thumb_ref text,
  add column if not exists size_bytes bigint,
  add column if not exists tris integer,
  add column if not exists wind boolean not null default false,
  add column if not exists set_id uuid,
  add column if not exists set_label text,
  add column if not exists source_file text;
-- 4 โมเดลเดิมเป็นชั้นโชว์/ราวแขวน = หมวด ร้าน·ป๊อปอัป
update public.shop_planner_models set category = 'shop' where category = 'furniture' and created_at < '2026-12-11';
create index if not exists shop_planner_models_cat_idx on public.shop_planner_models (category) where deleted_at is null;

-- สิทธิ์แยก ดู / อัปโหลด / จัดการ (แก้/ลบ ของคนอื่น)
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('models3d.view',   'ดูคลังโมเดล 3D',      'คลังโมเดล 3D (3D models)', 'เปิดคลังโมเดล 3D ในคลังไฟล์กลาง และหยิบโมเดลไปวางในหน้า 3D (ไม่เห็นราคา เว้นแต่มีสิทธิ์ดูผังจัดร้าน)', false, 900),
  ('models3d.upload', 'อัปโหลดโมเดล 3D',     'คลังโมเดล 3D (3D models)', 'อัปไฟล์โมเดล (.glb) เข้าคลัง · แก้ชื่อ/หมวด/ขนาด ของที่ตัวเองอัป', false, 901),
  ('models3d.manage', 'จัดการคลังโมเดล 3D',  'คลังโมเดล 3D (3D models)', 'แก้/ย้ายลงถังขยะ/กู้คืน โมเดลของทุกคน', false, 902)
on conflict (key) do nothing;
-- ดู = ทุกตำแหน่งที่ดูคลัง 3D ได้ · อัป = แอดมิน/หัวหน้า/ดีไซน์ · จัดการ = แอดมิน/หัวหน้า (ปรับได้ที่ /admin/roles)
insert into public.erp_role_permissions (role_key, permission_key)
select role_key, 'models3d.view' from public.erp_role_permissions where permission_key = 'stock.view'
on conflict do nothing;
insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'models3d.upload'), ('manager', 'models3d.upload'), ('designer', 'models3d.upload'),
  ('admin', 'models3d.manage'), ('manager', 'models3d.manage')
on conflict do nothing;

-- หมวดไฟล์ในกฎที่เก็บไฟล์กลาง: ไฟล์โมเดล + รูปตัวอย่าง (Supabase · ส่งตรงจากเบราว์เซอร์)
insert into public.erp_storage_rules (rule_key, label, label_en, description, file_types, provider, allowed_providers, max_bytes, sort_order, is_active)
values ('models3d', 'คลังโมเดล 3D กลาง', 'Central 3D model library',
        'ไฟล์ .glb ในคลังโมเดล 3D (คลังไฟล์กลาง → โมเดล 3D) + รูปตัวอย่างของแต่ละโมเดล',
        array['glb','webp','png','jpg'], 'supabase', array['supabase'], 52428800, 182, true)
on conflict (rule_key) do nothing;
