-- คลังไฟล์: ไฟล์ในคลังเป็น "ไฟล์จริงขนาดเต็ม" หรือแค่ "รูปตัวอย่างย่อ"
-- Artwork/งานพิมพ์ชุดเก่าเก็บรูปย่อ (≤1600px) + ไฟล์จริงใน Drive → false
-- ตั้งแต่ 2026-12-14 อัป PNG/JPG ขนาดเต็มเก็บในคลังเป็นไฟล์จริง → true (ป้าย "ไฟล์จริงในคลัง" บนบัตร)
-- รูปทั่วไป (source=upload) เป็นไฟล์จริงอยู่แล้ว ไม่ต้องดูคอลัมน์นี้
alter table public.assets add column if not exists full_file boolean not null default false;
