-- Vector Editor เซสชัน 9: รับไฟล์ PLT/HPGL (ไฟล์เครื่องตัด/พล็อตเตอร์) เป็นชนิดไฟล์ 'plt'
-- เพิ่มอย่างเดียว: ขยายรายการที่ CHECK ยอมรับ (ข้อมูลเดิมไม่เปลี่ยน)
ALTER TABLE public.erp_vector_files DROP CONSTRAINT IF EXISTS erp_vector_files_file_kind_check;
ALTER TABLE public.erp_vector_files ADD CONSTRAINT erp_vector_files_file_kind_check
  CHECK (file_kind IN ('svg','pdf','ai','eps','dxf','png','jpg','psd','plt'));
