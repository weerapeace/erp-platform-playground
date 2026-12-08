-- ตรวจตามสเตทเมนต์ (Reconcile · สเปกการเงินข้อ 6 + ข้อ 8) — เพิ่มตารางใหม่อย่างเดียว ไม่แตะข้อมูลเดิม
--
-- statement_files     = ไฟล์สเตทเมนต์ 1 ไฟล์ (หรือ 1 ครั้งที่วาง) ของบัญชีบริษัท 1 บัญชี — ไฟล์จริงอยู่ในไฟล์แนบกลาง
--                        (erp_record_files · entity_type 'statement_files') · ยกเลิก = status 'cancelled' (กู้คืนได้)
-- statement_lines     = บรรทัดเงินเข้า-ออกในสเตทเมนต์ · fingerprint กันบรรทัดซ้ำ (ต่อบัญชี) · ยกเลิกไฟล์ = is_active false
-- reconcile_results   = "การตัดสินของคน" ต่อบรรทัด/ต่อรายการในระบบ (แก้สถานะ · แก้ยอด · ปล่อยผ่าน · จับคู่เอง · ทำรายการแก้แล้ว)
--                        ผลจับคู่อัตโนมัติคิดสดทุกครั้งที่เปิดหน้า (lib/reconcile.ts) แล้วทับด้วยแถวในตารางนี้
-- reconcile_edit_log  = log การแก้ทุกครั้ง (ค่าเดิม → ค่าใหม่) นอกจาก audit_logs กลาง
-- reconcile_status_colors = สีของ 4 สถานะ ต่อผู้ใช้ (⚙ ที่หัวตาราง)
-- เข้าผ่าน API ของ ERP (service_role) เท่านั้น · API /api/reconcile/* · กติกา lib/reconcile.ts

create table if not exists public.statement_files (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.company_bank_accounts(id),
  file_name text not null default '',
  file_kind text not null default 'csv' check (file_kind in ('csv', 'excel', 'pdf', 'image', 'paste')),
  record_file_id uuid,                     -- erp_record_files.id ของไฟล์ต้นฉบับ (ถ้ามี)
  period_from date,
  period_to date,
  line_count integer not null default 0,
  skipped_count integer not null default 0,
  status text not null default 'active' check (status in ('active', 'cancelled')),
  note text not null default '',
  created_by text, updated_by text,
  cancelled_at timestamptz, cancelled_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists statement_files_account_idx on public.statement_files (account_id, created_at desc);

create table if not exists public.statement_lines (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references public.statement_files(id),
  account_id uuid not null references public.company_bank_accounts(id),
  line_no integer not null default 0,
  line_date date not null,
  description text not null default '',
  money_in numeric(14,2) not null default 0,
  money_out numeric(14,2) not null default 0,
  balance numeric(14,2),
  fingerprint text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists statement_lines_account_date_idx on public.statement_lines (account_id, line_date) where is_active;
create unique index if not exists statement_lines_fingerprint_key on public.statement_lines (account_id, fingerprint) where is_active;

create table if not exists public.reconcile_results (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.company_bank_accounts(id),
  statement_line_id uuid references public.statement_lines(id),
  system_ref text,                         -- รายการในระบบที่จับคู่ (เช่น po:<id> · pm:<id> · lp:<id>)
  system_label text not null default '',
  status text check (status in ('matched', 'amount_mismatch', 'missing_in_system', 'missing_in_statement')),   -- null = ใช้ผลอัตโนมัติ
  override_amount numeric(14,2),           -- ยอดตามระบบที่คนแก้ (ใช้ในการตรวจนี้)
  diff numeric(14,2),
  note text not null default '',
  resolution text check (resolution in ('released', 'new_expense', 'fee', 'matched', 'undone', 'other_account', 'amount_fixed', 'edited')),
  other_account_id uuid references public.company_bank_accounts(id),
  match_id uuid,                           -- payment_matches.id ที่สร้างจากการแก้ (บันทึกรายจ่ายใหม่ / จับคู่ตัดยอด)
  is_active boolean not null default true,
  resolved_by text, resolved_at timestamptz,
  created_by text, updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists reconcile_results_line_key on public.reconcile_results (statement_line_id) where is_active and statement_line_id is not null;
create unique index if not exists reconcile_results_sysref_key on public.reconcile_results (account_id, system_ref) where is_active and statement_line_id is null and system_ref is not null;
create index if not exists reconcile_results_account_idx on public.reconcile_results (account_id) where is_active;

create table if not exists public.reconcile_edit_log (
  id uuid primary key default gen_random_uuid(),
  result_id uuid references public.reconcile_results(id),
  account_id uuid references public.company_bank_accounts(id),
  statement_line_id uuid,
  system_ref text,
  action text not null,
  before jsonb,
  after jsonb,
  note text not null default '',
  actor text,
  created_at timestamptz not null default now()
);
create index if not exists reconcile_edit_log_account_idx on public.reconcile_edit_log (account_id, created_at desc);

create table if not exists public.reconcile_status_colors (
  user_id uuid not null,
  status text not null check (status in ('matched', 'amount_mismatch', 'missing_in_system', 'missing_in_statement')),
  color text not null check (color ~ '^#[0-9a-fA-F]{6}$'),
  updated_at timestamptz not null default now(),
  primary key (user_id, status)
);

alter table public.statement_files enable row level security;
alter table public.statement_lines enable row level security;
alter table public.reconcile_results enable row level security;
alter table public.reconcile_edit_log enable row level security;
alter table public.reconcile_status_colors enable row level security;
revoke all on public.statement_files from anon, authenticated;
revoke all on public.statement_lines from anon, authenticated;
revoke all on public.reconcile_results from anon, authenticated;
revoke all on public.reconcile_edit_log from anon, authenticated;
revoke all on public.reconcile_status_colors from anon, authenticated;
