-- ทาสีผนัง คลัง 3D (รอบ 4b · 2026-12-10): สีติดกับผนังแต่ละด้าน (ไม่ใช่โซนพื้น · ไม่กันเดิน)
-- erp_wh_floor_parts.paint = ผนังภายใน/เสา { a: {c,f?,c2?,sh?}, b: {...} } (a = ด้านเหนือ/ตะวันตก · b = ด้านใต้/ตะวันออก)
-- erp_wh_floors.wall_paint = ผนังรอบตึก { n|s|e|w: { i = ด้านใน, o = ด้านนอกตึก } }
-- ค่า null = ยังไม่ทาสี (หน้าตาเหมือนเดิม) · โครงสร้างตรวจใน lib/warehouse-paint.ts
alter table public.erp_wh_floor_parts add column if not exists paint jsonb;
alter table public.erp_wh_floors add column if not exists wall_paint jsonb;
