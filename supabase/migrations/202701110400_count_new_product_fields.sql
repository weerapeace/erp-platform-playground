-- ฟอร์มสินค้าใหม่ในหน้านับสต๊อก (session 2 · เจ้าของเลือก 2026-12-07 ข้อ ก, ข, 13, 15, 1)
--
-- ทำไมต้องเพิ่มช่อง (ไม่ซ่อนในช่องรวม attribute_values):
--   ขนาด/วงใน/น้ำหนัก ต้องกรอง ค้น และหา "ต้องเติม" ได้ · ตรวจซ้ำ ประเภท+ขนาด+สี (ข้อ 9) ต้องเทียบตัวเลขตรง ๆ
--   ช่องใหม่ทั้งหมด "ว่างได้" ไม่กระทบ SKU เดิม 13,000+ ตัว · ตารางอื่นซ่อนช่องใหม่ไว้จนแอดมินเปิด (Field Registry)

-- 1) ช่องขนาดของ SKU (หน่วยตาม size_unit — วงในใช้หน่วยเดียวกัน)
alter table public.skus_v2 add column if not exists size_w numeric;       -- กว้าง
alter table public.skus_v2 add column if not exists size_h numeric;       -- สูง
alter table public.skus_v2 add column if not exists size_t numeric;       -- หนา
alter table public.skus_v2 add column if not exists size_unit text;       -- 'mm' | 'cm'
alter table public.skus_v2 add column if not exists inner_w numeric;      -- วงใน แนวนอน
alter table public.skus_v2 add column if not exists inner_h numeric;      -- วงใน แนวตั้ง
alter table public.skus_v2 add column if not exists weight_g numeric;     -- น้ำหนัก (กรัม) ข้อ 13
-- สถานะสินค้า (ข้อ 15) · ว่าง = ใช้งานตามปกติ · คนละเรื่องกับ is_active (เก็บเข้าคลัง/เลิกใช้ SKU)
alter table public.skus_v2 add column if not exists item_condition text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'skus_v2_size_unit_chk') then
    alter table public.skus_v2 add constraint skus_v2_size_unit_chk check (size_unit is null or size_unit in ('mm','cm'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'skus_v2_item_condition_chk') then
    alter table public.skus_v2 add constraint skus_v2_item_condition_chk check (item_condition is null or item_condition in ('active','discontinued','defective','sample'));
  end if;
end $$;

comment on column public.skus_v2.size_w is 'กว้าง (หน่วยตาม size_unit) — ฟอร์มสินค้าใหม่หน้านับ';
comment on column public.skus_v2.inner_w is 'วงใน แนวนอน (หน่วยตาม size_unit)';
comment on column public.skus_v2.inner_h is 'วงใน แนวตั้ง (หน่วยตาม size_unit)';
comment on column public.skus_v2.item_condition is 'สถานะสินค้า: active ใช้งาน · discontinued เลิกผลิต · defective ของเสีย · sample ของตัวอย่าง';

-- 2) สีของแท็กแต่ละตัว (ข้อ ข · เดิมตั้งได้แค่ระดับกลุ่ม) · ว่าง = ใช้สีกลุ่ม
alter table public.product_families add column if not exists color text;

-- 3) สิทธิ์ใหม่ (ตั้งได้ที่หน้าสิทธิ์ตามตำแหน่ง) — ให้ admin + manager ก่อน
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('stock.count.approve_new', 'อนุมัติสินค้าใหม่จากหน้านับ (สร้าง SKU จริง)', 'inventory', 'สินค้าใหม่ที่เพิ่มระหว่างนับจะรอตรวจสอบ คนมีสิทธิ์นี้กดอนุมัติแล้วระบบสร้าง SKU จริง', true, 32),
  ('products.options.manage', 'จัดการตัวเลือก แท็ก/ประเภท/สี/หน่วย (เปลี่ยนชื่อ · รวม · ลบ)', 'products', 'สร้างตัวเลือกใหม่จากช่องเลือกใช้สิทธิ์แก้สินค้า · เปลี่ยนชื่อ/รวม/ลบ/ตั้งสี/ตั้งรหัสนำหน้า ต้องมีสิทธิ์นี้', true, 36)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key)
select r, k from (values ('admin'), ('manager')) as roles(r), (values ('stock.count.approve_new'), ('products.options.manage')) as keys(k)
on conflict do nothing;
