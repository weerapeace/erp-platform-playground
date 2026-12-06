-- กฎขนาดรูปตอนอัป: "ย่อเฉพาะไฟล์ที่ใหญ่กว่า X KB" (null = ย่อทุกไฟล์) — เจ้าของสั่ง 2026-12-06 (คลังไฟล์ย่อไซส์ ข้อเสนอ 3)
-- ค่าเริ่มของแต่ละจุดอยู่ในโค้ด lib/image-upload-rules.ts (คลังรูปกลาง = 1024 KB) · แถวในตารางมีเฉพาะจุดที่แอดมินแก้
alter table public.erp_image_upload_rules add column if not exists only_over_kb integer;
alter table public.erp_image_upload_rules drop constraint if exists erp_image_upload_rules_only_over_kb_check;
alter table public.erp_image_upload_rules add constraint erp_image_upload_rules_only_over_kb_check
  check (only_over_kb is null or (only_over_kb between 50 and 20000));
