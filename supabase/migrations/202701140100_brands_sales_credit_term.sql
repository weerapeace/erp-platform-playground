-- เครดิตขายระดับ "กลุ่มแบรนด์" (สเปกการเงิน ข้อ 4 · เจ้าของอนุญาต 2026-12-08 ข้อเสนอ 1)
-- กลุ่ม = brands.default_customer_ids (ลูกค้าประจำของแบรนด์ = สาขาของลูกค้ารายเดียวกัน)
-- ตั้งที่กลุ่ม → ทุกสาขาใช้ค่านี้ · สาขาตั้งทับได้ที่ partners_v2.sales_credit_term (ว่าง = ตามกลุ่ม)
-- รูปแบบข้อความเดียวกับ lib/credit-term (immediate | days:N | months:N | monthday:X[:S] | pool:X[:S] | eom[:S])
-- ย้อนกลับ: alter table public.brands drop column if exists sales_credit_term;
alter table public.brands add column if not exists sales_credit_term text;
comment on column public.brands.sales_credit_term is 'เครดิตขายของทั้งกลุ่มแบรนด์ (ทุกสาขาใน default_customer_ids) · รูปแบบ lib/credit-term · null = ยังไม่ตั้ง';
