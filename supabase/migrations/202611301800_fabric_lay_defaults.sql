-- ✂️ วางแบบบนผ้าลาย: ค่าเริ่มต้นของแบบตัด เช่น สีอะไหล่ (เจ้าของขอ 2026-11-30 · ชิ้นสีพื้น + วัตถุดิบ + สีอะไหล่ แบบ A)
--   defaults = {hardware:{color, th, en}} · สีพื้น/วัตถุดิบของชิ้นอยู่ใน pieces[].fill · กระเป๋าแต่ละใบเปลี่ยนเองได้ใน plans.bags[] (fills, hardware, results)
alter table public.fabric_lay_patterns add column if not exists defaults jsonb not null default '{}'::jsonb;
