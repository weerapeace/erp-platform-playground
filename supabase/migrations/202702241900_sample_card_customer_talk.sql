-- ลิงก์ลูกค้า SAMPLE: ชื่อรุ่น/รหัสที่ลูกค้าตั้งเอง + คุยงานรายชุด (เจ้าของเลือกแบบ A + ข้อ 1-6 · 2026-12-24)
--   ref = การ์ดที่ลูกค้าเห็น: "album:<uuid>" หรือ "sku:<uuid>" (สินค้าที่ยืนยันคู่แล้ว)
--   ชุดที่ผูกใบงานออกแบบแล้ว ข้อความใหม่ลง design_sheet_comments · ตารางนี้เก็บเฉพาะชุดที่ยังไม่มีใบงาน
-- ลงฐานข้อมูลจริงแล้ว 2026-12-24 (เจ้าของอนุญาต) · เพิ่มใหม่อย่างเดียว ไม่แตะข้อมูลเดิม
-- ต้องลงหลัง 202702240900_sample_gallery_links.sql

create table if not exists public.sample_card_customer_info (
  ref text primary key check (ref ~ '^(album|sku):[0-9a-f-]{36}$'),
  brand_id uuid references public.brands(id) on delete set null,
  name text check (char_length(name) <= 120),
  code text check (char_length(code) <= 60),
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sample_card_messages (
  id uuid primary key default gen_random_uuid(),
  ref text not null check (ref ~ '^(album|sku):[0-9a-f-]{36}$'),
  brand_id uuid references public.brands(id) on delete set null,
  link_id uuid references public.sample_gallery_links(id) on delete set null,
  side text not null check (side in ('customer', 'staff')),
  author text check (char_length(author) <= 120),
  body text not null check (char_length(body) between 1 and 1000),
  created_by uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists sample_card_messages_ref_idx on public.sample_card_messages (ref, created_at) where deleted_at is null;

-- อ่าน/เขียนผ่านหลังบ้าน (service role) เท่านั้น
alter table public.sample_card_customer_info enable row level security;
alter table public.sample_card_messages enable row level security;
revoke all on public.sample_card_customer_info from anon, authenticated;
revoke all on public.sample_card_messages from anon, authenticated;
