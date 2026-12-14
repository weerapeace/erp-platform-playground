-- ข้ามข้อความพร้อมของงาน (เจ้าของเลือก 2026-12-14 ข้อ 3 + 6): ข้อที่ข้าม = นับว่าผ่าน · โชว์ "ข้ามแล้ว · ใคร" · ยกเลิกข้ามได้
-- ลบแบบเก็บไว้ (deleted_at) · เขียนผ่าน API /api/creative-tasks/[id]/readiness-skips เท่านั้น (service role) + audit
create table if not exists public.erp_task_readiness_skips (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.erp_creative_tasks(id) on delete cascade,
  item_key text not null,
  skipped_by uuid,
  skipped_by_name text,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid
);
create unique index if not exists erp_task_readiness_skips_live on public.erp_task_readiness_skips (task_id, item_key) where deleted_at is null;
create index if not exists erp_task_readiness_skips_task on public.erp_task_readiness_skips (task_id);
alter table public.erp_task_readiness_skips enable row level security;
revoke all on public.erp_task_readiness_skips from anon, authenticated;
comment on table public.erp_task_readiness_skips is 'ข้อความพร้อมที่ผู้ใช้กดข้ามในงาน (lib/task-readiness) · ข้าม = ผ่าน';
