-- คลัง 3D: หน้าตาตึกจากข้างนอก + ของตกแต่งรอบตึก (2026-12-09 · เจ้าของเลือก รายละเอียดแบบ A + หลังคาแบน + ข้อเสนอ 1-6)
--   erp_wh_buildings.style = ดีไซน์ตึก {material, wall, roof, roof_color, frame, sign, auto_windows} · null = ค่าเริ่ม (ปูน · หลังคาแบน · ป้ายชื่อ · ลายหน้าต่างอัตโนมัติ)
--   erp_wh_sites.decor     = ต้นไม้/รถ/ที่จอด/ถนน รอบตึก [{id, kind, x, y, w, d, color?}] · null = ไม่มี
-- ไม่แตะข้อมูลเดิม · หน้าต่าง/ประตูด้านนอกอ่านจาก erp_wh_floor_parts เดิม (ไม่เก็บซ้ำ)
alter table public.erp_wh_buildings add column if not exists style jsonb;
alter table public.erp_wh_sites add column if not exists decor jsonb;
