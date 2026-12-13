-- ชุดตัวละครจิบิตามเทศกาล (ของกลาง components/avatar-maker · lib/avatar-seasons) — เจ้าของเลือก 2026-12-13
--   avatar_tags          แท็กเทศกาลของชิ้นส่วน (ชิ้นไหนติดแท็กไหน เก็บที่ avatar_parts.meta.tags = [tag id])
--   avatar_seasons       ช่วงเทศกาล: แท็ก + เริ่ม–จบ (+ วนทุกปี) + หมวดที่เปลี่ยน · ใส่ทับ "ตอนแสดงผล" ไม่เขียนทับตัวละครที่ทุกคนบันทึกไว้
--   avatar_season_picks  การกด "สุ่มใหม่" / "เลือกเองในแท็ก" ของแต่ละคน ต่อรอบเทศกาล (occ = วันเริ่มรอบ YYYY-MM-DD เวลาไทย)
--   user_profiles.avatar_season_photo  รูปโปรไฟล์ชุดเทศกาลที่ใส่แทนชั่วคราว { sid, occ, key, normal, sig } → หมดเทศกาลคืนรูปเดิม
-- อ่าน/เขียนผ่าน /api/avatar-parts/seasons เท่านั้น (service role) · ลบ = status 'trash' (กู้คืนได้)

create table public.avatar_tags (
  id uuid primary key default gen_random_uuid(),
  name_th text not null,
  name_en text,
  color text,
  sort_order integer not null default 0,
  status text not null default 'active' check (status in ('active', 'trash')),
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.avatar_seasons (
  id uuid primary key default gen_random_uuid(),
  name_th text not null,
  name_en text,
  tag_id uuid not null references public.avatar_tags(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  repeat_yearly boolean not null default false,
  cats text[] not null default array['outfit', 'hat', 'held', 'facc'],
  seed integer not null default 0,
  early_start_at timestamptz,
  early_end_at timestamptz,
  status text not null default 'active' check (status in ('active', 'trash')),
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint avatar_seasons_range check (ends_at > starts_at)
);
create index avatar_seasons_tag_idx on public.avatar_seasons (tag_id);

create table public.avatar_season_picks (
  season_id uuid not null references public.avatar_seasons(id) on delete cascade,
  person_key text not null,
  occ text not null,
  picks jsonb not null default '{}'::jsonb,
  reroll integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (season_id, person_key, occ)
);

alter table public.user_profiles add column if not exists avatar_season_photo jsonb;

alter table public.avatar_tags enable row level security;
alter table public.avatar_seasons enable row level security;
alter table public.avatar_season_picks enable row level security;
revoke all on public.avatar_tags from anon, authenticated;
revoke all on public.avatar_seasons from anon, authenticated;
revoke all on public.avatar_season_picks from anon, authenticated;
