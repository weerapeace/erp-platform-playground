-- โหมดทดลองบอทไลน์รับของ (เจ้าของเลือก 2026-12-19 แบบ A: พิมพ์ "ทดลอง" นำหน้า) — รายการทดลองไม่แตะสต็อก
alter table public.online_receive_line_sessions add column if not exists is_trial boolean not null default false;
