-- รูปทรงชิ้นที่วาดในตารางวัตถุดิบ (โหมด "วาดชิ้น" ของสูตรผลิต) — เจ้าของเลือกข้อเสนอ 3 (2026-12-03)
-- รูปแบบเดียวกับ design_sheet_cost_lines.shape: {v:1, shape, basis:"box"|"area", pid, at, holes?, allow?, ...}
-- ไม่มีค่า = บรรทัดแบบเดิม (กว้าง×ยาว) · กว้าง/ยาวยังเก็บในคอลัมน์เดิมเสมอ (ใบสั่งผลิต/คิดผ้าอ่านคอลัมน์เดิม)
alter table public.bom_lines add column if not exists shape jsonb;
comment on column public.bom_lines.shape is 'รูปทรงชิ้นที่วาด (lib/pattern-shape LineShape) — null = กว้าง×ยาวแบบเดิม';
