-- พอร์ทัลลูกค้า: เข้าด้วยรหัสลูกค้า + รหัสผ่าน 6 หลัก (เจ้าของเลือก 2026-12-03 ข้อ 1,2,3)
-- 1 ร้าน = 1 รหัสเข้าใช้ · เก็บแค่ hash (scrypt+salt) · ผิด 5 ครั้งล็อก 15 นาที · session_ver เพิ่ม = เครื่องที่จำไว้หลุดหมด
-- เข้าผ่าน API service-role เท่านั้น (RLS เปิด ไม่มี policy)
create table if not exists public.customer_portal_access (
  partner_id    uuid primary key references public.partners_v2(id) on delete cascade,
  login_code    text not null unique,
  pin_hash      text,
  pin_salt      text,
  enabled       boolean not null default true,
  failed_count  integer not null default 0,
  locked_until  timestamptz,
  session_ver   integer not null default 1,
  pin_set_at    timestamptz,
  pin_set_by    text,
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
alter table public.customer_portal_access enable row level security;
revoke all on public.customer_portal_access from anon, authenticated;
comment on table public.customer_portal_access is 'พอร์ทัลลูกค้า: รหัสเข้าใช้ต่อร้าน (รหัสลูกค้า + รหัสผ่าน hash) — lib/customer-portal-access-server.ts';
