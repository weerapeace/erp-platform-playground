-- จ่ายงานเหมา รอบ 4 (2026-12-11 เจ้าของเลือก): จุดสแกน ใบงาน → บาร์โค้ดงาน → บัตรพนักงาน → จำนวน
-- เหตุผล:
--   1) piecework_jobs.code = รหัสบาร์โค้ดของงาน (PJ-001…) พิมพ์แปะผนัง/โต๊ะกลาง · ไม่ชนรหัส MO/SKU/Parent/พนักงาน (ตรวจ DB แล้ว: ไม่มีอะไรขึ้นต้น PJ-)
--   2) piecework_job_sets = "ชุดงาน" (เช่น เย็บ+ติดดาว+ยัดนุ่น) สแกนบาร์โค้ดเดียว (PJS-001…) ได้หลายขั้น · แก้/ลบ (เก็บไว้ is_active false) ได้
alter table public.piecework_jobs add column if not exists code text;
with numbered as (
  select id, row_number() over (order by sort_order nulls last, created_at, name) as n from public.piecework_jobs where code is null
), base as (select coalesce(max(nullif(regexp_replace(code, '\D', '', 'g'), '')::int), 0) as m from public.piecework_jobs where code ~ '^PJ-\d+$')
update public.piecework_jobs j set code = 'PJ-' || lpad((base.m + numbered.n)::text, 3, '0') from numbered, base where j.id = numbered.id;
create unique index if not exists piecework_jobs_code_uidx on public.piecework_jobs (upper(code)) where code is not null;

create table if not exists public.piecework_job_sets (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  name_en text,
  job_ids uuid[] not null default '{}',
  sort_order int not null default 0,
  is_active boolean not null default true,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists piecework_job_sets_code_uidx on public.piecework_job_sets (upper(code));
alter table public.piecework_job_sets enable row level security;
revoke all on public.piecework_job_sets from anon, authenticated;
