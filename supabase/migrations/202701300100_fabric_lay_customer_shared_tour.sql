-- โหมดลูกค้าวางผ้า: ผ้าของร้านที่แชร์ให้ลิงก์ (ลูกค้าใช้วางแผนได้ แก้/ลบไม่ได้) + ตั้งค่าของโมดูล (หน้าวิธีใช้ + รูป)
alter table public.fabric_lay_customer_links add column if not exists fabric_ids uuid[] not null default '{}';

create table if not exists public.fabric_lay_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table public.fabric_lay_settings enable row level security;
revoke all on public.fabric_lay_settings from anon, authenticated;
