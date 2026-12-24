-- ลิงก์ลูกค้า SAMPLE: ค่ากลางต่อแบรนด์ (หมวดหมู่ · ข้อความ · ช้าง · หน้าตา) — หน้าตั้งค่าแบบ A + ข้อ 1-4 · 2026-12-24
--   settings = GallerySettings ใน lib/sample-gallery-settings.ts · version = กันสองคนบันทึกทับกัน
--   หมวดที่ลบเก็บไว้ใน settings (deleted) เอากลับได้ · ประวัติทุกครั้งที่บันทึกอยู่ใน audit log
-- ลงฐานข้อมูลจริงแล้ว 2026-12-24 (เจ้าของอนุญาต) · เพิ่มใหม่อย่างเดียว ไม่แตะข้อมูลเดิม
create table if not exists public.sample_gallery_brand_settings (
  brand_id uuid primary key references public.brands(id) on delete cascade,
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  version integer not null default 1,
  updated_by uuid,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.sample_gallery_brand_settings enable row level security;
revoke all on public.sample_gallery_brand_settings from anon, authenticated;
