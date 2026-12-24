-- ตัวละคร 3D ในบัญชี: เพิ่มชนิด "ท่ามือของฉัน" (hand) ให้ตาราง avatar3d_items — docs/avatar-3d.md
-- แก้เฉพาะรายชื่อชนิดที่ตารางยอมรับ ไม่แตะข้อมูลเดิม · ยังไม่รัน = ท่ามือเก็บในเบราว์เซอร์เครื่องนั้นอย่างเดียว ส่วนอื่นขึ้นบัญชีตามปกติ
alter table public.avatar3d_items drop constraint avatar3d_items_kind_check;
alter table public.avatar3d_items add constraint avatar3d_items_kind_check
  check (kind in ('look', 'slot', 'makeup', 'hair', 'piece', 'logo', 'hand'));
