-- คลังแพลตฟอร์ม รอบ 2 (2026-12-17): ตัดคลัง Shopee อัตโนมัติตามออเดอร์ที่ Shopee ส่งเอง
-- auto_deduct_from = ตัดเฉพาะออเดอร์ที่สั่งตั้งแต่เวลานี้ · ว่าง = ปิด (ค่าเริ่ม) — ใส่ที่แถวคลังแพลตฟอร์ม (platform_role = 'stock')
-- รายการตัด/คืน ลง ledger กลางเดิม reference_type = 'platform_wh_sale', reference_id = platform_orders.id
alter table public.erp_playground_warehouses add column if not exists auto_deduct_from timestamptz;
comment on column public.erp_playground_warehouses.auto_deduct_from is 'คลังแพลตฟอร์ม: ตัดสต๊อกอัตโนมัติตามออเดอร์ที่แพลตฟอร์มส่งเอง ตั้งแต่เวลานี้ · null = ปิด';
-- (ดัชนี reference_type, reference_id มีอยู่แล้ว: sm_ref_idx)
