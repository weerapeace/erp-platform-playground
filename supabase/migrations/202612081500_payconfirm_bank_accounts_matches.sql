-- PayConfirm (สเปกการเงินข้อ 5) เฟส 1 — เจ้าของอนุญาตสร้าง 2 ตาราง (2026-12-08)
--
-- 1) company_bank_accounts = บัญชีธนาคารของบริษัทในกลุ่ม (LM / ISG)
--    ใช้ร่วม: PayConfirm (บัญชีต้นทางของสลิป) · Reconcile (ข้อ 6 สเตทเมนต์แยกตามบัญชี) · ที่มาของเงิน (ข้อ 3)
--    ลบ = is_active false (ถังขยะ กู้คืนได้) — ห้ามลบแถวจริง เพราะ payment_matches อ้างถึง
--
-- 2) payment_matches = หลักฐานการจ่าย 1 ชิ้น ต่อ 1 แถว (สลิป / เมลแจ้งโอน / บรรทัดสเตทเมนต์)
--    + ผลจับคู่กับรายการต้องจ่าย (target_source + target_id ตาม CashflowSource ใน lib/cashflow)
--    + cut_result = สิ่งที่ตัดยอดไปแล้ว (ใช้ยกเลิกการตัดยอดให้คืนยอดถูก)
--    ไฟล์สลิปอยู่ในไฟล์แนบกลาง erp_record_files (entity_type 'payment_matches', entity_id = id แถวนี้)
--    กติกาทั้งหมด: lib/payconfirm.ts · API /api/payconfirm/*
create table if not exists public.company_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.companies(id),
  bank_id uuid references public.banks(id),
  account_no text not null default '',
  account_name text not null default '',
  nickname text not null default '',
  note text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by text, updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists company_bank_accounts_company_idx on public.company_bank_accounts (company_id) where is_active;

create table if not exists public.payment_matches (
  id uuid primary key default gen_random_uuid(),
  evidence_kind text not null default 'slip' check (evidence_kind in ('slip', 'email', 'statement_line')),
  channel text not null default 'upload' check (channel in ('upload', 'email', 'line', 'statement')),
  slip_file_id uuid,                       -- erp_record_files.id ของสลิป (ถ้ามี)
  file_name text not null default '',
  -- ผลอ่านสลิป (AI หรือคนแก้)
  amount numeric(14,2),
  paid_at timestamptz,
  to_name text not null default '',
  to_account text not null default '',
  from_bank text not null default '',
  to_bank text not null default '',
  ref_no text not null default '',
  ocr_raw text not null default '',
  from_account_id uuid references public.company_bank_accounts(id),
  fingerprint text,                        -- กันสลิปซ้ำ (ยอด+เวลา+เลขอ้างอิง)
  -- ผลจับคู่
  status text not null default 'waiting'
    check (status in ('waiting', 'auto_done', 'confirmed', 'not_found', 'failed', 'hidden', 'handoff', 'undone')),
  confidence numeric(4,3),
  match_reason text not null default '',
  target_source text,                      -- CashflowSource เช่น purchase_order / card / loan / manual / payroll
  target_id text,                          -- id ของรายการใน cashflow (เช่น po:<uuid>)
  target_label text not null default '',
  candidates jsonb not null default '[]'::jsonb,
  cut_result jsonb,                        -- สิ่งที่ตัดไป เพื่อยกเลิก (เช่น loan payment_id · ยอดบัตรเดิม)
  error text not null default '',
  statement_line_id uuid,                  -- เผื่อ Reconcile (ข้อ 6)
  cut_at timestamptz, cut_by text,
  undone_at timestamptz, undone_by text,
  created_by text, updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_matches_status_idx on public.payment_matches (status, created_at desc);
create index if not exists payment_matches_target_idx on public.payment_matches (target_source, target_id);
create unique index if not exists payment_matches_fingerprint_key on public.payment_matches (fingerprint)
  where fingerprint is not null and status not in ('hidden', 'undone');

-- เข้าผ่าน API ของ ERP (service_role) เท่านั้น
alter table public.company_bank_accounts enable row level security;
alter table public.payment_matches enable row level security;
revoke all on public.company_bank_accounts from anon, authenticated;
revoke all on public.payment_matches from anon, authenticated;
