-- Creative Studio — ตัวหนังสือแต่งแบนเนอร์ (พิมพ์คำเอง + คลังคำเด่น AI) · เจ้าของเลือกแบบ A + ข้อ 1–5 (2027-01-01)
-- เพิ่มอย่างเดียว: 1 ตารางใหม่ + 1 ช่องใหม่ในงาน Photoshop ไม่แก้/ลบข้อมูลเดิม
create table if not exists public.studio_letterings (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('typed','ai')),
  line1      text not null default '',
  line2      text not null default '',
  style_key  text,
  color      text,
  r2_key     text not null,
  width      int not null,
  height     int not null,
  prompt     text,
  asset_id   uuid,
  checked_at timestamptz,
  checked_by uuid,
  created_by uuid,
  updated_by uuid,
  is_active  boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (line1 <> '' or line2 <> '')
);
create index if not exists studio_letterings_list_idx on public.studio_letterings (is_active, kind, created_at desc);
alter table public.studio_letterings enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
alter table public.studio_psd_jobs add column if not exists lettering jsonb;
