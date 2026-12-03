-- ผู้ซื้อเสี่ยง (แบล็กลิสต์) — หน้า /order-ops/risky-buyers (เจ้าของเลือก 2026-12-03: แบบ A + ข้อเสนอ 1-5 · ข้อ C จากการเทียบ BigSeller)
-- ตัวตนผู้ซื้อ = ช่องทาง + ร้าน (brand) + ชื่อบัญชีผู้ซื้อ (เหมือนตัวจับลูกค้าซ้ำของรายงานลูกค้า lib/marketing-customers-calc customerKey)
--   ใช้ได้จริงกับ Shopee (ชื่อบัญชีครบ) · Lazada/TikTok ชื่อถูกปิดบัง (มี *) = ไม่นับ (เจ้าของไม่เลือกข้อ 6) · ออเดอร์จากเมลไม่มีชื่อ
-- ระบบเตือนอย่างเดียว ไม่ยกเลิกออเดอร์บนร้าน · ลบ = deleted_at (ถังขยะ กู้ได้) · เปิดผ่าน API เท่านั้น (RLS ไม่มี policy + revoke)

create table if not exists public.risky_buyers (
  id uuid primary key default gen_random_uuid(),
  platform_id uuid not null references public.erp_platforms(id),
  brand_id uuid,
  buyer_name text not null,                       -- ชื่อบัญชีผู้ซื้อตามที่ร้านส่งมา (ข้อมูลส่วนบุคคล — เห็นเฉพาะ platform_orders.view)
  name_key text not null,                         -- lower(trim(buyer_name)) ใช้จับคู่
  level text not null default 'watch' check (level in ('watch', 'blacklist', 'ignored')),   -- ignored = "ไม่ใช่" (ซ่อนจากระบบเสนอ ไม่เตือน)
  reason text,
  stats jsonb,                                    -- ประวัติ ณ ตอนเพิ่ม {orders, buyer_cancels, after_ship_cancels, cases}
  source text not null default 'manual' check (source in ('manual', 'suggested')),
  sample_order_id uuid references public.platform_orders(id) on delete set null,
  created_by uuid, created_by_name text,
  created_at timestamptz not null default now(),
  updated_by_name text,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by_name text
);
create unique index if not exists risky_buyers_key_uq on public.risky_buyers (platform_id, coalesce(brand_id, '00000000-0000-0000-0000-000000000000'::uuid), name_key) where deleted_at is null;
create index if not exists idx_platform_orders_buyer_key on public.platform_orders (platform_id, lower(trim(customer_name)));

alter table public.risky_buyers enable row level security;
revoke all on table public.risky_buyers from anon, authenticated;

-- ระบบเสนอ: สถิติต่อผู้ซื้อ (ชื่อจริง ไม่ปิดบัง) ย้อนหลัง p_days วัน
--   buyer_cancels = Shopee บอกว่าผู้ซื้อกดยกเลิกเอง (raw.shopee.cancel_by = buyer) · after_ship_cancels = ยกเลิกหลังมีเลขพัสดุ (ไม่รับของ/ตีกลับ)
--   cases = งานคืน/เรื่องปัญหา (after_sales_cases kind return/problem ที่ยังไม่ลบ)
create or replace function public.risky_buyer_candidates(p_days int default 365)
returns table (platform_id uuid, brand_id uuid, buyer_name text, name_key text, orders bigint, buyer_cancels bigint, after_ship_cancels bigint, cases bigint, last_order_at timestamptz, sample_order_id uuid)
language sql stable security definer set search_path = public as $$
  select o.platform_id, o.brand_id, max(trim(o.customer_name)), lower(trim(o.customer_name)),
    count(*),
    count(*) filter (where o.status = 'cancelled' and o.raw->'shopee'->>'cancel_by' = 'buyer'),
    count(*) filter (where o.status = 'cancelled' and coalesce(o.tracking_no, '') <> ''),
    count(*) filter (where exists (select 1 from after_sales_cases c where c.platform_order_id = o.id and c.kind in ('return', 'problem') and c.deleted_at is null)),
    max(coalesce(o.ordered_at, o.created_at)),
    (array_agg(o.id order by coalesce(o.ordered_at, o.created_at) desc))[1]
  from platform_orders o
  where o.platform_id is not null and coalesce(trim(o.customer_name), '') <> '' and o.customer_name not like '%*%'
    and coalesce(o.source, '') <> 'email' and coalesce(o.ordered_at, o.created_at) > now() - make_interval(days => greatest(p_days, 1))
  group by o.platform_id, o.brand_id, lower(trim(o.customer_name));
$$;

-- ออเดอร์ (ทุกใบ) ของผู้ซื้อในรายชื่อที่ยังเตือนอยู่ (watch/blacklist) — ตัวกรอง "ผู้ซื้อเสี่ยง" ในศูนย์ออเดอร์
create or replace function public.risky_buyer_order_ids()
returns setof uuid language sql stable security definer set search_path = public as $$
  select o.id from risky_buyers r
  join platform_orders o on o.platform_id = r.platform_id and lower(trim(o.customer_name)) = r.name_key
    and (r.brand_id is null or o.brand_id = r.brand_id)
  where r.deleted_at is null and r.level in ('watch', 'blacklist');
$$;

-- ออเดอร์เหล่านี้เป็นของผู้ซื้อเสี่ยงไหม (ป้ายในศูนย์ออเดอร์ / สถานีแพ็ค / หน้ารายละเอียด)
create or replace function public.risky_buyer_for_orders(p_ids uuid[])
returns table (order_id uuid, risky_id uuid, level text, reason text, buyer_name text)
language sql stable security definer set search_path = public as $$
  select o.id, r.id, r.level, r.reason, r.buyer_name from platform_orders o
  join risky_buyers r on r.platform_id = o.platform_id and r.name_key = lower(trim(o.customer_name))
    and (r.brand_id is null or o.brand_id = r.brand_id) and r.deleted_at is null and r.level in ('watch', 'blacklist')
  where o.id = any(p_ids);
$$;

revoke all on function public.risky_buyer_candidates(int) from public, anon, authenticated;
revoke all on function public.risky_buyer_order_ids() from public, anon, authenticated;
revoke all on function public.risky_buyer_for_orders(uuid[]) from public, anon, authenticated;
grant execute on function public.risky_buyer_candidates(int) to service_role;
grant execute on function public.risky_buyer_order_ids() to service_role;
grant execute on function public.risky_buyer_for_orders(uuid[]) to service_role;
