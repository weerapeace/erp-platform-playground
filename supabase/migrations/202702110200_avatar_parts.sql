-- คลังชิ้นส่วนตัวละครจิบิ (ของกลาง components/avatar-maker) — พนักงานส่งชิ้นส่วนจาก ChatGPT · แอดมินอนุมัติ
-- อ่าน/เขียนผ่าน /api/avatar-parts เท่านั้น (service role) — ไม่เปิด policy ให้หน้าเว็บอ่านตรง
create table if not exists public.avatar_parts (
  id uuid primary key default gen_random_uuid(),
  part_key text not null unique,                 -- ค่าที่เก็บใน user_profiles.avatar_config เช่น u-ab12cd34
  category text not null check (category in ('hair','eyes','brows','mouth','hat','facc','outfit')),
  gender text check (gender in ('f','m')),       -- null = ใช้ได้ทั้งสองเพศ
  name_th text not null,
  name_en text,
  image_key text not null,                       -- R2: ชิ้นที่ตัดแล้ว 362x620 PNG
  source_key text,                               -- R2: รูปต้นฉบับจาก AI
  meta jsonb not null default '{}'::jsonb,       -- {clip_hair: bool}
  status text not null default 'pending' check (status in ('pending','approved','rejected','trash')),
  status_before_trash text,
  reject_reason text,
  sort_order integer not null default 0,
  submitted_by uuid,
  submitted_by_name text,
  reviewed_by uuid,
  reviewed_by_name text,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists avatar_parts_status_idx on public.avatar_parts (status, category, sort_order);
alter table public.avatar_parts enable row level security;
revoke all on public.avatar_parts from anon, authenticated;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order)
values ('avatar.parts.manage', 'Manage avatar parts', 'Admin', 'อนุมัติ / แก้ / ลบ / เรียงลำดับ ชิ้นส่วนตัวละครจิบิ (พนักงานทุกคนส่งชิ้นส่วนได้ รอแอดมินอนุมัติ)', false, 1950)
on conflict (key) do nothing;
