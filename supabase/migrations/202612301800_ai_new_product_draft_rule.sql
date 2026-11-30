-- 🆕 ร่างสินค้าใหม่จาก Claude (lib/ai-new-product-drafts-server) — กฎกระดิ่งถึงคนตรวจ (แก้คนรับได้ที่หน้ากฎแจ้งเตือน)
-- entity_id ของเหตุการณ์ = id ร่าง → ลิงก์เปิดฟอร์ม "เพิ่ม Parent SKU" เติมค่าจากร่าง
insert into public.erp_notification_rules (event_type, name, description, recipients, title_template, body_template, link_pattern, priority, exclude_actor, active, sort_order)
select 'ai_draft.new_product', 'ร่างสินค้าใหม่จาก Claude รอตรวจ',
       'พนักงานสั่ง Claude ให้สร้างสินค้าใหม่ (Parent SKU + SKU สี) — รอคนตรวจเปิดฟอร์มแล้วกดบันทึก',
       '[{"type":"role","value":"admin"},{"type":"role","value":"manager"}]'::jsonb,
       'ร่างสินค้าใหม่รอตรวจ · {{label}}', '{{actor}} ส่งผ่าน {{via}} · SKU {{skus}} ตัว',
       '/master/parent-skus?new=1&ai_draft={{entity_id}}', 'normal', true, true, 901
where not exists (select 1 from public.erp_notification_rules where event_type = 'ai_draft.new_product');
