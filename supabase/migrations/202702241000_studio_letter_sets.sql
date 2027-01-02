-- 🔤 Creative Studio รอบ 20 — คลังชุดตัวอักษรจากรูป (A–Z a–z 0–9 + กล่อง/เส้น) ใช้ซ้ำข้ามโปรเจกต์
--   data = { src: "r2:…", w, h, cap, ink, g: [[ตัว,x,y,w,h,เส้นฐาน]…], parts: [{k,b}] } (lib/letter-set) · ลบ = ถังขยะ (deleted_at) กู้คืนได้
create table if not exists public.studio_letter_sets (
  id          uuid primary key default gen_random_uuid(),
  brand_id    uuid,
  name        text not null,
  data        jsonb not null,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists studio_letter_sets_live_idx on public.studio_letter_sets (updated_at desc) where deleted_at is null;
alter table public.studio_letter_sets enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
revoke all on public.studio_letter_sets from anon, authenticated;
