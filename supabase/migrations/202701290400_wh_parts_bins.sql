-- คลัง 3D: กล่องอะไหล่หน้าเปิด / แผงแขวนกล่อง (2026-12-11)
-- bin_cfg = รูปทรงกล่อง (hopper/crate/basket) · ป้ายหน้ากล่อง · ชื่อขนาด · ขนาดกล่องบนแผงแขวน — ว่าง = ชิ้นอื่นทุกชนิด (ไม่กระทบของเดิม)
alter table public.erp_wh_floor_items add column if not exists bin_cfg jsonb;
-- ขนาดที่บันทึกไว้ใช้ตารางเดียวกับขนาดกล่องลัง แยกรายการด้วย kind ('box' = กล่องลัง เดิมทั้งหมด · 'bin' = กล่องอะไหล่)
alter table public.erp_wh_box_sizes add column if not exists kind text not null default 'box';
-- ขนาดกล่องอะไหล่ตั้งต้น (ซม. · กว้าง×ลึก×สูง ด้านนอก) — C3 ตามรูปอ้างอิง 300×470×180 มม. · C1/C2/C4 ประมาณ แก้/ลบได้ในแผงแก้กล่อง
insert into public.erp_wh_box_sizes (name, name_en, w_cm, d_cm, h_cm, kind)
select v.name, v.name, v.w, v.d, v.h, 'bin'
from (values ('C1', 16, 25, 12), ('C2', 21, 35, 16), ('C3', 30, 47, 18), ('C4', 40, 60, 22)) as v(name, w, d, h)
where not exists (select 1 from public.erp_wh_box_sizes s where s.kind = 'bin');
