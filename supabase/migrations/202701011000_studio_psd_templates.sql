-- Creative Studio — คลังเทมเพลต Photoshop + คิวใส่รูปลงเทมเพลต (เจ้าของเลือกแบบ B + ข้อ 1-5 · 2027-01-01)
-- ไฟล์ PSD อยู่ Google Drive อย่างเดียว (sizes[].psd_file_id) · ในระบบเก็บแค่ภาพปก + ชิ้นส่วนภาพตัวอย่างขนาดเล็ก
-- ตารางใหม่ล้วน ไม่แก้ studio_ps_jobs เดิม
create table if not exists public.studio_psd_templates (
  id           uuid primary key default gen_random_uuid(),
  code         text not null,
  version_no   int  not null default 1,
  name         text not null,
  name_en      text,
  note         text,
  note_en      text,
  sizes        jsonb not null default '[]'::jsonb,
  lesson       jsonb not null default '[]'::jsonb,
  status       text not null default 'draft' check (status in ('draft','live')),
  source       text not null default 'claude',
  submitted_by uuid,
  approved_by  uuid,
  approved_at  timestamptz,
  is_active    boolean not null default true,
  deleted_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (code, version_no)
);
create index if not exists studio_psd_templates_list_idx on public.studio_psd_templates (is_active, status, updated_at desc);

create table if not exists public.studio_psd_jobs (
  id            uuid primary key default gen_random_uuid(),
  template_id   uuid not null references public.studio_psd_templates(id) on delete restrict,
  project_id    uuid references public.studio_projects(id) on delete set null,
  title         text not null,
  size_key      text not null,
  photos        jsonb not null default '{}'::jsonb,
  words         jsonb not null default '{}'::jsonb,
  color         text,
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
create index if not exists studio_psd_jobs_queue_idx on public.studio_psd_jobs (status, requested_by) where is_active;
create index if not exists studio_psd_jobs_template_idx on public.studio_psd_jobs (template_id);
create index if not exists studio_psd_jobs_project_idx on public.studio_psd_jobs (project_id);

alter table public.studio_psd_templates enable row level security;
alter table public.studio_psd_jobs enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
