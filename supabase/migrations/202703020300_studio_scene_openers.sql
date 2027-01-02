-- 🎭 ตัวเปิดฉากของเทมเพลตภาพขยับที่ผู้ใช้เก็บไว้ใช้ซ้ำ ("แบบของฉัน")
--   data = { set, move, count, size, art: [{key,th,en,off}] } (lib/studio-opener) · งานที่ใช้แล้วจำสำเนาของตัวเอง ลบแบบไม่กระทบงาน · ลบ = ถังขยะ (deleted_at)
create table if not exists public.studio_scene_openers (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  name_en     text not null default '',
  data        jsonb not null,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists studio_scene_openers_live_idx on public.studio_scene_openers (updated_at desc) where deleted_at is null;
alter table public.studio_scene_openers enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
revoke all on public.studio_scene_openers from anon, authenticated;
