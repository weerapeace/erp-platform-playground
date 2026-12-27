-- ตัวละคร 3D ในบัญชี: เพิ่มชนิด "เทศกาล" (fest) ให้ตาราง avatar3d_items — docs/avatar-3d.md
-- แก้เฉพาะรายชื่อชนิดที่ตารางยอมรับ ไม่แตะข้อมูลเดิม · เจ้าของอนุญาต (เลือกข้อเสนอ 4 "รายการเทศกาลเก็บในบัญชี") 2026-12-27
alter table public.avatar3d_items drop constraint avatar3d_items_kind_check;
alter table public.avatar3d_items add constraint avatar3d_items_kind_check
  check (kind in ('look', 'slot', 'makeup', 'hair', 'piece', 'logo', 'hand', 'fest'));
