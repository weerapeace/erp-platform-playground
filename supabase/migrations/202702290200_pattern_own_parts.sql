-- แบบซิปและแบบสายที่ทีมบันทึกไว้ใช้ซ้ำ (แกะแพทเทิร์นกระเป๋า /pattern-studio/<id>/reverse) — เจ้าของเลือกข้อเสนอ "บันทึกแบบของเราเอง" 2026-12-31
-- 1 แถว = 1 แบบ ใช้ร่วมกันทุกใบ · kind zip = ฟัน หัว หาง ปลาย สี เบอร์ · strap = ชนิดสาย วิธีทำ สี กว้าง
--   config ทำความสะอาดด้วย lib/bag-reverse-library cleanOwn · ลบ = is_active false (กู้ได้)
create table if not exists public.pattern_own_parts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('zip', 'strap')),
  name text not null check (char_length(name) between 1 and 80),
  name_en text check (name_en is null or char_length(name_en) <= 80),
  config jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pattern_own_parts_active_idx on public.pattern_own_parts (kind, sort_order, created_at) where is_active;
alter table public.pattern_own_parts enable row level security;   -- deny-all: อ่าน/เขียนผ่าน API (service role) เท่านั้น
revoke all on table public.pattern_own_parts from anon, authenticated;
comment on table public.pattern_own_parts is 'แบบซิป/สายที่ทีมบันทึกไว้ใช้ซ้ำในหน้าแกะแพทเทิร์น — API /api/pattern-projects/own-parts';
