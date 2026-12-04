-- Creative Studio รอบ 2 — รูปตัวอย่างของโปรเจกต์ + ผล "AI อ่านรูป" (เจ้าของอนุมัติ 2026-12-04)
-- 1 แถว = รูปตัวอย่าง 1 รูปในโปรเจกต์ · ตัวรูปอยู่คลังกลาง (assets) ไม่เก็บซ้ำ
-- ai_result = { palette:[{hex,name}], zones:[{t,x,y,w,h,c}] (สัดส่วน 0–1), fonts:[{name,role}], mood, notes }
create table if not exists public.studio_references (
  id            uuid primary key default gen_random_uuid(),
  project_id    uuid not null references public.studio_projects(id) on delete cascade,
  asset_id      uuid not null references public.assets(id),
  source_url    text check (source_url is null or char_length(source_url) <= 2000),
  sort_order    int not null default 0,
  ai_result     jsonb,
  ai_model      text,
  ai_cost_thb   numeric(10,4),
  ai_read_at    timestamptz,
  ai_edited_at  timestamptz,
  created_by    uuid,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index if not exists studio_references_project_idx on public.studio_references (project_id, is_active, sort_order);
create index if not exists studio_references_asset_idx on public.studio_references (asset_id);
alter table public.studio_references enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
