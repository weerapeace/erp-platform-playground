-- 🤝 หน้าสั่งซื้อตัวแทน + 🧾 POS ขายหน้าร้าน/บูธ (2026-11-30 · เจ้าของเลือกจาก widget: ทำทั้งคู่ · ข้อ 1,2,3,4,6)
-- docs/dealer-portal-pos.md
--
-- ตัวแทน: เข้าผ่าน LINE บริษัท (line_customer_links ที่มีอยู่) + ต้องเปิดเป็นตัวแทนที่ dealer_accounts
--   ราคา = ราคากลาง (skus_v2.list_price) ลดตาม "ระดับตัวแทน" · ราคาพิเศษรายสินค้าต่อระดับ = dealer_prices
--   ตัวแทนเห็นเฉพาะรุ่นที่เปิดขาย (dealer_catalog) · สต็อกโชว์เป็นป้าย (ไม่บอกเลข)
--   กดสั่ง = dealer_orders สถานะ pending → แอดมินกดยืนยัน = สร้างใบขาย (erp_playground_so_create) + ยืนยัน (จองสต็อกกลาง)
--   ยังไม่ยืนยัน = ยังไม่ใช้เลขใบกำกับ · ตัวแทนยกเลิกเองได้ตอนรอยืนยัน
-- POS: ปิดบิล = ใบขาย + ยืนยัน + จัดส่ง (ตัดสต็อกผ่าน workflow ใบขายเดิม) · pos_sales จดวิธีรับเงิน/เงินทอน/งาน
--   ยกเลิกบิลหลังปิด = คืนสต็อกเข้าคลังเดิม (erp_stock_post_internal) + จดเหตุผล — ใบกำกับที่ออกไปแล้วต้องออกใบลดหนี้เอง
-- ทุกตารางเข้าผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + revoke) · ไม่แตะตารางเดิม

create table if not exists public.dealer_tiers (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  discount_pct  numeric(5,2) not null default 0 check (discount_pct >= 0 and discount_pct < 100),
  note          text,
  sort_order    integer not null default 0,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.dealer_accounts (
  id          uuid primary key default gen_random_uuid(),
  partner_id  uuid not null unique references public.partners_v2(id) on delete cascade,
  tier_id     uuid references public.dealer_tiers(id) on delete set null,
  is_active   boolean not null default true,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.dealer_catalog (
  id             uuid primary key default gen_random_uuid(),
  parent_sku_id  uuid not null unique references public.parent_skus_v2(id) on delete cascade,
  is_active      boolean not null default true,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.dealer_prices (
  id          uuid primary key default gen_random_uuid(),
  tier_id     uuid not null references public.dealer_tiers(id) on delete cascade,
  sku_id      uuid not null references public.skus_v2(id) on delete cascade,
  price       numeric(12,2) not null check (price >= 0),
  updated_at  timestamptz not null default now(),
  unique (tier_id, sku_id)
);

create table if not exists public.dealer_settings (
  id            integer primary key default 1 check (id = 1),
  warehouse_id  uuid references public.erp_playground_warehouses(id) on delete set null,
  company_id    uuid references public.companies(id) on delete set null,
  low_qty       integer not null default 5 check (low_qty >= 1),
  updated_at    timestamptz not null default now()
);
insert into public.dealer_settings (id, warehouse_id, company_id)
select 1, (select id from public.erp_playground_warehouses where code = 'WH-FG' limit 1), (select id from public.companies where is_default limit 1)
on conflict (id) do nothing;

create table if not exists public.dealer_orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        text not null unique,
  partner_id      uuid not null references public.partners_v2(id) on delete restrict,
  tier_id         uuid references public.dealer_tiers(id) on delete set null,
  line_user_id    text,
  status          text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  note            text,
  reject_reason   text,
  total           numeric(14,2) not null default 0,
  bill_id         uuid references public.erp_playground_sales_orders(id) on delete set null,
  bill_no         text,
  decided_at      timestamptz,
  decided_by_name text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists dealer_orders_partner_idx on public.dealer_orders (partner_id, created_at desc);
create index if not exists dealer_orders_status_idx on public.dealer_orders (status, created_at desc);

create table if not exists public.dealer_order_lines (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.dealer_orders(id) on delete cascade,
  sku_id      uuid references public.skus_v2(id) on delete set null,
  sku_code    text not null,
  name        text not null,
  qty         numeric(12,2) not null check (qty > 0),
  unit        text not null default 'ชิ้น',
  unit_price  numeric(12,2) not null check (unit_price >= 0),
  list_price  numeric(12,2),
  sort_order  integer not null default 0
);
create index if not exists dealer_order_lines_order_idx on public.dealer_order_lines (order_id, sort_order);

create table if not exists public.pos_sales (
  id              uuid primary key default gen_random_uuid(),
  bill_id         uuid references public.erp_playground_sales_orders(id) on delete set null,
  bill_no         text,
  company_id      uuid references public.companies(id) on delete set null,
  warehouse_id    uuid references public.erp_playground_warehouses(id) on delete set null,
  event_name      text,
  payment_method  text not null check (payment_method in ('cash', 'promptpay', 'transfer', 'card')),
  total           numeric(14,2) not null default 0,
  received        numeric(14,2),
  change_amount   numeric(14,2),
  item_count      numeric(12,2) not null default 0,
  cashier_id      uuid,
  cashier_name    text,
  voided_at       timestamptz,
  voided_by_name  text,
  void_reason     text,
  created_at      timestamptz not null default now()
);
create index if not exists pos_sales_created_idx on public.pos_sales (created_at desc);

alter table public.dealer_tiers enable row level security;
alter table public.dealer_accounts enable row level security;
alter table public.dealer_catalog enable row level security;
alter table public.dealer_prices enable row level security;
alter table public.dealer_settings enable row level security;
alter table public.dealer_orders enable row level security;
alter table public.dealer_order_lines enable row level security;
alter table public.pos_sales enable row level security;
revoke all on table public.dealer_tiers, public.dealer_accounts, public.dealer_catalog, public.dealer_prices,
  public.dealer_settings, public.dealer_orders, public.dealer_order_lines, public.pos_sales from anon, authenticated;

-- เลขคำสั่งซื้อตัวแทน (แยกจากเลขใบขาย/ใบกำกับ)
insert into public.erp_numbering_rules (key, label, pattern, reset_policy, current_value, active, notes)
values ('dealer_order', 'คำสั่งซื้อตัวแทน', 'DO-{YYYY}{MM}-{0000}', 'monthly', 0, true, 'ออกตอนตัวแทนกดสั่งในไลน์ · ใบขายจริงออกตอนแอดมินกดยืนยัน')
on conflict (key) do nothing;

insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('dealers.manage', 'จัดการตัวแทนจำหน่าย', 'so', 'เปิดร้านเป็นตัวแทน · ตั้งระดับ/ราคาส่ง · เลือกสินค้าที่เปิดขาย · ยืนยัน/ปฏิเสธคำสั่งซื้อตัวแทน (ยืนยันต้องมีสิทธิ์สร้าง+ยืนยันใบขายด้วย)', false, 3150),
  ('pos.sell', 'ขายหน้าร้าน (POS)', 'so', 'เปิดบิลหน้าร้าน/บูธ ยิงบาร์โค้ด รับเงิน ตัดสต็อก (ต้องมีสิทธิ์สร้าง/ยืนยัน/จัดส่งใบขายด้วย) · ยกเลิกบิลที่ปิดแล้ว', false, 3160)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'dealers.manage'), ('manager', 'dealers.manage'), ('admin', 'pos.sell'), ('manager', 'pos.sell')
on conflict do nothing;
