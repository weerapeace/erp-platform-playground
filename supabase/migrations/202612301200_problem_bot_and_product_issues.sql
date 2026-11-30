-- บอทกลุ่มแจ้งปัญหาออเดอร์ รอบ 3 (เจ้าของเลือก 2026-11-30: ข้อความแบบ B + ข้อเสนอ 1,2,3,6,7,8,9,11,12)
-- 1) ร่างในกล่อง "จากไลน์" จำสินค้าที่ทีมแตะเลือก/พิมพ์ "สินค้า: รหัส" (ข้อเสนอ 8 — ถามเฉพาะสินค้าชำรุด)
alter table public.order_problem_line_inbox add column if not exists sku_id uuid;
alter table public.order_problem_line_inbox add column if not exists sku_code text;
alter table public.order_problem_line_inbox add column if not exists sku_name text;
alter table public.order_problem_line_inbox add column if not exists sku_asked_at timestamptz;   -- บอทถามรหัสสินค้าไปแล้ว (คนพิมพ์ "สินค้า: …" ตามมาภายใน 15 นาที = ผูกเรื่องนี้)

-- 2) เรื่องปัญหาจากลูกค้า → "ปัญหาของสินค้า" ตัวเดิม (Parent SKU · โชว์ข้าง BOM / ใบสั่งผลิต / QC / ใบสั่งงานพิมพ์) — ข้อเสนอ 9 + 12
--    case_ids = เรื่องปัญหา (after_sales_cases kind problem) ที่ชี้มาปัญหานี้ → ป้าย "จากลูกค้า ×จำนวนครั้ง" + ลิงก์กลับ · ไม่จดซ้ำ
--    source 'customer' = จดจากเรื่องลูกค้า (ถอนเรื่องหมด = ปิดแถวเอง) · แถว QC/จดเอง ที่ข้อความตรงกันก็ผูก case_ids ได้ (ไม่ปิดแถว)
alter table public.parent_sku_issues add column if not exists case_ids jsonb not null default '[]'::jsonb;
create index if not exists idx_parent_sku_issues_case_ids on public.parent_sku_issues using gin (case_ids);
