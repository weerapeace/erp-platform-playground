-- แดชบอร์ดโกดัง QC (เจ้าของเลือก 2026-12-19 · โซนแบบ A + ข้อเสนอ 1-8)
-- 1) โซนแผนก = โซนสีปูพื้นเดิม (erp_wh_floor_zones kind 'paint') ที่ติดป้ายแผนก — ไม่สร้างระบบโซนใหม่
--    หน้าแผนกเปิดการ์ด 3D แล้วตัดภาพเหลือแค่กรอบโซนที่ department_id ตรงกับแผนก
alter table public.erp_wh_floor_zones
  add column if not exists department_id uuid references public.departments(id) on delete set null;
create index if not exists erp_wh_floor_zones_department_idx on public.erp_wh_floor_zones(department_id) where department_id is not null and deleted_at is null;

-- 2) ชั้นในโกดัง QC ผูกกับชั้นวาง/ตู้ในผัง 3D (แตะชั้นวางในภาพ = กรองรายการชั้นนั้น)
--    wh_holder_id = id ของ erp_wh_racks หรือ erp_wh_floor_items (ไม่ใส่ FK เพราะอยู่ได้ 2 ตาราง) · null = ยังไม่ผูก
--    capacity = ความจุของชั้น (จำนวนรายการ) → สีชั้นวางตามความแน่นในภาพ 3D · null = ไม่ระบายสี
alter table public.qc_shelves add column if not exists wh_holder_id uuid;
alter table public.qc_shelves add column if not exists capacity integer check (capacity is null or capacity > 0);
