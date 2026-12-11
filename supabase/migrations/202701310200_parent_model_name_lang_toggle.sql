-- Parent SKU: ชื่อรุ่น + Custom Size เป็นช่องเดียวแบบกดสลับ TH | EN (เหมือน Name Platform) · ชื่อรุ่นวางข้าง Collection (ครึ่งแถว)
-- เจ้าของขอ 2026-12-11 · ตั้งค่าทะเบียนฟิลด์อย่างเดียว (ui_style.lang_en = จับคู่ช่องอังกฤษ · gw = ความกว้างจาก 12)
-- ลงฐานข้อมูลแล้ว (execute_sql + erp_field_registry_audit) · รันซ้ำได้
update erp_module_fields f set ui_style = f.ui_style || c.add, updated_at = now()
from (values
  ('model_name',    '{"lang_en":"model_name_en","lang_translate":true,"gw":6}'::jsonb),
  ('collection_id', '{"gw":6}'::jsonb),
  ('custom_size',   '{"lang_en":"custom_size_en","lang_translate":true}'::jsonb)
) as c(fk, add)
where f.module_id = 'b7ca21cd-3256-4d86-b8f3-bd0deca59270' and f.field_key = c.fk and f.is_active;
