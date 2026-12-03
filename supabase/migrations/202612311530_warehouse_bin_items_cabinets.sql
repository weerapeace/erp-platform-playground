-- ผังคลัง 3D: ตู้/ชั้นเลื่อนใส่ของได้ + ผูกสต็อกแบบ A "ช่อง = ที่อยู่ของสต็อก" (เจ้าของเลือก 2026-12-03 · ข้อเสนอ 1-6)
-- 1) วัตถุในชั้น (ตู้ ล็อกเกอร์ pegboard ชั้นเลื่อน) ตั้งโซนสต็อกได้เหมือนชั้นวาง
-- 2) ของในช่องอยู่ได้ทั้งในชั้นวาง (rack_id) หรือในตู้ (item_id) อย่างใดอย่างหนึ่ง · ชั้นเลื่อน = ช่องเรียงต่อกันทุกตู้ย่อย (bin สูงสุด 400)
-- ยอดสต็อกจริงยังมาจาก ledger กลาง (erp_playground_stock_*) — ช่องแค่บอกที่อยู่ · ย้ายข้ามโซน/หยิบออกแบบของเสีย-ของหาย = โพสต์ ledger ผ่าน API

alter table public.erp_wh_floor_items add column if not exists warehouse_id uuid references public.erp_playground_warehouses(id);

alter table public.erp_wh_bin_items alter column rack_id drop not null;
alter table public.erp_wh_bin_items add column if not exists item_id uuid references public.erp_wh_floor_items(id);
alter table public.erp_wh_bin_items drop constraint if exists erp_wh_bin_items_bin_check;
alter table public.erp_wh_bin_items add constraint erp_wh_bin_items_bin_check check (bin between 1 and 400);
alter table public.erp_wh_bin_items drop constraint if exists erp_wh_bin_items_holder_check;
alter table public.erp_wh_bin_items add constraint erp_wh_bin_items_holder_check check ((rack_id is null) <> (item_id is null));
create index if not exists erp_wh_bin_items_item_idx on public.erp_wh_bin_items(item_id, level, bin);
