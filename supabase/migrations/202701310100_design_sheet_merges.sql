-- รวมใบงานออกแบบซ้ำ (เจ้าของสั่ง 2026-12-11) · lib/design-sheet-merge-server.ts · docs/design-sheet-merge.md
-- (ก) ใบที่ถูกรวม: merged_into_id = ใบหลัก · merged_at = เวลารวม (ใบยังอยู่ is_active=false ไม่ลบ)
-- (ข) ประวัติการรวม: snapshot = ภาพก่อนรวมของทั้งสองใบ + รายการที่ย้าย → ใช้ย้อนการรวมได้ภายใน 30 วัน
-- เข้าถึงผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + ถอนสิทธิ์ anon/authenticated)
alter table public.design_sheets add column if not exists merged_into_id uuid; -- ไม่ใส่ FK (กันกับดัก embed ซ้ำของ PostgREST)
alter table public.design_sheets add column if not exists merged_at timestamptz;
create index if not exists design_sheets_merged_into_idx on public.design_sheets(merged_into_id) where merged_into_id is not null;

create table if not exists public.design_sheet_merges (
  id uuid primary key default gen_random_uuid(),
  winner_id uuid not null,
  loser_id uuid not null,
  winner_code text,
  loser_code text,
  snapshot jsonb not null default '{}'::jsonb,
  merged_by uuid,
  merged_by_name text,
  merged_at timestamptz not null default now(),
  undone_at timestamptz,
  undone_by_name text
);
create index if not exists design_sheet_merges_winner_idx on public.design_sheet_merges(winner_id);
create index if not exists design_sheet_merges_loser_idx on public.design_sheet_merges(loser_id);
alter table public.design_sheet_merges enable row level security;
revoke all on public.design_sheet_merges from anon, authenticated;
