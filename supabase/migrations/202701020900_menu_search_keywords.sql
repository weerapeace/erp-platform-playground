-- คำค้นเพิ่ม/คำพ้องของเมนู (Global Search · ช่อง "🔍 คำค้นเพิ่ม" ใน /admin/menu มีรออยู่แล้ว — docs/global-search.md)
-- เจ้าของอนุมัติ 2026-12-03 (ปรับ UX แอปช่องทางขาย ข้อเสนอ 6 "ค้นหาจำคำพ้อง") · เพิ่มคอลัมน์อย่างเดียว ไม่แตะข้อมูลเดิม
alter table public.erp_menu_items add column if not exists search_keywords text[] not null default '{}';
