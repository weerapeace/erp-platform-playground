-- 🎨 Creative Studio รอบ 11 — ชุดทดสอบ "AI อ่านเอฟเฟกต์" 50 แบบ (เจ้าของอนุมัติ 2 ตาราง 2026-12-05)
--   studio_effect_cases = รูปตัวอย่างประจำข้อ 1–50 (1 แถวต่อข้อ · เปลี่ยนรูป = แก้แถว · เอารูปออก = asset_id null, ย้อนได้จาก audit)
--   studio_effect_reads = ผล AI อ่านแต่ละครั้ง + คะแนนอัตโนมัติ + คนกดแก้ ผ่าน/พลาด · ลบ = deleted_at (เก็บไว้ก่อน)
create table if not exists public.studio_effect_cases (
  case_no     smallint primary key check (case_no between 1 and 50),
  asset_id    uuid references public.assets(id) on delete set null,
  note        text,
  updated_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.studio_effect_cases enable row level security;

create table if not exists public.studio_effect_reads (
  id          uuid primary key default gen_random_uuid(),
  case_no     smallint not null check (case_no between 1 and 50),
  asset_id    uuid not null references public.assets(id) on delete cascade,
  model       text,
  result      jsonb not null,
  cost_thb    numeric(10,2) not null default 0,
  auto_pass   boolean not null default false,
  hits        text[] not null default '{}',
  verdict     text check (verdict in ('pass','fail')),
  verdict_by  uuid,
  verdict_at  timestamptz,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists studio_effect_reads_case_idx on public.studio_effect_reads (case_no, created_at desc) where deleted_at is null;
alter table public.studio_effect_reads enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
