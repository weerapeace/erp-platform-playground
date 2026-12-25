-- 🎁 หน้าชุดสินค้า (Bundle) ในแอปช่องทางขาย + แอปแพ็กกิ้ง (เจ้าของเลือก 2026-12-25 · docs/sku-sets.md)
-- เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
alter table public.sku_bundles add column if not exists name_en text;
alter table public.sku_bundles add column if not exists unbound_codes jsonb;
comment on column public.sku_bundles.unbound_codes is 'รหัสร้านที่ถอดออกตอนย้ายชุดลงถังขยะ [{shop, code, brand_id}] — กู้คืนชุดแล้วผูกกลับให้';

-- สิทธิ์แยก: เริ่มจากตำแหน่งที่แก้สินค้าได้อยู่แล้ว (ใครเคยแก้ชุดได้ ยังแก้ได้เหมือนเดิม) — เจ้าของเอาออกเองทีหลัง
insert into public.erp_permissions (key, label, category, is_dangerous, sort_order) values
  ('sku_sets.edit','แก้ชุดสินค้า (Bundle) — สร้าง/แก้/ลบชุด','📦 สินค้า (Products)',false,742)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key)
select role_key, 'sku_sets.edit' from public.erp_role_permissions where permission_key = 'products.edit'
on conflict (role_key, permission_key) do nothing;
