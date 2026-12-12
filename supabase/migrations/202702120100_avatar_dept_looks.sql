-- ชุดตั้งต้นตัวละครจิบิตามแผนก (ของกลาง components/avatar-maker) — 1 แผนก = 1 แถว
-- look = { same: bool, f: {outfit,oc,hat,tc}, m: {outfit,oc,hat,tc} } · same=true ใช้ชุดฝั่ง f กับทั้งสองเพศ
-- อ่าน/เขียนผ่าน /api/avatar-parts/dept เท่านั้น (service role)
create table if not exists public.avatar_dept_looks (
  department_id uuid primary key references public.departments(id) on delete cascade,
  look jsonb not null,
  updated_by uuid,
  updated_by_name text,
  updated_at timestamptz not null default now()
);
alter table public.avatar_dept_looks enable row level security;
revoke all on public.avatar_dept_looks from anon, authenticated;
