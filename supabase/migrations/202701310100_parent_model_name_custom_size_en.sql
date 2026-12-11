-- Parent SKU: ชื่อรุ่นสินค้า + Custom Size ภาษาอังกฤษ + คำอธิบายช่อง 2 ภาษา (เจ้าของสั่ง 2026-12-11)
-- 1) parent_skus_v2.model_name / model_name_en  = ชื่อเรียกรุ่น (แยกจากชื่อขาย) · Name Platform ใช้แทน Collection เมื่อไม่มี Collection (lib/name-parts)
-- 2) parent_skus_v2.custom_size_en               = ขนาดพิมพ์เองฉบับอังกฤษ · รายละเอียดแพลตฟอร์ม EN ใช้ (ว่าง = ใช้ข้อความไทย)
-- 3) erp_module_fields.help_text_en               = คำอธิบายช่องภาษาอังกฤษ (ของกลาง · ทุกช่องทุกหน้า)
-- 4) ทะเบียนฟิลด์: ลงช่องใหม่ · Custom Size เป็นช่องข้อความยาว + คำอธิบาย 2 ภาษา · แบรนด์ให้ทุกคนที่แก้สินค้าได้แก้ (เดิมเฉพาะแอดมิน)
-- เพิ่มคอลัมน์ว่างอย่างเดียว ไม่แตะข้อมูลสินค้าเดิม

alter table public.parent_skus_v2 add column if not exists model_name text;
alter table public.parent_skus_v2 add column if not exists model_name_en text;
alter table public.parent_skus_v2 add column if not exists custom_size_en text;
alter table public.erp_module_fields add column if not exists help_text_en text;

do $$
declare
  mid uuid := 'b7ca21cd-3256-4d86-b8f3-bd0deca59270';  -- โมดูล parent-skus (ตาราง parent_skus_v2)
  rid uuid;
  old_roles text[];
begin
  -- ชื่อรุ่นสินค้า (ข้าง Collection order 390)
  if not exists (select 1 from erp_module_fields where module_id = mid and field_key = 'model_name') then
    insert into erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
      is_visible, is_required, is_editable, is_filterable, is_sortable, is_searchable, show_in_form, form_column_span, display_order, is_active,
      placeholder, help_text, help_text_en)
    values (mid, 'model_name', 'model_name', 'ชื่อรุ่นสินค้า', 'Model name', 'text', 'text', 'physical', 'core',
      false, false, true, true, true, true, true, 1, 391, true,
      'เช่น Tote The 1',
      'ชื่อเรียกรุ่น ไม่ใช่ชื่อขายเต็ม · ถ้ารุ่นนี้ไม่มี Collection ระบบใช้ชื่อรุ่นแทนใน Name Platform',
      'The model''s short name, not the full listing name · if there is no Collection, Name Platform uses the model name instead')
    returning id into rid;
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'insert', jsonb_build_object('field_key', 'model_name'));
  end if;

  if not exists (select 1 from erp_module_fields where module_id = mid and field_key = 'model_name_en') then
    insert into erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
      is_visible, is_required, is_editable, is_filterable, is_sortable, is_searchable, show_in_form, form_column_span, display_order, is_active,
      placeholder, help_text, help_text_en)
    values (mid, 'model_name_en', 'model_name_en', 'ชื่อรุ่นสินค้า (อังกฤษ)', 'Model name (EN)', 'text', 'text', 'physical', 'core',
      false, false, true, true, true, true, true, 1, 392, true,
      'ว่าง = ใช้ชื่อรุ่นไทย',
      'ใช้ใน Name Platform ภาษาอังกฤษ · ว่าง = ใช้ชื่อรุ่นไทย',
      'Used in the English Name Platform · blank = uses the Thai model name')
    returning id into rid;
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'insert', jsonb_build_object('field_key', 'model_name_en'));
  end if;

  -- Custom Size (อังกฤษ) ต่อจาก Custom Size (order 230)
  if not exists (select 1 from erp_module_fields where module_id = mid and field_key = 'custom_size_en') then
    insert into erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
      is_visible, is_required, is_editable, is_filterable, is_sortable, is_searchable, show_in_form, form_column_span, display_order, is_active,
      help_text, help_text_en)
    values (mid, 'custom_size_en', 'custom_size_en', 'Custom Size (อังกฤษ)', 'Custom size (EN)', 'textarea', 'text', 'physical', 'content',
      false, false, true, false, false, false, true, 2, 235, true,
      'ฉบับอังกฤษของ Custom Size · กด Enter ขึ้นบรรทัดใหม่ได้ (1 บรรทัด = 1 ขนาด) · ใช้ในรายละเอียดแพลตฟอร์มภาษาอังกฤษเมื่อช่อง กว้าง/สูง ว่าง · ว่าง = ใช้ข้อความไทย · ตัวอย่าง: Mini: 20 x 12 x 1 cm. (W x H x D)',
      'For products with several sizes or versions · press Enter for a new line (one size per line) · used in the English platform description only when Width/Height are empty · blank = uses the Thai text · Example: Mini: 20 x 12 x 1 cm. (W x H x D)')
    returning id into rid;
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'insert', jsonb_build_object('field_key', 'custom_size_en'));
  end if;

  rid := null;
  -- Custom Size → ช่องข้อความยาว + คำอธิบาย 2 ภาษา
  update erp_module_fields set
    ui_field_type = 'textarea',
    field_label_en = coalesce(field_label_en, 'Custom size'),
    help_text = 'ใช้เมื่อสินค้ามีหลายขนาด/หลายแบบ · กด Enter ขึ้นบรรทัดใหม่ได้ (1 บรรทัด = 1 ขนาด) · ระบบใช้ข้อความนี้ในรายละเอียดแพลตฟอร์มเฉพาะตอนที่ช่อง กว้าง/สูง ว่าง · ตัวอย่าง: ขนาด Mini: 20 x 12 x 1 cm. (กว้าง x สูง x หนา)',
    help_text_en = 'For products with several sizes or versions · press Enter for a new line (one size per line) · used in the platform description only when Width/Height are empty · Example: Mini size: 20 x 12 x 1 cm. (W x H x D)',
    updated_at = now()
  where module_id = mid and field_key = 'custom_size' and ui_field_type <> 'textarea'
  returning id into rid;
  if rid is not null then
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes)
    values (rid, 'system:migration', 'update', '{"ui_field_type":{"from":"text","to":"textarea"},"help_text":{"from":null,"to":"(2 ภาษา)"}}'::jsonb);
  end if;

  rid := null;
  -- แบรนด์: ทุกคนที่มีสิทธิ์แก้สินค้าแก้ได้ (เดิม edit_roles = {admin})
  select id, edit_roles into rid, old_roles from erp_module_fields where module_id = mid and field_key = 'brand_id';
  if rid is not null and old_roles is not null then
    update erp_module_fields set edit_roles = null, updated_at = now() where id = rid;
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes)
    values (rid, 'system:migration', 'update', jsonb_build_object('edit_roles', jsonb_build_object('from', to_jsonb(old_roles), 'to', null)));
  end if;
end $$;
