-- ตัวแยกชิ้นจากไฟล์ออกแบบ รอบ 5 (2026-12-06): PNG ชิ้นขึ้น Google Drive + ป้าย "แยกชิ้นแล้ว"
-- piece_drive = สถานะอัป PNG ชิ้นนี้ขึ้น Drive { status: ok|pending|failed, file_id, url, folder_id, folder_url, name, error, tries, at }
--   (ไม่ใช้ drive_file_id เดิม — ของคลัง Contents ใช้อยู่)
-- split_at = ไฟล์ต้นทางนี้ถูกแยกชิ้นล่าสุดเมื่อไร (ป้าย "แยกชิ้นแล้ว" · แยกซ้ำได้)
alter table public.assets add column if not exists piece_drive jsonb;
alter table public.assets add column if not exists split_at timestamptz;
create index if not exists assets_piece_drive_pending_idx on public.assets ((piece_drive->>'status')) where piece_drive is not null and piece_drive->>'status' <> 'ok';
