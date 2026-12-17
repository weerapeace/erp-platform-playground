-- คำสั่งพิเศษ: สลักชื่อได้หลายชิ้นต่อรุ่น (เจ้าของเลือก 2026-12-17 แบบ A)
-- piece_no = ชิ้นที่เท่าไหร่ของ "ออเดอร์ + SKU" เดียวกัน (1, 2, 3 …) · null = ใบเก่าก่อนมีช่องนี้ (ถือเป็นชิ้นที่ 1)
-- ตัวกันซ้ำ (app/api/order-ops) เช็ก ออเดอร์ + SKU + ชิ้นที่ แทน ออเดอร์ + SKU
alter table public.order_instructions add column if not exists piece_no smallint;
comment on column public.order_instructions.piece_no is 'ชิ้นที่ของออเดอร์+SKU เดียวกัน (1..n) · null = ชิ้นที่ 1 (ใบเก่า)';
