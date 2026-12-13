-- คำอธิบายขนาด / คำอธิบายพิเศษ มีชื่ออังกฤษคู่ชื่อไทย (§46 Step 4.2) — ว่าง = ใช้ชื่อไทย · เจ้าของอนุมัติ 2026-12-13 (ป๊อป AI ร่างรายละเอียดสินค้า รอบ 6)
-- 1) size_descriptions.name_en / special_descriptions.name_en = ชื่อภาษาอังกฤษ (เพิ่มคอลัมน์ว่างอย่างเดียว ไม่แตะข้อมูลเดิม)
-- 2) ทะเบียนฟิลด์ (โมดูล size_descriptions / special_descriptions): ลงช่อง name_en + ช่อง "ชื่อ" จับคู่ TH | EN (ui_style.lang_en) + ปุ่ม AI แปล
-- ลงฐานข้อมูลแล้ว 2026-12-13 (execute_sql — ระบบจับคู่ TH | EN มีบนเว็บจริงอยู่แล้ว) · รันซ้ำได้

alter table public.size_descriptions add column if not exists name_en text;
alter table public.special_descriptions add column if not exists name_en text;

do $$
declare
  m record;
  rid uuid;
begin
  for m in
    select * from (values
      ('4a919694-6328-4ff5-93f2-16902d7b4932'::uuid),   -- โมดูล size_descriptions (คำอธิบายขนาด)
      ('a87a5c7a-0fba-49a8-9577-8dfcdb2f13a5'::uuid)    -- โมดูล special_descriptions (คำอธิบายพิเศษ)
    ) v(mid)
  loop
    if not exists (select 1 from erp_module_fields where module_id = m.mid and field_key = 'name_en') then
      insert into erp_module_fields (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
        is_visible, is_required, is_editable, is_filterable, is_sortable, is_searchable, show_in_form, form_column_span, display_order, is_active,
        placeholder, help_text, help_text_en)
      values (m.mid, 'name_en', 'name_en', 'ชื่อ (อังกฤษ)', 'Name (EN)', 'text', 'text', 'physical', 'core',
        true, false, true, false, true, true, true, 1, 31, true,
        'ว่าง = ใช้ชื่อไทย',
        'ชื่อที่โชว์ตอนสลับหน้าจอเป็นภาษาอังกฤษ · ว่าง = ใช้ชื่อไทย',
        'Shown when the screen is in English · blank = uses the Thai name')
      returning id into rid;
      insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'insert', jsonb_build_object('field_key', 'name_en'));
    end if;

    rid := null;
    update erp_module_fields set ui_style = coalesce(ui_style, '{}'::jsonb) || '{"lang_en":"name_en","lang_translate":true}'::jsonb, updated_at = now()
    where module_id = m.mid and field_key = 'name' and is_active and coalesce(ui_style->>'lang_en', '') <> 'name_en'
    returning id into rid;
    if rid is not null then
      insert into erp_field_registry_audit (module_field_id, actor_email, action, changes) values (rid, 'system:migration', 'update', jsonb_build_object('field_key', 'name', 'ui_style', jsonb_build_object('lang_en', 'name_en', 'lang_translate', true)));
    end if;
  end loop;
end $$;
