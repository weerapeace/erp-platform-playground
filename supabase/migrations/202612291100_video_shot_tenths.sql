-- 🎬 Video Shot — เวลาเริ่ม/จบเก็บทศนิยม 1 ตำแหน่ง (ตัวตัดคลิป: ปุ่มเริ่ม/จบช่วงนี้ + ขยับทีละ ½ วิ)
--   integer → numeric(8,1) · ข้อมูลเดิมไม่เปลี่ยน (12 → 12.0) · โค้ดเก่าอ่านได้ (ปัดลงเป็นวินาทีเต็ม)
alter table public.erp_video_shots
  alter column start_sec type numeric(8,1) using start_sec::numeric(8,1),
  alter column end_sec type numeric(8,1) using end_sec::numeric(8,1);
