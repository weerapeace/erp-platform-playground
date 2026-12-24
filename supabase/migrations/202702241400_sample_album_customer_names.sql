-- ชื่อรุ่นที่ลูกค้าเห็นของอัลบั้มตัวอย่าง (SAMPLE Images) · เจ้าของเลือกข้อ 1 (2026-12-24)
--   แยกจากชื่ออัลบั้มภายใน (ห้ามให้ลูกค้าเห็น) · ว่าง = ใช้ชื่อรุ่นที่เชื่อมไว้ ไม่มีอีก = "ชุดที่ N"
-- ลงฐานข้อมูลจริงแล้ว 2026-12-24 (เจ้าของอนุญาต) · เพิ่มใหม่อย่างเดียว ไม่แตะข้อมูลเดิม

create table if not exists public.sample_album_customer_names (
  album_id uuid primary key references public.asset_collections(id) on delete cascade,
  name text check (char_length(name) <= 120),
  name_en text check (char_length(name_en) <= 120),
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.sample_album_customer_names enable row level security;
revoke all on public.sample_album_customer_names from anon, authenticated;
