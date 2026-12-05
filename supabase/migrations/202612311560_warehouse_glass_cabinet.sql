-- ผังคลัง 3D: โมเดลตู้ใหม่ 2 แบบ (ตู้เหล็กบานกระจก + ชั้นหนังสือเปิดโล่ง · เจ้าของเลือก 2026-12-05 ข้อเสนอ 1-3)
-- glass_levels = จำนวนช่องบานกระจกนับจากบน (ตู้เหล็กบานกระจก) · ที่เหลือด้านล่าง = บานทึบ · null = ค่าเริ่ม (ระดับทั้งหมด - 1)
alter table public.erp_wh_floor_items add column if not exists glass_levels int check (glass_levels is null or glass_levels between 0 and 12);
