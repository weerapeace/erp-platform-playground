-- 🔒 พิมพ์แล้วล็อก / ปลดล็อก (ของกลาง · สเปกใบเสนอราคา→ใบสั่งขาย ข้อ 2 · เจ้าของเลือก 2026-12-09)
--   ใบที่ "พิมพ์แล้ว" (มีแถวใน print_logs) = ล็อกไม่ให้แก้ · ปลดล็อกได้ด้วยสิทธิ์ sales.unlock_printed (ไม่ hardcode ชื่อคน)
--   ทำไมไม่เพิ่มคอลัมน์ในตารางเอกสาร: printed_at/printed_by/print_count อ่านจาก print_logs ได้อยู่แล้ว
--     และตารางนี้ตัวเดียวใช้ได้ทุกเอกสาร (ใบเสนอราคา · ใบสั่งขาย · ใบส่งของแต่ละรอบ ในรอบถัดไป)
--   1 แถว = 1 ครั้งที่ปลดล็อก (unlock + เหตุผล) หรือล็อกกลับ (relock) · สถานะปัจจุบัน = เหตุการณ์ล่าสุดเทียบกับการพิมพ์ครั้งล่าสุด
--     ปลดแล้วพิมพ์ใหม่ = ล็อกเองอีกรอบ (การพิมพ์ใหม่กว่าการปลด) — กติกาอยู่ lib/doc-print-lock.ts
--   เข้าถึงผ่าน API (/api/doc-locks) ด้วย service role เท่านั้น
create table if not exists public.doc_print_unlocks (
  id uuid primary key default gen_random_uuid(),
  doc_type text not null,
  doc_id text not null,
  doc_no text,
  action text not null default 'unlock' check (action in ('unlock', 'relock')),
  reason text,
  actor_id uuid,
  actor_name text,
  created_at timestamptz not null default now()
);
create index if not exists doc_print_unlocks_doc_idx on public.doc_print_unlocks (doc_type, doc_id, created_at desc);

alter table public.doc_print_unlocks enable row level security;
revoke all on public.doc_print_unlocks from anon, authenticated;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
 ('sales.unlock_printed', 'ปลดล็อกใบที่พิมพ์แล้ว', 'qt', 'ปลดล็อกใบเสนอราคา/ใบสั่งขายที่พิมพ์แล้วให้แก้ได้ (บันทึกชื่อ เวลา เหตุผล) — คุณแพตตี้ + หัวหน้าฝ่ายขาย (เพิ่มรายคนที่หน้าสิทธิ์)', true, 36)
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
 ('admin', 'sales.unlock_printed')
on conflict do nothing;
