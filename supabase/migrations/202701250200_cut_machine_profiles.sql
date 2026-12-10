-- โปรไฟล์เครื่องตัด/เลเซอร์ (P2 · 2026-12-10) — ตั้งว่าสี/ชื่อเลเยอร์ไหน = ตัด / สลัก / ขีด … แล้วเลือกตอนส่งออกไฟล์เครื่องตัด
-- ตารางใหม่ (เพิ่มอย่างเดียว) · อ่าน/เขียนผ่าน API เท่านั้น (service role) · ลบ = เก็บในถังขยะ (deleted_at)
create table if not exists public.erp_cut_machine_profiles (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  note text,
  profile jsonb not null default '{}'::jsonb,   -- { layers: { cut|score|engrave|stitch|notch|punch|text: { name, aci, color, export } }, order: [...] } (lib/vector-editor/cut-export cleanCutProfile)
  is_default boolean not null default false,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid, created_by_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid, updated_by_name text,
  deleted_at timestamptz, deleted_by_name text
);
create unique index if not exists erp_cut_machine_profiles_one_default on public.erp_cut_machine_profiles (is_default) where is_default and deleted_at is null;
alter table public.erp_cut_machine_profiles enable row level security;
revoke all on public.erp_cut_machine_profiles from anon, authenticated;
comment on table public.erp_cut_machine_profiles is 'โปรไฟล์เครื่องตัด/เลเซอร์ (สี/ชื่อเลเยอร์ต่อประเภทงาน) — หน้า /admin/cut-machines · API /api/vector-files/cut-profiles';
