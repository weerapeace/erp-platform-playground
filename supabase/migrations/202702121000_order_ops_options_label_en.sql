-- ชื่ออังกฤษของตัวเลือกงานหลังขาย (คำสั่งพิเศษ · หัวข้อซ่อม · ตัวเลือก ฯลฯ) — CLAUDE.md §46 Step 4.2 ข้อ 2
-- ว่าง = ใช้ชื่อไทย · แก้ได้ในหน้าจัดการตัวเลือก (OptionsManager) · ไม่เปลี่ยนค่าเดิม (ชื่อไทยยังเป็นตัวที่คำสั่งเก็บไว้)
alter table public.order_ops_options add column if not exists label_en text;
