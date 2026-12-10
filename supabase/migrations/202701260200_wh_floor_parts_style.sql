-- แบบประตู/หน้าต่าง/ผนัง ในผังคลัง 3D (2026-12-10 · ใส่ในฐานข้อมูลแล้ว)
alter table public.erp_wh_floor_parts add column if not exists style text null;
comment on column public.erp_wh_floor_parts.style is 'แบบของชิ้นส่วน: หน้าต่าง sliding/awning/strip/louver/picture · ประตู hinged/roller/glass/steel_hinged/steel_sliding · ผนัง solid/glass/half_glass · null = ค่าเริ่มต้น';
