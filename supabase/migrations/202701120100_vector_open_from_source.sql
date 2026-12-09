-- Vector Editor เซสชัน 1b (2026-12-09) — "เปิดใน Vector Editor" จากทุกที่ในระบบ + รับไฟล์ PSD
-- กดเปิดไฟล์จากที่อื่น (ไฟล์แนบเอกสาร · ไฟล์ Drive ของสินค้า/ใบงาน · คลังรูป · ไฟล์ลูกค้าจาก LINE)
--   = ทำสำเนาเข้าคลัง Vector เป็น "ต้นฉบับ" (ล็อก) · ไฟล์ที่ต้นทางไม่ถูกแตะ
--   source_key จำว่ามาจากไฟล์ไหน (เช่น drive:<id> · record-file:<id> · r2:<key>) → เปิดซ้ำจากที่เดิม = เปิดตัวเดิม ไม่สร้างซ้ำ
--   source_label / source_href = "มาจากไหน" ภาษาคน + ลิงก์กลับไปหน้าต้นทาง (หน้า + เรกคอร์ด)
-- เพิ่มอย่างเดียว ไม่แก้/ลบของเดิม

ALTER TABLE public.erp_vector_files ADD COLUMN IF NOT EXISTS source_key text;
ALTER TABLE public.erp_vector_files ADD COLUMN IF NOT EXISTS source_label text;
ALTER TABLE public.erp_vector_files ADD COLUMN IF NOT EXISTS source_href text;

-- 1 ไฟล์ต้นทาง = 1 งานในคลัง (เฉพาะที่ยังไม่อยู่ในถังขยะ — ลบลงถังแล้วเปิดใหม่ได้)
CREATE UNIQUE INDEX IF NOT EXISTS uq_vector_files_source_key
  ON public.erp_vector_files (source_key) WHERE source_key IS NOT NULL AND deleted_at IS NULL;

-- รับไฟล์ Photoshop (.psd)
ALTER TABLE public.erp_vector_files DROP CONSTRAINT IF EXISTS erp_vector_files_file_kind_check;
ALTER TABLE public.erp_vector_files ADD CONSTRAINT erp_vector_files_file_kind_check
  CHECK (file_kind IN ('svg','pdf','ai','eps','dxf','png','jpg','psd'));
