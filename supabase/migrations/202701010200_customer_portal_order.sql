-- 🛒 พอร์ทัลลูกค้า — ส่วน "สั่งของ" (2026-12-03 · เจ้าของเลือกจาก widget 3 รอบ)
-- docs/customer-portal-order.md · โค้ด lib/customer-portal/order-*.ts · หน้าพนักงาน /sales/portal-orders
--
-- ลูกค้า (LINE) เลือกเดือนที่อยากได้ของ → เลือกสินค้าแบรนด์ของร้าน → ส่ง = portal_orders "pending" (CO-YYYYMM-0000)
--   ระหว่างรอ ลูกค้าแก้รายการ/เดือน/โน้ต · ยกเลิก (cancelled = ลบแบบเก็บไว้) · ย้อนกลับได้
-- พนักงานยืนยัน = สร้างใบสั่งขาย (so_orders) จริง (+ เปิดใบสั่งผลิตถ้าติ๊ก) · ไม่รับ = ต้องมีเหตุผล · ย้อนเป็นรอยืนยันได้
-- ไม่ใช้ dealer_orders เพราะยืนยันแล้วต้องได้ "ใบสั่งขาย→สั่งผลิต" (ตัวแทน = ใบขาย+จองสต็อก) และไม่ต้องเปิดร้านเป็นตัวแทน
-- รหัสสินค้าของลูกค้า = ตารางเดิม customer_products (customer_partner = รหัสร้าน partners_v2.id · internal_sku = SKU)
-- ทุกตารางเข้าผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + revoke)

create table if not exists public.portal_orders (
  id              uuid primary key default gen_random_uuid(),
  order_no        text not null unique,
  partner_id      uuid not null references public.partners_v2(id) on delete restrict,
  link_id         uuid,
  line_user_id    text,
  contact_name    text,
  want_month      date not null,
  want_date       date,
  note            text,
  status          text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected', 'cancelled')),
  total           numeric(14,2) not null default 0,
  reject_reason   text,
  so_order_id     uuid references public.so_orders(id) on delete set null,
  so_order_no     text,
  decided_at      timestamptz,
  decided_by_name text,
  cancelled_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists portal_orders_partner_idx on public.portal_orders (partner_id, created_at desc);
create index if not exists portal_orders_status_idx on public.portal_orders (status, want_month);

create table if not exists public.portal_order_lines (
  id          uuid primary key default gen_random_uuid(),
  order_id    uuid not null references public.portal_orders(id) on delete cascade,
  sku_id      uuid references public.skus_v2(id) on delete set null,
  sku_code    text not null,
  name        text not null,
  qty         numeric(12,2) not null check (qty > 0),
  unit        text not null default 'ชิ้น',
  unit_price  numeric(12,2),
  sort_order  integer not null default 0
);
create index if not exists portal_order_lines_order_idx on public.portal_order_lines (order_id, sort_order);

alter table public.portal_orders enable row level security;
alter table public.portal_order_lines enable row level security;
revoke all on public.portal_orders from anon, authenticated;
revoke all on public.portal_order_lines from anon, authenticated;

-- รหัสของลูกค้า: 1 ร้าน + 1 SKU = 1 รหัสที่ใช้งานอยู่ (ลบ = is_active false เก็บไว้)
create unique index if not exists customer_products_partner_sku_live
  on public.customer_products (customer_partner, internal_sku) where is_active;

insert into public.erp_numbering_rules (key, label, notes, active, pattern, reset_policy, current_value, recycle_cancelled)
values ('portal_order', 'คำสั่งซื้อจากลูกค้า (พอร์ทัลไลน์)', 'ออกตอนลูกค้ากดส่งในพอร์ทัล · ใบสั่งขายจริงออกตอนพนักงานกดยืนยัน', true, 'CO-{YYYY}{MM}-{0000}', 'monthly', 0, false)
on conflict (key) do nothing;
