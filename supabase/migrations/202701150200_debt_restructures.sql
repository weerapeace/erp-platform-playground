-- สเปก 7.3 — ปรับโครงสร้าง/เจรจาหนี้ ทุกประเภท (เจ้าของอนุญาตสร้าง 1 ตาราง 2026-12-08)
-- เงินกู้: ใช้เก็บสถานะ "กำลังเจรจา" แล้วปรับจริงด้วยป๊อป 4 ขั้นเดิม (loan_restructurings) — ผูกกันด้วย loan_restructuring_id
-- OD / บัตร: เก็บเงื่อนไขเดิม vs ใหม่ (jsonb) · กด "ใช้เงื่อนไขใหม่" = อัปเดตก้อนเดิม · ย้อนกลับ = คืนค่าเดิม · ไม่ลบก้อนเดิม
create table if not exists public.debt_restructures (
  id uuid primary key default gen_random_uuid(),
  debt_module text not null check (debt_module in ('loan-contracts','od-facilities','debt-cards')),
  debt_id uuid not null,
  status text not null default 'negotiating' check (status in ('negotiating','applied','cancelled','reverted')),
  effective_date date,
  old_terms jsonb not null default '{}'::jsonb,
  new_terms jsonb not null default '{}'::jsonb,
  fee_amount numeric not null default 0,
  note text,
  attachment_keys text[] not null default '{}',
  new_debt_id uuid,                -- ก้อนใหม่ที่เกิดจากการปรับ (ถ้าเปิดเป็นสัญญาใหม่)
  loan_restructuring_id uuid,      -- เงินกู้: ผูกกับการปรับ 4 ขั้นที่ทำจริง
  applied_at timestamptz,
  reverted_at timestamptz,
  created_by uuid,
  created_by_name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists debt_restructures_debt_idx on public.debt_restructures (debt_module, debt_id) where is_active;
alter table public.debt_restructures enable row level security;
revoke all on public.debt_restructures from anon;
-- อ่าน/เขียนผ่าน API (service role) เท่านั้น — ไม่มี policy ให้ authenticated เขียนตรง
