-- คลังไอคอนขยับที่อัปโหลดเอง (เจ้าของอนุมัติ 2026-12-11) · lib/anim-icons.ts · API /api/admin/anim-icons · หน้า /admin/icons แท็บ "คลังไอคอนขยับ"
--   1 แถว = 1 ไอคอน · ค่าไอคอนที่ที่อื่นเก็บ = "a:u-<code>" (อ้างรหัส ไม่อ้างไฟล์ → แก้ชื่อ/เปลี่ยนไฟล์แล้วทุกที่เปลี่ยนตาม)
--   kind lottie/webp/gif/apng = ไฟล์อยู่ R2 (r2_key · ลงคลังไฟล์กลาง assets ด้วย asset_id)
--   kind svg = เก็บโค้ด SVG ที่กรองสคริปต์ออกแล้วในแถวนี้ (svg_markup) และวาดผ่าน <img> เท่านั้น — ไม่มีลิงก์ไฟล์ SVG ให้เปิดตรง (กันสคริปต์แฝง)
--   ลบ = deleted_at (ถังขยะ กู้คืนได้) · ที่ที่ใช้อยู่ยังวาดได้ตามเดิมแม้อยู่ในถังขยะ
-- เพิ่มอย่างเดียว ไม่แตะตารางเดิม · อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
create table if not exists public.erp_anim_icons (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9]{4,24}$'),
  name text not null check (char_length(name) between 1 and 80),
  name_en text check (name_en is null or char_length(name_en) <= 80),
  category text not null default 'other',
  kind text not null check (kind in ('lottie','svg','webp','gif','apng')),
  r2_key text,
  svg_markup text check (svg_markup is null or char_length(svg_markup) <= 65536),
  asset_id uuid,
  tint boolean not null default false,
  sort integer not null default 0,
  size_bytes integer,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint erp_anim_icons_file_chk check ((kind = 'svg' and svg_markup is not null) or (kind <> 'svg' and r2_key is not null))
);
create index if not exists erp_anim_icons_live_idx on public.erp_anim_icons (category, sort) where deleted_at is null;

alter table public.erp_anim_icons enable row level security;
revoke all on public.erp_anim_icons from anon, authenticated;
