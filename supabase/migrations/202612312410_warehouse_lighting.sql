-- คลัง 3D: ระบบแสง (2026-12-05 · เจ้าของเลือก แบบ C + ข้อเสนอ 1-4)
-- โคมไฟเป็นวัตถุชนิดใหม่ใน erp_wh_floor_items (lamp_tube / lamp_panel / lamp_highbay) → เพิ่มแค่ 2 ช่อง
--   watts      = กำลังไฟของโคม (วัตต์ LED) · ชิ้นอื่น = null
--   light_zone = ชื่อสวิตช์/โซนไฟ (เปิด-ปิดพร้อมกันในภาพจำลอง) · ว่าง = ไม่อยู่ในสวิตช์ไหน
-- ทิศเหนือของตึก (องศาตามเข็มนาฬิกาจากด้านบนของผัง) ใช้คำนวณแดดเข้าหน้าต่าง
-- การเปิด/ปิดสวิตช์ เวลา เดือน คุณภาพภาพ = ค่าดูของแต่ละคน (user_ui_prefs) ไม่เก็บในตารางนี้
alter table public.erp_wh_floor_items add column if not exists watts numeric;
alter table public.erp_wh_floor_items add column if not exists light_zone text;
alter table public.erp_wh_buildings add column if not exists north_deg integer not null default 0;
