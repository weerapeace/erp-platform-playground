-- 🎨 Creative Studio รอบ 15 — หมวดของป้าย/สติกเกอร์ (ป้ายลดราคา · ริบบิ้น · ประกาย · ไอคอน · กรอบ · ลูกศร · บับเบิล · เทศกาล)
-- ช่องใหม่ว่างไว้ (null = ยังไม่จัดหมวด) · ของเดิมไม่เปลี่ยน · คีย์หมวดตรวจในโค้ด (lib/creative-studio-elements.ts ELEMENT_CATEGORIES)
alter table public.studio_type_items add column if not exists category text;
create index if not exists studio_type_items_project_category_idx on public.studio_type_items (project_id, kind, category) where deleted_at is null;
