-- โหมด "จัดการสถานะปัจจุบัน" โกดัง QC (เจ้าของเลือก 2026-12-20 · แบบที่อนุมัติ + ข้อเสนอ 1-4 · เฟส 1)
-- กล่อง QC = กล่องเดิมของคลัง 3D (erp_wh_boxes ในกองกล่องในโซน QC) — ไม่มีระบบกล่องที่ 2
-- ตารางนี้เก็บแค่ "ร่างนับ + สถานะต่อชิ้น" ของแต่ละกล่อง (1 กล่อง = 1 แถว)
--   ทำไมแยกตาราง: ของในกล่องจริง (erp_wh_boxes.contents) ถูกใช้ตอนปิดรอบนับสต๊อก/ค้นของ
--   ร่างที่ยังไม่ยืนยันจึงห้ามเขียนลงกล่อง → กด "ยืนยันกล่องนี้" แล้วค่อยเขียนของลงกล่อง
-- เฟส 1: ยืนยัน = ของในกล่องเป็นของจริง + จดสถานะ · ยังไม่แตะชั้น QC เดิม (qc_warehouse_items) และสต็อก
-- lines = [{sku_id, code, name, parent_code, image_url, unit, qty, status}]
--   status: passed (ผ่าน·แพ็คแล้ว) · waiting (รอตรวจ) · defect (ของเสีย) · repair (ส่งซ่อม) · sold (ขายก่อน QC)
-- prev_contents = ของในกล่องก่อนยืนยัน (ปุ่ม "ยกเลิกยืนยัน" คืนให้)
create table if not exists public.qc_box_counts (
  id uuid primary key default gen_random_uuid(),
  box_id uuid not null references public.erp_wh_boxes(id) on delete cascade,
  label text not null default '',
  label_en text,
  lines jsonb not null default '[]'::jsonb,
  state text not null default 'draft' check (state in ('draft', 'confirmed')),
  prev_contents jsonb,
  confirmed_at timestamptz,
  confirmed_by uuid,
  confirmed_by_name text,
  updated_by_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create unique index if not exists qc_box_counts_box_uidx on public.qc_box_counts(box_id);

-- อ่าน/เขียนผ่าน API (supabaseAdmin) เท่านั้น — ไม่เปิดให้ anon/ผู้ใช้อ่านตรง
alter table public.qc_box_counts enable row level security;
revoke all on public.qc_box_counts from anon, authenticated;
