-- ชื่อเมนูภาษาอังกฤษ (หน้าจัดการเมนู · 2026-12-10) — ว่าง = ใช้ชื่อไทย
alter table public.erp_menu_items add column if not exists label_en text;
