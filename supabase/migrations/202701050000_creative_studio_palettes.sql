-- 🎨 Creative Studio รอบ 12 — คลังชุดสี + ตัวเลือกสีตอนส่ง Photoshop (เจ้าของอนุมัติ 2026-12-05)
--   studio_palettes: kind 'saved' = ชุดที่ทีมกดบันทึก (แยกตามแบรนด์) · kind 'preset' = ชุดสำเร็จรูป (ผู้ดูแลแก้/เพิ่ม/ลบ)
--   colors = [{ hex: "#rrggbb", name: "ชื่อสี" }] 2–10 สี · ลบ = ถังขยะ (deleted_at) กู้คืนได้
--   studio_ps_jobs.palette = { colors, swatches, bar, tone } ตอนกดส่ง — แผง ISG Studio ใส่ Swatches / แถบสี / ปรับโทนรูป
create table if not exists public.studio_palettes (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null default 'saved' check (kind in ('saved', 'preset')),
  brand_id    uuid,
  name        text not null,
  colors      jsonb not null,
  sort_order  int not null default 0,
  source      text not null default '',
  created_by  uuid,
  created_by_name text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz
);
create index if not exists studio_palettes_kind_idx on public.studio_palettes (kind, brand_id, sort_order) where deleted_at is null;
alter table public.studio_palettes enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น

alter table public.studio_ps_jobs add column if not exists palette jsonb;

insert into public.studio_palettes (kind, name, colors, sort_order, source)
select 'preset', v.name, v.colors::jsonb, v.ord, 'system'
from (values
  ('พาสเทลหวาน', '[{"hex":"#f7c5cc","name":"ชมพูพาสเทล"},{"hex":"#fbe4d8","name":"พีช"},{"hex":"#c9e4de","name":"เขียวมิ้นต์"},{"hex":"#c6def1","name":"ฟ้าพาสเทล"},{"hex":"#5b4b6b","name":"ม่วงเข้ม"}]', 1),
  ('ฤดูร้อนสดใส', '[{"hex":"#ffd166","name":"เหลือง"},{"hex":"#ef476f","name":"ชมพูบานเย็น"},{"hex":"#06d6a0","name":"เขียวสด"},{"hex":"#118ab2","name":"ฟ้าทะเล"},{"hex":"#073b4c","name":"น้ำเงินเข้ม"}]', 2),
  ('ลักชัวรีดำทอง', '[{"hex":"#111111","name":"ดำ"},{"hex":"#2b2b2b","name":"เทาเข้ม"},{"hex":"#c9a227","name":"ทอง"},{"hex":"#e8d9a8","name":"ทองอ่อน"},{"hex":"#ffffff","name":"ขาว"}]', 3),
  ('เอิร์ธโทน', '[{"hex":"#f2e8dc","name":"ครีม"},{"hex":"#d4b996","name":"เบจ"},{"hex":"#a0704f","name":"น้ำตาลอ่อน"},{"hex":"#6b4f3a","name":"น้ำตาล"},{"hex":"#3b2f2f","name":"น้ำตาลเข้ม"}]', 4),
  ('มินิมอลขาวเทา', '[{"hex":"#ffffff","name":"ขาว"},{"hex":"#f1f1f1","name":"เทาอ่อน"},{"hex":"#bdbdbd","name":"เทา"},{"hex":"#616161","name":"เทาเข้ม"},{"hex":"#212121","name":"ดำ"}]', 5),
  ('ลดราคาแดงเหลือง', '[{"hex":"#d62828","name":"แดง"},{"hex":"#f77f00","name":"ส้ม"},{"hex":"#fcbf49","name":"เหลือง"},{"hex":"#fff3d6","name":"ครีม"},{"hex":"#3d0c02","name":"แดงเข้ม"}]', 6),
  ('ทะเลฟ้าใส', '[{"hex":"#e0f4ff","name":"ฟ้าอ่อน"},{"hex":"#90d5ff","name":"ฟ้า"},{"hex":"#2e9cca","name":"ฟ้าทะเล"},{"hex":"#29648a","name":"น้ำเงิน"},{"hex":"#fef6e4","name":"ทราย"}]', 7),
  ('ป่าเขียวธรรมชาติ', '[{"hex":"#edf2e1","name":"เขียวอ่อน"},{"hex":"#a3b18a","name":"เขียวเซจ"},{"hex":"#588157","name":"เขียวใบไม้"},{"hex":"#3a5a40","name":"เขียวป่า"},{"hex":"#344e41","name":"เขียวเข้ม"}]', 8),
  ('วาเลนไทน์', '[{"hex":"#fff0f3","name":"ชมพูนม"},{"hex":"#ffb3c1","name":"ชมพู"},{"hex":"#ff4d6d","name":"ชมพูแดง"},{"hex":"#c9184a","name":"แดงกุหลาบ"},{"hex":"#590d22","name":"แดงไวน์"}]', 9),
  ('คริสต์มาส', '[{"hex":"#b3001b","name":"แดง"},{"hex":"#1b5e20","name":"เขียวสน"},{"hex":"#f4e1a1","name":"ทองอ่อน"},{"hex":"#ffffff","name":"ขาว"},{"hex":"#2d1e17","name":"น้ำตาลเข้ม"}]', 10),
  ('นีออนกลางคืน', '[{"hex":"#0b0221","name":"ม่วงดำ"},{"hex":"#3a0ca3","name":"ม่วง"},{"hex":"#f72585","name":"ชมพูนีออน"},{"hex":"#4cc9f0","name":"ฟ้านีออน"},{"hex":"#e0fbfc","name":"ขาวฟ้า"}]', 11),
  ('วินเทจอบอุ่น', '[{"hex":"#f4e9cd","name":"ครีมเก่า"},{"hex":"#e9b872","name":"มัสตาร์ด"},{"hex":"#c26a4a","name":"อิฐ"},{"hex":"#6c8a7b","name":"เขียวหม่น"},{"hex":"#3e2c23","name":"น้ำตาลเข้ม"}]', 12)
) as v(name, colors, ord)
where not exists (select 1 from public.studio_palettes where kind = 'preset');
