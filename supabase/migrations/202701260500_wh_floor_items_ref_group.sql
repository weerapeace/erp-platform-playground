-- คลังวัตถุแบบใหม่ รอบ 2 (2026-12-10): ของจากแอปจัดร้าน + โมเดลที่อัปโหลด + วางเป็นกลุ่ม (แผนร้าน/ชุดสำเร็จรูป)
-- ref       = ของร้าน (kind 'shop'): รหัสในคลังแอปจัดร้าน เช่น 'wall-shelf-120' · โมเดล (kind 'model'): id ในคลังโมเดล
-- grp       = รหัสกลุ่ม (ชิ้นในกลุ่มเดียวกันย้าย/หมุนพร้อมกัน · แตกกลุ่ม = ล้างเป็น null)
-- grp_label = ชื่อกลุ่ม เช่น "แผนร้าน: ป๊อปอัป สยาม" · grp_src = ที่มา เช่น 'shop_plan:<uuid>' (ปุ่มเปิดในแอปจัดร้าน)
alter table public.erp_wh_floor_items
  add column if not exists ref text check (ref is null or length(ref) <= 120),
  add column if not exists grp text check (grp is null or length(grp) <= 60),
  add column if not exists grp_label text check (grp_label is null or length(grp_label) <= 80),
  add column if not exists grp_src text check (grp_src is null or length(grp_src) <= 120);
create index if not exists erp_wh_floor_items_grp_idx on public.erp_wh_floor_items (grp) where grp is not null;
