-- SAMPLE Images รอบ 4 (2026-12-09): ไฟล์งาน AI/PDF/EPS/PSD มีรูปพรีวิว + บันทึกลงคลังไฟล์ลูกค้าจากหน้าระบบ
-- เพิ่มอย่างเดียว ไม่ลบ/เปลี่ยนข้อมูลเดิม
--  assets.preview_via        = รูปพรีวิวได้มาจากไหน: embedded (ฝังในไฟล์) · render · render2 (ตัวแปลงสำรอง) · drive (Drive ทำให้) · manual (คนแนบเอง) · none (ยังไม่มี = รูปแทนชั่วคราว)
--  customer_file_submissions.group_id ไม่บังคับแล้ว = อัลบั้มที่ส่งจากหน้าระบบ (ไม่ได้มาจากกลุ่มแชต)
--  customer_file_submissions.source = ที่มา: line (บอท) · sample_images · quotation · so_order · design_sheet
--  customer_file_items.item_type = ประเภทรายการ (key คงที่ ดู CUSTOMER_ITEM_TYPES ใน lib/customer-files.ts) · doc_no = เลขที่ใบ
alter table public.assets add column if not exists preview_via text;
alter table public.customer_file_submissions alter column group_id drop not null;
alter table public.customer_file_submissions add column if not exists source text;
alter table public.customer_file_items add column if not exists item_type text;
alter table public.customer_file_items add column if not exists doc_no text;
comment on column public.assets.preview_via is 'รูปพรีวิวของไฟล์งาน: embedded | render | render2 | drive | manual | none';
comment on column public.customer_file_submissions.source is 'ที่มา: line | sample_images | quotation | so_order | design_sheet';
comment on column public.customer_file_items.item_type is 'ประเภทรายการ (key ของ CUSTOMER_ITEM_TYPES)';
