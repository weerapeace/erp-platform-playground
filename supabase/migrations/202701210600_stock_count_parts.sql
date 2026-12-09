-- เปิดรอบนับจากผังคลัง 3D (เจ้าของเลือก 2026-12-09 แบบ A + ข้อเสนอ 1-3)
-- รอบนับยังเป็น "1 รอบต่อโซนสต็อก" เหมือนเดิม (ปรับยอดเมื่อนับครบทุกช่องของโซน — ตรรกะรอบนับเดิมไม่เปลี่ยน)
-- เพิ่มแค่ "ส่วนนับ" = ชั้นวาง/ตู้ที่เลือกจากผัง + คนนับ ไว้ในรอบ
--   ทำไมต้องเก็บ: ตั้งชื่อรอบตามขอบเขต (ตึก/ชั้น/ชั้นวาง) · เตือนเมื่อขอบเขตซ้อนกับส่วนที่มีคนนับอยู่ · ปุ่ม "ส่วนของฉัน" ในหน้านับ
--   เก็บเป็น jsonb ในแถวรอบ (ไม่แยกตาราง) — จำนวนส่วนต่อรอบน้อย อ่านพร้อมรอบทุกครั้ง
--   รูปแบบ: [{ id, label, holders: [id ชั้นวาง/ตู้], by, by_name, created_by, created_at, cancelled_at, cancelled_by }]
--   ยกเลิกส่วน = ใส่ cancelled_at (ไม่ลบ · เปิดกลับได้)
ALTER TABLE public.erp_stock_counts ADD COLUMN IF NOT EXISTS parts jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.erp_stock_counts.parts IS 'ส่วนนับจากผังคลัง 3D: [{id,label,holders[],by,by_name,created_by,created_at,cancelled_at,cancelled_by}] · ยกเลิก = cancelled_at';
