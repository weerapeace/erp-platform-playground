-- 🔑 คำขอสิทธิ์ (เจ้าของสั่ง 2026-12-17) — พนักงานกด "ขอสิทธิ์" ตรงข้อความ "ไม่มีสิทธิ์" → แอดมินกด อนุญาต / ไม่อนุญาต
--   อนุญาต = ให้สิทธิ์รายคน (erp_user_permissions mode grant) เฉพาะคนที่ขอ · ย้อนกลับได้ (prev_mode เก็บค่าเดิมไว้คืน)
--   กันกดซ้ำ: คำขอเดิมที่ยังรอ (pending) ของคน+สิทธิ์เดียวกันมีได้ใบเดียว (unique partial index)
--   อ่าน/เขียนผ่าน API เซิร์ฟเวอร์เท่านั้น (/api/permission-requests · supabaseAdmin) → เปิด RLS ไม่มี policy = anon/authenticated เข้าตรงไม่ได้
create table if not exists public.erp_permission_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users(id) on delete cascade,
  permission_key text not null,
  reason         text,
  page_url       text,
  status         text not null default 'pending' check (status in ('pending', 'approved', 'denied', 'cancelled')),
  prev_mode      text check (prev_mode in ('grant', 'revoke')),
  decided_by     uuid references auth.users(id) on delete set null,
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create unique index if not exists erp_permission_requests_one_pending
  on public.erp_permission_requests (user_id, permission_key) where status = 'pending';
create index if not exists erp_permission_requests_status_created
  on public.erp_permission_requests (status, created_at desc);

alter table public.erp_permission_requests enable row level security;
revoke all on public.erp_permission_requests from anon, authenticated;

comment on table public.erp_permission_requests is 'คำขอสิทธิ์จากพนักงาน (ปุ่มขอสิทธิ์) · แอดมินอนุญาต/ไม่อนุญาต · /api/permission-requests';
