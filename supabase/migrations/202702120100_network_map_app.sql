-- 🌐 แอป "ผังอินเทอร์เน็ต" (Network map · แอปงานอื่นๆ /misc/network-map)
--
-- เจ้าของสั่ง 2026-12-12 · widget แบบ A (PC 3 ช่อง) + ข้อเสนอ 1,2,3,4,5,6,8 · คู่มือ docs/network-map.md
-- ⚠️ ไม่มีตารางใหม่ — ผังเก็บในตารางกลางของกระดาน erp_canvas_sketches (entity_type='network_map', entity_id='main')
--    ผ่าน /api/canvas-sketch (กันบันทึกทับกัน + audit canvas_update พร้อม metadata.changes)
-- ไฟล์นี้เพิ่มแค่: สิทธิ์ 2 ตัว (ให้แอดมินก่อน) + เมนู 1 แถวในแอปงานอื่นๆ · เพิ่มอย่างเดียว ไม่แก้/ลบแถวเดิม (รันซ้ำได้)

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('network_map.view', 'ดูผังอินเทอร์เน็ต',     'ผังอินเทอร์เน็ต (Network map)', 'เปิดดูผังเครือข่าย 4 ตึก ตารางอุปกรณ์ ของที่ต้องเตรียม และวิธีตั้งค่า', false, 2500),
  ('network_map.edit', 'แก้ผังอินเทอร์เน็ต',    'ผังอินเทอร์เน็ต (Network map)', 'เพิ่ม/แก้/ลบ (ลงถังขยะ) อุปกรณ์ สาย ตึก ชนิดอุปกรณ์ และรายการตั้งค่า แล้วบันทึก', false, 2505)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'network_map.view'), ('admin', 'network_map.edit')
on conflict do nothing;

insert into public.erp_menu_items (href, icon, label, label_en, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides, search_keywords)
select '/misc/network-map', 'i:topology-star-3', 'ผังอินเทอร์เน็ต', 'Network map', 'งานอื่นๆ', array['misc'], 21, 85, 'network_map.view', true, true, true, '{}'::jsonb,
       array['network','network map','wifi','ไวไฟ','เครือข่าย','ผังเน็ต','router','switch','สวิตช์','mesh','เมช','nas','lan']
where not exists (select 1 from public.erp_menu_items where href = '/misc/network-map');
