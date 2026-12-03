-- ชุดสินค้า (ชุดเสมือน / Gift set) — ต่อยอดตาราง sku_bundles เดิม (เดิมใช้จับกลุ่มสั่ง Taobao · ตอนทำมี 0 แถว)
-- kind = 'group' (กลุ่มสั่งของ Taobao แบบเดิม) | 'set' (ชุดขาย นับสต๊อกจากชิ้นในชุด)
-- set_sku_id = SKU ของชุด (เช่น LM-GS140-L) — ร้าน/ออเดอร์/รายงานอ้าง SKU นี้ · ชุดไม่มีแถวใน ledger
-- ยอดชุด = min(floor(ยอดชิ้น / จำนวนต่อชุด)) คำนวณที่ lib/sku-set · ขายชุด = ตัดชิ้น (explode)
alter table public.sku_bundles add column if not exists kind text not null default 'group';
alter table public.sku_bundles drop constraint if exists sku_bundles_kind_chk;
alter table public.sku_bundles add constraint sku_bundles_kind_chk check (kind in ('group','set'));
alter table public.sku_bundles add column if not exists set_sku_id uuid references public.skus_v2(id) on delete set null;
-- 1 SKU = ชุดที่ใช้งานอยู่ได้แค่ชุดเดียว (ในถังขยะไม่นับ)
create unique index if not exists sku_bundles_set_sku_uniq on public.sku_bundles (set_sku_id) where kind = 'set' and is_active is not false and set_sku_id is not null;
create index if not exists sku_bundles_kind_idx on public.sku_bundles (kind);
create index if not exists sku_bundle_items_sku_idx on public.sku_bundle_items (sku_id);
