-- 🧵 หน้าคิดผ้า: ผูกการคำนวณที่บันทึกไว้กับ SKU สินค้า (เจ้าของเลือก 2026-12-04)
-- ใช้ตอนหน้าแก้สูตร BOM กด "ดึงผ้าจากหน้าคิดผ้า" → โชว์ชุดของสินค้านี้ก่อน
-- เพิ่มคอลัมน์เดียว ไม่แตะข้อมูลเดิม · เติมค่าเริ่มจาก payload.single.origin.product_sku (ถ้ามี)
alter table public.fabric_buy_calcs add column if not exists product_sku text;
comment on column public.fabric_buy_calcs.product_sku is 'SKU สินค้าที่การคำนวณนี้ใช้ (ไว้ค้น/ดึงเข้า BOM)';
update public.fabric_buy_calcs
   set product_sku = nullif(trim(payload #>> '{single,origin,product_sku}'), '')
 where product_sku is null and nullif(trim(payload #>> '{single,origin,product_sku}'), '') is not null;
create index if not exists fabric_buy_calcs_product_sku_idx on public.fabric_buy_calcs (product_sku) where is_active;
