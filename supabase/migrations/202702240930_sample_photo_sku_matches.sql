-- จับคู่รูปตัวอย่าง (SAMPLE Images) กับ SKU · เจ้าของเลือกแบบ A + ข้อ 1, 2, 4, 5 (2026-12-24)
--   1 รูป = 1 แถว · ลูกค้าเห็นรวมเป็นสินค้าเฉพาะแถวที่พนักงานยืนยันแล้ว (confirmed)
--   none = ระบบอ่านแล้วไม่เจอที่คล้าย · suggested = รอยืนยัน · rejected = ไม่ใช่สินค้าในระบบ
--   embedding = ลายนิ้วมือรูป เก็บไว้จับคู่ใหม่ได้โดยไม่เสียเงินอ่านซ้ำ
-- ลงฐานข้อมูลจริงแล้ว 2026-12-24 (เจ้าของอนุญาต) · เพิ่มใหม่อย่างเดียว ไม่แตะข้อมูลเดิม

create table if not exists public.sample_photo_sku_matches (
  asset_id uuid primary key references public.assets(id) on delete cascade,
  brand_id uuid references public.brands(id) on delete cascade,
  status text not null default 'none' check (status in ('none', 'suggested', 'confirmed', 'rejected')),
  sku_id uuid references public.skus_v2(id) on delete set null,
  strength text check (strength in ('sure', 'similar')),
  candidates jsonb not null default '[]'::jsonb,
  embedding real[],
  scanned_at timestamptz,
  decided_by uuid,
  decided_by_name text,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists sample_photo_sku_matches_sku_idx on public.sample_photo_sku_matches (sku_id) where status = 'confirmed';

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.sample_photo_sku_matches enable row level security;
revoke all on public.sample_photo_sku_matches from anon, authenticated;
