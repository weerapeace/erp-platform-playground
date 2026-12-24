-- คลังสติกเกอร์กลาง (แบบ A1 + ข้อเสนอ 1-9 · 2026-12-24)
--   1 แถว = 1 สติกเกอร์ = ไฟล์ในคลังกลาง 1 รายการ (assets) + ข้อมูลเฉพาะสติกเกอร์
--   ภาพนิ่ง PNG = assets.r2_key · ลายเส้น SVG = assets.vector_r2_key · ไฟล์ขยับ Lottie = lottie_r2_key
--   ลบ/กู้คืน ใช้ถังขยะของคลังกลาง (assets.status) · เพิ่มใหม่อย่างเดียว ไม่แตะข้อมูลเดิม
-- ลงฐานข้อมูลจริงแล้ว 2026-12-24 (เจ้าของอนุญาตในแชต)
create table if not exists public.asset_stickers (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  category text not null default 'other',
  name_en text,
  lottie_r2_key text,
  has_svg boolean not null default false,
  origin text not null default 'upload',
  origin_page text,
  palettes jsonb not null default '[]'::jsonb check (jsonb_typeof(palettes) = 'array'),
  source_checksum text,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists asset_stickers_created_idx on public.asset_stickers (created_at desc, asset_id);
create index if not exists asset_stickers_checksum_idx on public.asset_stickers (source_checksum) where source_checksum is not null;

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.asset_stickers enable row level security;
revoke all on public.asset_stickers from anon, authenticated;
