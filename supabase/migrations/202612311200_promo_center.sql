-- ศูนย์โปรโมชันทุกร้าน (/master/promotions · เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1,2,3,5,6) — รอบ 1 อ่านอย่างเดียว
-- 1) marketing_promotions เดิม (Shopee 3 ชนิด) → รับชนิดเพิ่ม + ร้าน Lazada/TikTok
--    kind: voucher คูปอง · discount ลดราคาสินค้า · flash_sale แฟลชเซลร้าน · bundle ซื้อหลายชิ้นลด (Shopee Bundle · Lazada Flexi Combo · TikTok ซื้อมากลดมาก/ซื้อ X แถม Y)
--          add_on ซื้อเพิ่ม/ของแถม (Shopee Add-on · TikTok ซื้อแล้วแถม) · shipping ลดค่าส่ง (TikTok)
--    sub_type = ชนิดตามร้าน (เช่น FIXED_PRICE · COLLECTIBLE_VOUCHER) · detail = เงื่อนไขภาษาคน · notified = แจ้งเตือนไปแล้ว (กันเตือนซ้ำ)
-- 2) marketing_promotion_items = สินค้าในโปร + ราคาโปร (เฉพาะโปรที่กำลังใช้/กำลังจะเริ่ม) — ใช้เช็กโปรทับกัน + ราคาหลังลดต่ำกว่าทุน
-- อ่านจากร้านอย่างเดียว ไม่สร้าง/แก้โปร · ไม่มี policy (อ่านผ่าน API ฝั่ง server เท่านั้น)

alter table public.marketing_promotions drop constraint if exists marketing_promotions_kind_check;
alter table public.marketing_promotions add constraint marketing_promotions_kind_check
  check (kind in ('voucher', 'discount', 'flash_sale', 'bundle', 'add_on', 'shipping'));
alter table public.marketing_promotions add column if not exists sub_type text;
alter table public.marketing_promotions add column if not exists detail text;
alter table public.marketing_promotions add column if not exists notified jsonb;
alter table public.marketing_promotions add column if not exists items_synced_at timestamptz;
create index if not exists marketing_promotions_platform_idx on public.marketing_promotions (platform, end_at);

create table if not exists public.marketing_promotion_items (
  id uuid primary key default gen_random_uuid(),
  platform text not null,
  kind text not null,
  promo_id text not null,
  item_id text not null,
  model_id text not null default '',
  item_name text,
  model_name text,
  original_price numeric,
  promo_price numeric,
  discount_pct numeric,
  promo_stock bigint,
  status text,
  updated_at timestamptz not null default now(),
  unique (platform, kind, promo_id, item_id, model_id)
);
create index if not exists marketing_promotion_items_item_idx on public.marketing_promotion_items (platform, item_id);
alter table public.marketing_promotion_items enable row level security;
revoke all on public.marketing_promotion_items from anon, authenticated;
