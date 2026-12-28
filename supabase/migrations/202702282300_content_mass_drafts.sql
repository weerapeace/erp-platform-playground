-- 📝 ดราฟต์ของ "วางแผนแบบ Mass" ในปฏิทินคอนเทนต์ — เจ้าของเลือก 2026-12-28 (แบบ A + ข้อเสนอ 1: เซฟอัตโนมัติ หลายแผนค้าง ทีมทำต่อกันได้)
-- 1 แถว = 1 แผนที่ทำค้าง · data (jsonb) = โจทย์ + โพสต์ที่ร่าง + รูป (lib/marketing/mass-drafts.ts) · rev = เลขกันเซฟทับกัน
-- ลบ = เก็บไว้ก่อน (deleted_at) กู้คืนได้ · ไม่แตะตารางเดิมใด ๆ
-- RLS: เปิด ไม่มี policy = เข้าได้เฉพาะ service role ผ่าน API (/api/marketing/content-plan/mass-drafts — guardApi + audit)

create table if not exists public.content_mass_drafts (
  id              uuid primary key default gen_random_uuid(),
  name            text not null,
  brand_id        uuid,
  data            jsonb not null default '{}'::jsonb,
  rev             integer not null default 1,
  post_count      integer not null default 0,
  ready_count     integer not null default 0,
  status          text not null default 'open' check (status in ('open', 'done')),
  created_by      uuid,
  created_by_name text,
  updated_by      uuid,
  updated_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
comment on table public.content_mass_drafts is 'แผน Mass ที่ทำค้าง (ปฏิทินคอนเทนต์) · lib/marketing/mass-drafts.ts';
create index if not exists content_mass_drafts_updated_idx on public.content_mass_drafts (updated_at desc);
alter table public.content_mass_drafts enable row level security;
revoke all on public.content_mass_drafts from anon, authenticated;
