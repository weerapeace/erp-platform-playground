-- ✂️ วางแบบบนผ้าลาย — โหมดลูกค้า (เจ้าของสั่ง 2026-12-10)
-- ลิงก์ลูกค้า 1 แถว = ร้าน/ลูกค้า 1 ราย · เข้าด้วย "รหัสใช้ครั้งเดียว" (เก็บแบบแฮช) · มีวันหมดอายุ · โควตารูป AI
-- ผ้า/แผนที่ลูกค้าสร้าง ผูก customer_link_id → ลูกค้าเห็นแค่ของตัวเอง · พนักงานเห็นทั้งหมด (ป้าย "จากลูกค้า")
create table if not exists public.fabric_lay_customer_links (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  label text not null,
  label_en text,
  partner_id uuid,
  code_hash text,
  code_salt text,
  code_custom boolean not null default false,
  code_issued_at timestamptz,
  code_used_at timestamptz,
  expires_at timestamptz not null,
  pattern_ids uuid[] not null default '{}',
  ai_quota integer not null default 10,
  ai_used integer not null default 0,
  session_ver integer not null default 1,
  failed_count integer not null default 0,
  locked_until timestamptz,
  renew_requested_at timestamptz,
  last_seen_at timestamptz,
  note text,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.fabric_lay_customer_links enable row level security;
revoke all on public.fabric_lay_customer_links from anon, authenticated;

alter table public.fabric_lay_fabrics add column if not exists customer_link_id uuid references public.fabric_lay_customer_links(id) on delete set null;
alter table public.fabric_lay_plans add column if not exists customer_link_id uuid references public.fabric_lay_customer_links(id) on delete set null;
create index if not exists fabric_lay_fabrics_customer_link_idx on public.fabric_lay_fabrics(customer_link_id) where customer_link_id is not null;
create index if not exists fabric_lay_plans_customer_link_idx on public.fabric_lay_plans(customer_link_id) where customer_link_id is not null;
