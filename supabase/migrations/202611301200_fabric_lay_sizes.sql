-- ✂️ วางแบบบนผ้าลาย: แบบตัด 1 แบบมีได้หลายไซส์ (เจ้าของขอ 2026-11-30 · ใบงานออกแบบมีหลายขนาดในงานเดียว)
--   sizes = [{key, label}] เรียงตามแท็บ · ชิ้นแต่ละชิ้น (pieces[].size) อ้าง key · ว่าง = แบบตัดไซส์เดียว (ของเดิมไม่ต้องแก้)
--   กระเป๋าในแผน (fabric_lay_plans.bags[].size) เลือกไซส์ได้ — อยู่ในก้อน JSON เดิม ไม่ต้องเพิ่มคอลัมน์
alter table public.fabric_lay_patterns add column if not exists sizes jsonb not null default '[]'::jsonb;
