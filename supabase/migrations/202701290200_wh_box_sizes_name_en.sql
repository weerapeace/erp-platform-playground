-- ขนาดกล่องที่บันทึกไว้ (คลัง 3D) มีชื่ออังกฤษคู่ชื่อไทย (§46 Step 4.2) — ว่าง = ใช้ชื่อไทย
alter table public.erp_wh_box_sizes add column if not exists name_en text;
