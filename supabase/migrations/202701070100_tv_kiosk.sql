-- 📺 ทีวีโรงงาน (สเปก 7 · 2026-12-06) — เครื่องทีวี (โทเคนอ่านอย่างเดียว) · layout แดชบอร์ดต่อแผนก · เวอร์ชันที่เผยแพร่
-- เขียน/อ่านผ่าน supabaseAdmin เท่านั้น (RLS เปิด ไม่มี policy · ถอนสิทธิ์ anon/authenticated)
create table if not exists public.erp_tv_devices (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  token_hash text not null unique,          -- sha256 ของโทเคน (ไม่เก็บโทเคนจริง)
  token_hint text,                          -- 4 ตัวท้าย ไว้ดูว่าเป็นลิงก์ไหน
  last_seen_at timestamptz,
  last_ip text,
  last_agent text,
  offline_alerted_at timestamptz,           -- แจ้ง Discord "ทีวีหลุด" ไปแล้ว (เคลียร์เมื่อกลับมา)
  revoked_at timestamptz,
  deleted_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.erp_tv_layouts (
  dept_key text primary key,
  draft jsonb not null default '{"widgets":[]}'::jsonb,
  published jsonb,
  version int not null default 0,
  published_at timestamptz,
  published_by text,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.erp_tv_layout_versions (
  id uuid primary key default gen_random_uuid(),
  dept_key text not null,
  version int not null,
  layout jsonb not null,
  published_by text,
  published_at timestamptz not null default now(),
  note text
);
create index if not exists erp_tv_layout_versions_dept_idx on public.erp_tv_layout_versions (dept_key, version desc);

alter table public.erp_tv_devices enable row level security;
alter table public.erp_tv_layouts enable row level security;
alter table public.erp_tv_layout_versions enable row level security;
revoke all on public.erp_tv_devices, public.erp_tv_layouts, public.erp_tv_layout_versions from anon, authenticated;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order)
values ('tv.manage', 'ตั้งค่าทีวีโรงงาน (แก้แดชบอร์ด · ลิงก์ทีวี)', 'admin', 'แก้ layout จอทีวี · เผยแพร่/ย้อนเวอร์ชัน · สร้าง/ยกเลิกลิงก์ทีวี', false, 150)
on conflict (key) do nothing;
