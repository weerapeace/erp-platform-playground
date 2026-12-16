-- คลัง 3D × นับสต๊อก: "รอบนับชั้น" (เจ้าของเลือก 2026-12-16 · แบบ B + ข้อเสนอ 1-5)
--   กด "เปิดรอบนับชั้นนี้" ในโหมดดูของ → แยกที่เก็บของชั้นตามโซน เป็นส่วนนับในรอบของแต่ละโซน (ระบบนับเดิม · ไม่ใช่ระบบที่สอง)
--   ตารางนี้จำแค่ "รอบของชั้น": ใครเปิด · แบ่งคนนับยังไง · ผูกกับรอบโซนไหน · นับครบเมื่อไหร่ · ปรับยอดเมื่อไหร่ · ยกเลิก (ย้อนได้)
--   rounds = [{ count_id, count_no, warehouse_id, part_ids[] }] · assignments = [{ by, by_name, holders[] }]
--   อ่าน/เขียนผ่าน /api/inventory/count/floor (service role) เท่านั้น
create table if not exists public.erp_wh_floor_counts (
  id uuid primary key default gen_random_uuid(),
  floor_id uuid not null,
  round_no text,
  status text not null default 'counting' check (status in ('counting', 'applied', 'cancelled')),
  started_at timestamptz not null default now(),
  started_by text,
  started_by_name text,
  rounds jsonb not null default '[]'::jsonb,
  assignments jsonb not null default '[]'::jsonb,
  done_at timestamptz,
  done_notified_at timestamptz,
  applied_at timestamptz,
  applied_by text,
  apply_result jsonb,
  cancelled_at timestamptz,
  cancelled_by text,
  cancel_reason text,
  updated_at timestamptz not null default now()
);
create index if not exists erp_wh_floor_counts_floor_idx on public.erp_wh_floor_counts (floor_id, started_at desc);
-- 1 ชั้นมีรอบที่กำลังนับได้ทีละรอบ
create unique index if not exists erp_wh_floor_counts_one_open on public.erp_wh_floor_counts (floor_id) where status = 'counting';
alter table public.erp_wh_floor_counts enable row level security;
revoke all on public.erp_wh_floor_counts from anon, authenticated;
