-- Creative Studio รอบ 4 — คิวส่งแบบร่างไป Photoshop + ประวัติไฟล์ PSD (เจ้าของอนุมัติ 2026-12-04)
-- 1 แถว = 1 ขนาด ต่อการส่ง 1 ครั้ง · doc_snapshot = สำเนางานตอนกดส่ง (แก้แบบร่างต่อ คิวไม่เปลี่ยน)
-- ส่งซ้ำ = แถวใหม่ (ไม่ทับของเก่า) · PSD เก็บ Drive · PNG งานจบเก็บคลังรูปกลาง (assets)
create table if not exists public.studio_ps_jobs (
  id            uuid primary key default gen_random_uuid(),
  draft_id      uuid not null references public.studio_drafts(id) on delete cascade,
  project_id    uuid references public.studio_projects(id) on delete cascade,
  version_no    int not null default 1,
  size_key      text not null,
  size          jsonb not null default '{}'::jsonb,
  doc_snapshot  jsonb not null default '{}'::jsonb,
  status        text not null default 'queued' check (status in ('queued','building','done','failed','cancelled')),
  requested_by  uuid,
  claimed_by    uuid,
  claimed_at    timestamptz,
  machine       text,
  psd_file_id   text,
  psd_link      text,
  psd_bytes     bigint,
  png_asset_id  uuid,
  png_url       text,
  png_at        timestamptz,
  fonts_missing jsonb not null default '[]'::jsonb,
  error         text,
  is_active     boolean not null default true,
  deleted_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists studio_ps_jobs_draft_idx on public.studio_ps_jobs (draft_id, is_active, created_at desc);
create index if not exists studio_ps_jobs_queue_idx on public.studio_ps_jobs (status, requested_by) where is_active;
alter table public.studio_ps_jobs enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
