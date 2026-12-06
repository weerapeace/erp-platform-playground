-- ชั้นหนังสือ 3D (/book-library/shelves) — ที่เก็บหนังสือ: ห้อง › ตู้ (มีหลายชั้น) / กล่อง
-- เพิ่มอย่างเดียว ไม่แก้ข้อมูลเดิม · ลบ = is_active false (ถังขยะ กู้คืนได้)
create table if not exists public.book_places (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('room', 'case', 'box')),
  name          text not null default '',
  -- ตู้/กล่อง อยู่ในห้องไหน · กล่องวางบนชั้นของตู้ได้ (parent = ตู้ + parent_level)
  parent_id     uuid references public.book_places(id) on delete set null,
  parent_level  smallint,
  -- ตำแหน่ง/ขนาด (เมตร) · ห้อง = ขนาดห้อง · rot 0-3 = หันหน้าทีละ 90°
  pos_x         numeric not null default 0,
  pos_y         numeric not null default 0,
  rot           smallint not null default 0,
  width         numeric not null default 0.8,
  depth         numeric not null default 0.3,
  height        numeric not null default 1.8,
  levels        smallint not null default 5,
  color         text,
  note          text,
  sort          integer not null default 0,
  is_active     boolean not null default true,
  created_by    uuid,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists book_places_parent_idx on public.book_places(parent_id);
alter table public.book_places enable row level security;
revoke all on public.book_places from anon;

-- เล่มอยู่ที่ไหน (ตู้ + ชั้นที่ / กล่อง) + ลำดับในชั้น · รูปสันหนังสือ
alter table public.book_library add column if not exists spine_r2_key text;
alter table public.book_library add column if not exists place_id uuid references public.book_places(id) on delete set null;
alter table public.book_library add column if not exists place_level smallint;
alter table public.book_library add column if not exists place_pos integer;
create index if not exists book_library_place_idx on public.book_library(place_id);
