-- กฎขนาดรูปตอนอัป: ชนิดไฟล์ที่เก็บ + เก็บต้นฉบับที่ Google Drive (เจ้าของเลือก 2026-12-14 "ย่อรูปในการ์ด รอบ 2" ข้อ 2, 7)
--   format       = keep (ชนิดเดิม) | webp (WebP พื้นใส) · null = ค่าเริ่มของจุดในโค้ด
--   keep_drive   = ส่งไฟล์เต็มไปเก็บ Drive ด้วยเมื่อไฟล์ที่เก็บในระบบถูกย่อ · null = ค่าเริ่มของจุด
--   drive_folder = รหัสโฟลเดอร์ Drive ที่แอดมินเลือก (null = โฟลเดอร์เริ่มต้นของจุด) · drive_folder_name = ชื่อไว้โชว์
-- ค่าเริ่มของแต่ละจุดอยู่ในโค้ด lib/image-upload-rules.ts · แถวในตารางมีเฉพาะจุดที่แอดมินแก้
alter table public.erp_image_upload_rules add column if not exists format text;
alter table public.erp_image_upload_rules add column if not exists keep_drive boolean;
alter table public.erp_image_upload_rules add column if not exists drive_folder text;
alter table public.erp_image_upload_rules add column if not exists drive_folder_name text;
alter table public.erp_image_upload_rules drop constraint if exists erp_image_upload_rules_format_check;
alter table public.erp_image_upload_rules add constraint erp_image_upload_rules_format_check
  check (format is null or format in ('keep', 'webp'));
alter table public.erp_image_upload_rules drop constraint if exists erp_image_upload_rules_drive_folder_check;
alter table public.erp_image_upload_rules add constraint erp_image_upload_rules_drive_folder_check
  check (drive_folder is null or drive_folder ~ '^[A-Za-z0-9_-]{10,}$');
