-- คลัง 3D: ความสูงแยกชั้น (พื้นถึงพื้น · เมตร) · 2026-12-28 เจ้าของอนุญาต
-- null = ค่าเริ่มต้น 3 ม. (STOREY_H ใน lib/warehouse-layout.ts) → ชั้นเดิมหน้าตาไม่เปลี่ยน
alter table public.erp_wh_floors add column if not exists height_m numeric(5,2) check (height_m is null or (height_m >= 1.5 and height_m <= 8));
comment on column public.erp_wh_floors.height_m is 'ความสูงพื้นถึงพื้นของชั้นนี้ (เมตร) · null = ค่าเริ่มต้น 3 ม.';
