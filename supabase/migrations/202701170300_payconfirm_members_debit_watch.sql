-- PayConfirm (สเปกการเงินข้อ 5.3 / 5.5 / 8) รอบ 3 — เพิ่มอย่างเดียว ไม่แตะข้อมูลเดิม
--
-- 1) slip_group_members = สมาชิกกลุ่ม LINE รับสลิป (ชื่อ + หน้าที่) · ลบ = is_active false (กู้คืนได้)
--    user_email = ผูกกับบัญชีผู้ใช้ ERP (ไม่บังคับ) → สลิปที่คนนี้อัปโหลด ระบบเสนอบัญชีต้นทางที่เขาใช้
-- 2) member_accounts = บัญชีบริษัทที่สมาชิกแต่ละคนใช้โอน (ติ๊กได้หลายบัญชี)
-- 3) cashflow_opening_balances.bank_account_id = ยอดเงินตั้งต้นแถวนี้คือบัญชีธนาคารบริษัทบัญชีไหน (ไม่บังคับ)
-- 4) loan_contracts.debit_account_id / debt_cards.debit_account_id = หนี้นี้หักบัญชีอัตโนมัติจากบัญชีไหน (ไม่บังคับ)
--    → แถบ "เตือนล่วงหน้า" หน้า PayConfirm: เงินในบัญชีจะพอวันตัดไหม
--    ตั้งใจไม่ใส่ foreign key ที่ 3 ตารางเดิม (กันกับดัก embed ของ PostgREST ที่มีเส้นทางหลายเส้น) — API เช็กเองว่าบัญชีมีจริง
create table if not exists public.slip_group_members (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  role text not null default '',
  user_email text,
  note text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by text, updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.member_accounts (
  member_id uuid not null references public.slip_group_members(id),
  account_id uuid not null references public.company_bank_accounts(id),
  created_by text,
  created_at timestamptz not null default now(),
  primary key (member_id, account_id)
);

alter table public.cashflow_opening_balances add column if not exists bank_account_id uuid;
alter table public.loan_contracts add column if not exists debit_account_id uuid;
alter table public.debt_cards add column if not exists debit_account_id uuid;

-- เข้าผ่าน API ของ ERP (service_role) เท่านั้น
alter table public.slip_group_members enable row level security;
alter table public.member_accounts enable row level security;
revoke all on public.slip_group_members from anon, authenticated;
revoke all on public.member_accounts from anon, authenticated;
