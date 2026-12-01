-- รูปตารางไซส์ในคำอธิบายขนาด + ซ่อนรูปไซส์รายสินค้า (เจ้าของสั่ง 2026-12-01)
-- คอลัมน์ใหม่ว่างทั้งหมด ไม่แตะข้อมูลเดิม
alter table public.size_descriptions add column if not exists image_r2_key text;
alter table public.parent_skus_v2 add column if not exists hide_size_image boolean not null default false;
comment on column public.size_descriptions.image_r2_key is 'รูปตารางไซส์ (r2 key) — ต่อท้ายรูปสินค้าทุก Parent ที่ใช้คำอธิบายขนาดนี้อัตโนมัติ';
comment on column public.parent_skus_v2.hide_size_image is 'true = ไม่ต่อท้ายรูปตารางไซส์ในรูปสินค้าของ Parent นี้';

-- ทะเบียน field: ช่องข้อความยาว = กล่องใหญ่ · ช่องรูปตารางไซส์
update public.erp_module_fields set ui_field_type = 'textarea', form_column_span = 2, updated_at = now()
 where module_id = (select id from public.erp_modules where module_key = 'size_descriptions')
   and field_key in ('description', 'how_to_size');

insert into public.erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
  is_visible, is_required, is_editable, show_in_form, display_order, form_column_span, help_text)
select m.id, 'image_r2_key', 'image_r2_key', 'รูปตารางไซส์', 'Size chart image', 'image', 'text', 'physical', 'other',
  true, false, true, true, 55, 2, 'ต่อท้ายรูปสินค้าอัตโนมัติทุกสินค้าที่เลือกคำอธิบายขนาดนี้'
from public.erp_modules m
where m.module_key = 'size_descriptions'
  and not exists (select 1 from public.erp_module_fields f where f.module_id = m.id and f.field_key = 'image_r2_key');

insert into public.erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
  is_visible, is_required, is_editable, show_in_form, display_order)
select m.id, 'hide_size_image', 'hide_size_image', 'ซ่อนรูปตารางไซส์', 'Hide size chart image', 'boolean', 'boolean', 'physical', 'other',
  false, false, true, false, 295
from public.erp_modules m
where m.module_key = 'parent-skus-v2'
  and not exists (select 1 from public.erp_module_fields f where f.module_id = m.id and f.field_key = 'hide_size_image');

-- ช่องเลือกคำอธิบายขนาดในสินค้า: โชว์รูปย่อของตัวที่เลือก
update public.erp_module_fields set relation_config = relation_config || '{"image_field":"image_r2_key"}'::jsonb, updated_at = now()
 where module_id = (select id from public.erp_modules where module_key = 'parent-skus-v2') and field_key = 'size_description_id';
