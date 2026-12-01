-- ป้ายประกาศเลื่อน (แอปพนักงาน) — เจ้าของเลือก 2026-12-01 · เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--   erp_app_announcements.style  = หน้าตาต่อประกาศ { anim, speed, size, color, bold, italic, underline, highlight } (ว่าง = ตามค่าของแอป)
--   erp_app_groups.announce_style = ค่าเริ่มต้นของแอปต่อระดับ { info, warn, urgent, speed }
--   ตรวจค่า: lib/announce-ticker.ts · อ่าน/เขียนผ่าน /api/staff-apps/announcements เท่านั้น
alter table public.erp_app_announcements add column if not exists style jsonb not null default '{}'::jsonb;
alter table public.erp_app_groups add column if not exists announce_style jsonb not null default '{}'::jsonb;
