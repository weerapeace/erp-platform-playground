-- Creative Studio รอบ 5 — ตัวหนังสือ AI + ทะเบียนฟอนต์ + ระบบ prompt กลาง (เจ้าของอนุมัติตาราง 2026-12-04)

-- 1) ทะเบียนฟอนต์ = ต่อยอดตารางฟอนต์แบรนด์เดิม (ใช้ร่วมกับการ์ดของขวัญ) — ไม่สร้างตารางที่ 2
alter table public.gift_card_fonts add column if not exists license text not null default 'unknown';
alter table public.gift_card_fonts add column if not exists license_note text;
alter table public.gift_card_fonts add column if not exists ps_name text;
alter table public.gift_card_fonts add column if not exists updated_at timestamptz not null default now();
do $$ begin
  alter table public.gift_card_fonts add constraint gift_card_fonts_license_chk check (license in ('commercial', 'no_commercial', 'unknown'));
exception when duplicate_object then null; end $$;
comment on column public.gift_card_fonts.license is 'สิทธิ์ใช้งาน: commercial = ใช้ขายได้ · no_commercial = ห้ามใช้ขาย (เตือนก่อนส่งออก) · unknown = ยังไม่ระบุ';
comment on column public.gift_card_fonts.ps_name is 'ชื่อฟอนต์ที่ Photoshop ใช้ (PostScript name) — ว่าง = แผงใช้ฟอนต์สำรอง';

-- 2) ตัวหนังสือศิลป์ที่สร้างแล้ว (AI สร้าง หรือวางผลจากโหมด prompt)
create table if not exists public.studio_type_items (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.studio_projects(id) on delete cascade,
  words        text not null default '' check (char_length(words) <= 200),
  style_key    text,
  prompt       text,
  source       text not null default 'ai' check (source in ('ai', 'manual')),
  r2_key       text not null,
  width        int,
  height       int,
  model        text,
  cost_thb     numeric(10, 4) not null default 0,
  asset_id     uuid references public.assets(id) on delete set null,
  starred_at   timestamptz,
  requested_by uuid,
  is_active    boolean not null default true,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists studio_type_items_project_idx on public.studio_type_items (project_id, is_active, created_at desc);
alter table public.studio_type_items enable row level security;
comment on table public.studio_type_items is 'Creative Studio รอบ 5: ตัวหนังสือศิลป์ (เป็นรูป แก้คำไม่ได้) · lib/creative-studio-type.ts';

-- 3) เพดานรูป AI ต่อโปรเจกต์ (นับเฉพาะที่ AI สร้างแบบเสียเงิน)
alter table public.studio_projects add column if not exists type_cap int not null default 40;
do $$ begin
  alter table public.studio_projects add constraint studio_projects_type_cap_chk check (type_cap between 0 and 500);
exception when duplicate_object then null; end $$;

-- 4) ระบบ prompt กลาง: template = prompt กลางของปุ่ม (แอดมินแก้ · ปุ่มละ 1 อันที่ใช้อยู่ · อันเก่าเก็บเป็นประวัติ) · saved = prompt ที่กดดาวไว้ (รายคน)
create table if not exists public.ai_prompts (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('template', 'saved')),
  service_key text not null check (char_length(service_key) between 1 and 80),
  user_id     uuid,
  title       text check (char_length(title) <= 120),
  body        text not null check (char_length(body) between 1 and 8000),
  is_active   boolean not null default true,
  deleted_at  timestamptz,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists ai_prompts_one_template on public.ai_prompts (service_key) where kind = 'template' and is_active;
create index if not exists ai_prompts_saved_idx on public.ai_prompts (user_id, service_key, is_active) where kind = 'saved';
alter table public.ai_prompts enable row level security;
comment on table public.ai_prompts is 'ระบบ prompt กลาง (โหมด prompt แทน API) · lib/ai-prompt-mode.ts · components/ai-prompt-mode';

-- เข้าผ่าน API (service role) เท่านั้น
revoke all on public.studio_type_items, public.ai_prompts from anon, authenticated;

-- บริการใหม่ในศูนย์ AI: ปิดไว้ก่อน — เจ้าของเปิดเองที่ /admin/paid-services (ระหว่างปิด ปุ่มใช้โหมด prompt)
insert into public.paid_service_settings (key, enabled, updated_by_name)
values ('ai.studio_type_art', false, 'ระบบ (รอบ 5 — รอเจ้าของเปิด)')
on conflict (key) do nothing;
