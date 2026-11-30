-- ⚠️ เรื่องปัญหา (ออเดอร์ส่งผิด / สินค้ามีปัญหา) — แท็บ "ปัญหา" ในหน้า /order-ops/returns (เจ้าของเลือก 2026-11-30: แบบในตัวอย่าง + ข้อเสนอ 1,2,3,4,7)
-- ใช้ตารางเดิม after_sales_cases (kind ใหม่ "problem") — ไม่สร้างตารางใหม่ · ซ่อมยังเป็น kind "repair" เหมือนเดิม (ผูกผ่าน repair_case_id)
-- เพิ่มอย่างเดียว ไม่เปลี่ยนข้อมูลเดิม

alter table public.after_sales_cases drop constraint if exists after_sales_cases_kind_check;
alter table public.after_sales_cases add constraint after_sales_cases_kind_check check (kind = any (array['repair'::text, 'return'::text, 'problem'::text]));

alter table public.after_sales_cases
  add column if not exists problem_type text,                -- wrong_item / missing / extra / defect / other (lib/order-problems)
  add column if not exists problem_items jsonb,              -- [{sku ที่ส่งไป, qty, ควรเป็น sku}] รายชิ้น
  add column if not exists customer_phone text,
  add column if not exists return_tracking_no text,          -- เลขพัสดุที่ลูกค้าส่งกลับ
  add column if not exists reship_tracking_no text,          -- เลขพัสดุของใหม่ที่เราส่ง
  add column if not exists reshipped_at timestamptz,
  add column if not exists chat_conversation_id uuid references public.chat_conversations(id) on delete set null,
  add column if not exists return_case_id uuid references public.after_sales_cases(id) on delete set null,   -- ใบรับคืนตอนยิงกล่องที่ลูกค้าส่งกลับ
  add column if not exists source text;                      -- paste / chat / manual

create index if not exists after_sales_cases_problem_return_tracking_idx on public.after_sales_cases (return_tracking_no) where kind = 'problem' and deleted_at is null;
create index if not exists after_sales_cases_problem_order_idx on public.after_sales_cases (platform_order_id) where kind = 'problem' and deleted_at is null;
