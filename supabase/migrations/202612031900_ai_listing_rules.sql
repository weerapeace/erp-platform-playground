-- 🛒 Claude ร่าง/ส่งสินค้าขึ้นร้าน (lib/mcp/erp-listing-tools-server · เจ้าของเลือก 2026-12-03 แบบ B1 ข้อ 3)
-- กระดิ่งถึงคนดูแลร้าน (แก้คนรับได้ที่หน้ากฎแจ้งเตือน) · ลิงก์เปิดสินค้า (แท็บแพลตฟอร์ม = ตัวช่วยลงร้านเดิม)
insert into public.erp_notification_rules (event_type, name, description, recipients, title_template, body_template, link_pattern, priority, exclude_actor, active, sort_order)
select 'ai_listing.prepared', 'Claude เตรียมร่างลงร้าน',
       'พนักงานสั่ง Claude เตรียมร่างลงสินค้าบนร้าน (ยังไม่ส่งขึ้นร้าน) — เปิดตรวจแล้วกดลงร้านในตัวช่วยลงสินค้า',
       '[{"type":"role","value":"admin"},{"type":"role","value":"manager"}]'::jsonb,
       'ร่างลงร้านจาก Claude · {{label}}', '{{actor}} เตรียมร่าง {{count}} สินค้า · {{shops}} · ผ่าน {{via}}',
       '/master/parent-skus?open={{entity_id}}', 'normal', true, true, 902
where not exists (select 1 from public.erp_notification_rules where event_type = 'ai_listing.prepared');

insert into public.erp_notification_rules (event_type, name, description, recipients, title_template, body_template, link_pattern, priority, exclude_actor, active, sort_order)
select 'ai_listing.published', 'Claude ส่งสินค้าขึ้นร้าน',
       'พนักงานสั่ง Claude ส่งสินค้าขึ้นร้านหลังดูร่าง (ปิดขาย / เปิดขาย / ร่างในหลังร้าน)',
       '[{"type":"role","value":"admin"},{"type":"role","value":"manager"}]'::jsonb,
       'ส่งขึ้นร้านแล้ว · {{label}}', '{{actor}} ส่ง {{count}} สินค้าขึ้น {{shops}} ({{display}}) · ผ่าน {{via}}',
       '/master/parent-skus?open={{entity_id}}', 'normal', true, true, 903
where not exists (select 1 from public.erp_notification_rules where event_type = 'ai_listing.published');
