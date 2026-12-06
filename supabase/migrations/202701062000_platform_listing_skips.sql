-- "ไม่ลงร้านนี้" — สินค้าในระบบที่ตั้งใจไม่ลงร้านใดร้านหนึ่ง (สเปก 6 ธ.ค. ส่วน 2 ข้อ 4 · เจ้าของเลือกข้อเสนอ 2)
-- ตั้งแล้ว = ไม่นับในแท็บ "ยังไม่ลง" ของร้านนั้น · เอากลับ = ใส่ deleted_at (ลบแบบเก็บไว้ · ตั้งใหม่ได้)
-- อ่าน/เขียนผ่าน /api/platform-catalog/listing-skips เท่านั้น (service role) · audit ทุกครั้ง
create table if not exists public.platform_listing_skips (
  id uuid primary key default gen_random_uuid(),
  platform_id uuid not null references public.erp_platforms(id) on delete cascade,
  parent_sku_id uuid not null references public.parent_skus_v2(id) on delete cascade,
  reason text,
  created_by uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid
);
create unique index if not exists platform_listing_skips_live_uq
  on public.platform_listing_skips (platform_id, parent_sku_id) where deleted_at is null;
create index if not exists platform_listing_skips_parent_idx on public.platform_listing_skips (parent_sku_id);
alter table public.platform_listing_skips enable row level security;
revoke all on public.platform_listing_skips from anon, authenticated;
