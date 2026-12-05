-- ผังคลัง 3D: ปรับความสูงหน้าต่าง/ประตูได้ (เจ้าของเลือก 2026-12-05 แบบ B · ข้อเสนอ 1-4)
-- sill_h = ขอบล่างหน้าต่างสูงจากพื้น (ม.) · height = ความสูงช่อง (ม.) · ไม่ใส่ (null) = ค่าเริ่ม (หน้าต่าง 0.8 + 1.2 · ประตู 2.1)
alter table public.erp_wh_floor_parts add column if not exists sill_h numeric check (sill_h is null or sill_h between 0 and 3);
alter table public.erp_wh_floor_parts add column if not exists height numeric check (height is null or height between 0.2 and 3);
