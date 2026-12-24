-- Workflow การผลิตบนผังคลัง 3D (เจ้าของเลือก 2026-12-24: แบบ A + ข้อเสนอ 1-6) · คู่มือ docs/warehouse-flow.md
--   live = เส้นทางที่ใช้จริง (1 แบบกระเป๋า = 1 แถว) · draft = ร่างลองจัด (live_id ชี้เส้นทางจริง) · version = ประวัติก่อนใช้ร่าง/ก่อนย้อน
--   steps = รายการขั้นเรียงลำดับ (จุดงานบนพื้น + นาที + คน + แผนก) ตรวจ/ทำความสะอาดใน API ด้วย lib/warehouse-flow cleanSteps
--   ลบแบบเก็บไว้ก่อน (deleted_at) · RLS เปิด ไม่มี policy → อ่าน/เขียนผ่าน API /api/inventory/layout/flows เท่านั้น
create table public.erp_wh_flows (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.erp_wh_sites(id),
  kind text not null default 'live' check (kind in ('live', 'draft', 'version')),
  live_id uuid references public.erp_wh_flows(id),
  name text not null default '',
  name_en text not null default '',
  steps jsonb not null default '[]'::jsonb check (jsonb_typeof(steps) = 'array'),
  sort int not null default 0,
  created_by uuid,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((kind = 'live') = (live_id is null))
);
create index erp_wh_flows_site_idx on public.erp_wh_flows(site_id, kind);
create index erp_wh_flows_live_idx on public.erp_wh_flows(live_id, created_at desc);
alter table public.erp_wh_flows enable row level security;
revoke all on public.erp_wh_flows from anon, authenticated;
