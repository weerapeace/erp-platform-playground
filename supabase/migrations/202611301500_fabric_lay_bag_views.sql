-- ✂️ วางแบบบนผ้าลาย: รูปกระเป๋าหลายด้าน + หมุดชี้ชิ้น (เจ้าของขอ 2026-11-30 · ภาพสรุปให้ AI เข้าใจว่าชิ้นไหนอยู่ตรงไหนของกระเป๋า)
--   bag_views = [{key, label, image, pins:[{piece, name, part, x, y}]}] · x,y = 0–1 บนรูป · bag_image เดิม = รูปด้านแรก (ยังใช้เป็นภาพย่อ)
alter table public.fabric_lay_patterns add column if not exists bag_views jsonb not null default '[]'::jsonb;
