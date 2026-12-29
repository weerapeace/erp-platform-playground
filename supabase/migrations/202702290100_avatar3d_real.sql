-- โหมด "3D สมจริง" ในหน้าแต่งตัวละคร — docs/avatar-3d.md
-- 1) ตาราง avatar3d_items รับชนิด real (ตัวละคร/ชุดของโหมดนี้) · แก้เฉพาะรายชื่อชนิดที่ยอมรับ ไม่แตะข้อมูลเดิม
-- 2) สิทธิ์ avatar3d.real + เปิดให้เจ้าของคนเดียว (หน้าเว็บเช็กแถว grant รายคน แอดมินคนอื่นไม่เห็น)
-- ย้อนกลับ: ลบแถว erp_permissions key นี้ (แถวรายคนหายตาม) แล้วตั้งรายชื่อชนิดกลับเป็นชุดเดิม
alter table public.avatar3d_items drop constraint avatar3d_items_kind_check;
alter table public.avatar3d_items add constraint avatar3d_items_kind_check
  check (kind in ('look', 'slot', 'makeup', 'hair', 'piece', 'logo', 'hand', 'fest', 'face', 'real'));

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('avatar3d.real', 'แต่งตัวละคร โหมด 3D สมจริง', 'ตัวละคร 3D', 'เห็นปุ่ม 3D สมจริงในหน้าแต่งตัวละคร (เปิดเป็นรายคนเท่านั้น)', false, 2550)
on conflict (key) do nothing;
insert into public.erp_user_permissions (user_id, permission_key, mode, note, granted_by)
select p.id, 'avatar3d.real', 'grant', 'เจ้าของดูก่อนคนเดียว', p.id
from public.user_profiles p join auth.users u on u.id = p.id
where p.role = 'admin' and u.id = 'b1fc3a72-8100-4648-bdd4-d590706d94d1'
on conflict (user_id, permission_key) do update set mode = 'grant';
