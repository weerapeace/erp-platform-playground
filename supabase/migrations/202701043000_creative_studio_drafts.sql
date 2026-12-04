-- Creative Studio รอบ 3 — แบบร่าง (ผืนผ้าใบ) + แม่แบบตั้งต้น (เจ้าของอนุมัติ 2026-12-04)
-- 1 แถว = แบบร่าง 1 เวอร์ชันของโปรเจกต์ (kind='draft') หรือแม่แบบ 1 ชิ้น (kind='template' · ไม่มีโปรเจกต์)
-- sizes = [{key,label,w,h}] (px) · docs = { <size key>: CardDoc (หน่วย px · ตัวออกแบบการ์ดโหมดพิกเซล) }
create table if not exists public.studio_drafts (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null default 'draft' check (kind in ('draft','template')),
  project_id    uuid references public.studio_projects(id) on delete cascade,
  brand_id      uuid,
  name          text not null check (char_length(name) between 1 and 120),
  version_no    int not null default 1,
  parent_id     uuid references public.studio_drafts(id) on delete set null,
  from_ref_id   uuid references public.studio_references(id) on delete set null,
  sizes         jsonb not null default '[]'::jsonb,
  docs          jsonb not null default '{}'::jsonb,
  status        text not null default 'draft' check (status in ('draft','review','approved','changes')),
  created_by    uuid,
  updated_by    uuid,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  constraint studio_drafts_kind_project check ((kind = 'draft') = (project_id is not null))
);
create index if not exists studio_drafts_project_idx on public.studio_drafts (project_id, is_active, version_no);
create index if not exists studio_drafts_template_idx on public.studio_drafts (kind, brand_id, is_active) where kind = 'template';
alter table public.studio_drafts enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
