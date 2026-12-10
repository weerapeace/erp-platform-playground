-- Vector Editor เซสชัน 11 — ลิงก์ให้ลูกค้าดูตัวอย่าง (Mockup) แล้วกดอนุมัติ/ขอแก้ (เพิ่มอย่างเดียว)
--   1 แถว = 1 ลิงก์ที่ส่งให้ลูกค้า ผูกไฟล์ + เวอร์ชันที่ส่ง + รูปตัวอย่าง (เวอร์ชันชนิด export ใน Drive)
--   ลิงก์ = โทเคน HMAC (มีวันหมดอายุในตัว) · ยกเลิกลิงก์ = cancelled_at (ไม่ลบ) · ผลลูกค้า = status + comment
--   เข้าถึงผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + ถอนสิทธิ์ anon/authenticated)
create table if not exists public.erp_vector_approvals (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.erp_vector_files(id) on delete cascade,
  version_id uuid references public.erp_vector_file_versions(id) on delete set null,
  mockup_version_id uuid references public.erp_vector_file_versions(id) on delete set null,
  title text,
  note text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'changes')),
  customer_name text,
  customer_comment text,
  decided_at timestamptz,
  expires_at timestamptz not null,
  pin_hash text,
  watermark boolean not null default true,
  allow_download boolean not null default false,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  sent_line_at timestamptz,
  sent_line_by_name text,
  cancelled_at timestamptz,
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
create index if not exists erp_vector_approvals_file_idx on public.erp_vector_approvals (file_id, created_at desc);
alter table public.erp_vector_approvals enable row level security;
revoke all on public.erp_vector_approvals from anon, authenticated;
comment on table public.erp_vector_approvals is 'ลิงก์อนุมัติลูกค้าของไฟล์ Vector (Mockup → อนุมัติ/ขอแก้) · อ่าน/เขียนผ่าน /api/vector-files/[id]/approvals และ /api/vector-approval/[token]';
