-- บันไดหักกลาง: เลือกฝั่งที่หัก · ตัว U / ตัว L · ชานพัก · จำนวนขั้น (เจ้าของเลือก 2026-12-11)
-- ว่าง = แบบเดิมทุกอย่าง (บันไดที่วางไว้แล้วหน้าตาไม่เปลี่ยน) · ค่า: {"turn":"l|r","shape":"u|l","land":ม.,"n1":ขั้น,"n2":ขั้น}
alter table public.erp_wh_floor_parts add column if not exists stair jsonb;
