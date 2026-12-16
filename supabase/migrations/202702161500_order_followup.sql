-- 📦 ส่งของตามไป (เจ้าของเลือกข้อเสนอ 1-5 · 2026-12-16 · lib/order-followup · docs/order-followup.md)
--   ออเดอร์ส่งไปแล้ว ลูกค้าทักว่าไม่ได้ของแถม/ของไม่ครบ → เปิดงานส่งตาม ผูกออเดอร์เดิม (ไม่สร้างออเดอร์ใหม่ในร้าน)
--   ใช้ตารางงานหลังขายเดิม after_sales_cases (เพิ่มชนิด "followup") แทนการสร้างตารางใหม่ — ถังขยะ/ประวัติ/เลขงาน ใช้ของเดิมได้หมด
--   เพิ่มอย่างเดียว ไม่ลบ/ไม่แก้ข้อมูลเดิม

-- 1) ชนิดงานใหม่ "followup" (ของเดิม repair / return / problem / defect คงไว้)
alter table public.after_sales_cases drop constraint if exists after_sales_cases_kind_check;
alter table public.after_sales_cases add constraint after_sales_cases_kind_check
  check (kind = any (array['repair'::text, 'return'::text, 'problem'::text, 'defect'::text, 'followup'::text]));

-- 2) รายการที่ต้องส่งตาม [{ sku_id, code, name, qty, source: gift|item|manual, rule_id?, ... }]
alter table public.after_sales_cases add column if not exists followup_items jsonb;
create index if not exists after_sales_cases_followup_idx on public.after_sales_cases (status, created_at desc)
  where kind = 'followup' and deleted_at is null;

-- 3) บันทึกแพ็คที่เป็น "งานส่งตาม" (order_id = ออเดอร์เดิม) — กันไม่ให้ไปแตะ packed_at ของออเดอร์เดิม
alter table public.packing_sessions add column if not exists followup_case_id uuid references public.after_sales_cases(id) on delete set null;
create index if not exists packing_sessions_followup_case_idx on public.packing_sessions (followup_case_id) where followup_case_id is not null;

-- 4) เลขงาน FU-YYYYMM-0000 (ตัวออกเลขกลาง erp_next_number)
insert into public.erp_numbering_rules (key, label, pattern, reset_policy, current_value, notes, active)
values ('order_followup', 'งานส่งของตามไป', 'FU-{YYYYMM}-{0000}', 'monthly', 0, 'ส่งของตามไป — lib/order-followup', true)
on conflict (key) do nothing;
