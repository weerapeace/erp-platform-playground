-- คลังไฟล์กลาง: กลุ่มแท็ก + ชื่อเก่าที่จำไว้ (รวมแท็กแล้ว ระบบที่ยังส่งชื่อเก่ามา ติดแท็กหลักให้เอง) — 2026-12-06
create table if not exists public.asset_tag_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text,
  sort_order integer not null default 0,
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.asset_tag_groups enable row level security;
revoke all on public.asset_tag_groups from anon, authenticated;

alter table public.asset_tags
  add column if not exists group_id uuid references public.asset_tag_groups(id) on delete set null,
  add column if not exists aliases text[] not null default '{}';
create index if not exists asset_tags_aliases_gin on public.asset_tags using gin (aliases);

insert into public.asset_tag_groups (name, color, sort_order, is_system) values
  ('แบรนด์', '#8b5cf6', 10, false), ('ประเภทสินค้า', '#14b8a6', 20, false), ('สี', '#ec4899', 30, false),
  ('ซีซั่น / แคมเปญ', '#f97316', 40, false), ('การใช้งานไฟล์', '#3b82f6', 50, false),
  ('ที่มา (ระบบตั้งให้)', '#94a3b8', 90, true), ('อื่น ๆ', '#a1a1aa', 99, false)
on conflict (name) do nothing;

-- แท็กที่ระบบตั้งจากชื่อโฟลเดอร์ (slug ภาษาอังกฤษ + ป้ายใน LIBRARY_FOLDER_LABEL) → กลุ่ม "ที่มา (ระบบตั้งให้)"
update public.asset_tags t set group_id = g.id
from public.asset_tag_groups g
where g.is_system and t.group_id is null and (
  t.name ~ '^[a-z0-9_-]+$'
  or t.name in ('สินค้า','สินค้า (รูปเสริม)','สินค้า (Parent)','สินค้า (SKU)','ไอคอนแอป','ไอคอนระบบ','ไอคอนหมวด','ธีมภาพรวม','งานออกแบบ','อัปทั่วไป',
    'รูปเปิดหน้าสินค้า (เว็บ)','รูปสินค้า (เว็บ)','วิดีโอเว็บ','รูปเว็บ','ปกชุดมาใหม่ (เว็บ)','จุดสี (ทะเบียนสี)','ชิ้นส่วนเข็มขัด (Belt Builder)',
    'ไอคอนตั๋วงาน Pattern','ชิ้นส่วนตัวประกอบสินค้า','รูปสินค้าตัวเต็ม (ไม่ลดขนาด)','โลโก้แอป/บริการ')
);
