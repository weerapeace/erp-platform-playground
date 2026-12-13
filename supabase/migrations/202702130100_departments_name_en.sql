-- แผนกมีชื่ออังกฤษคู่ชื่อไทย (§46 Step 4.2) — ว่าง = ใช้ชื่อไทย · เจ้าของอนุมัติ 2026-12-13 (ผังพนักงาน /payroll/board)
-- 1) departments.name_en  = ชื่อแผนกภาษาอังกฤษ (เพิ่มคอลัมน์ว่างอย่างเดียว ไม่แตะข้อมูลเดิม)
-- 2) ทะเบียนฟิลด์ (โมดูล payroll-departments): ลงช่อง name_en + ช่อง "ชื่อแผนก" จับคู่ TH | EN (ui_style.lang_en) + ปุ่ม AI แปล
-- ลงฐานข้อมูลแล้ว (execute_sql: ข้อ 1 ก่อนขึ้นโค้ด · ข้อ 2 หลังโค้ดขึ้นเว็บจริง) · รันซ้ำได้

alter table public.departments add column if not exists name_en text;

do $$
declare
  mid uuid := 'fa9eb54d-a5ba-45d7-835d-b53b659e356f';  -- โมดูล payroll-departments (ตาราง departments)
  rid uuid;
begin
  if not exists (select 1 from erp_module_fields where module_id = mid and field_key = 'name_en') then
    insert into erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
      is_visible, is_required, is_editable, is_filterable, is_sortable, is_searchable, show_in_form, form_column_span, display_order, is_active,
      placeholder, help_text, help_text_en)
    values (mid, 'name_en', 'name_en', 'ชื่อแผนก (อังกฤษ)', 'Department name (EN)', 'text', 'text', 'physical', 'core',
      true, false, true, false, true, true, true, 2, 21, true,
      'ว่าง = ใช้ชื่อไทย',
      'ชื่อที่โชว์ตอนสลับหน้าจอเป็นภาษาอังกฤษ (เช่น ผังพนักงาน) · ว่าง = ใช้ชื่อไทย',
      'Shown when the screen is in English (e.g. the org board) · blank = uses the Thai name')
    returning id into rid;
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'insert', jsonb_build_object('field_key', 'name_en'));
  end if;

  update erp_module_fields set ui_style = coalesce(ui_style, '{}'::jsonb) || '{"lang_en":"name_en","lang_translate":true}'::jsonb, updated_at = now()
  where module_id = mid and field_key = 'name' and is_active and coalesce(ui_style->>'lang_en', '') <> 'name_en'
  returning id into rid;
  if rid is not null then
    insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'update', jsonb_build_object('field_key', 'name', 'ui_style', jsonb_build_object('lang_en', 'name_en', 'lang_translate', true)));
  end if;
end $$;
