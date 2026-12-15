-- แต่งหน้าร้าน (storefront designer · 2026-12-15 · เจ้าของอนุมัติแผน) — คู่มือ docs/storefront-designer.md
-- 1 แถว = หน้าร้าน 1 เวอร์ชัน (ตามวันที่) แต่งชุดเดียวด้วยบล็อกกลาง ใช้กับ Shopee / Lazada / TikTok (ร้านไม่มีบล็อกนั้น = ข้าม)
--   blocks = [{ id, kind, title, title_en, text, text_en, images: { all?, shopee?, lazada?, tiktok? }, products: [...], settings }]
--   ชนิดบล็อก + ชื่อของแต่ละร้าน + โควต้า = lib/storefront-blocks.ts (ไม่เก็บในฐานข้อมูล)
--   status: draft = ร่าง · live = ใช้อยู่ตอนนี้ (ทีละอันต่อแบรนด์ — เจ้าของเลือก) · old = เวอร์ชันเก่า
--   ลบ = deleted_at (ถังขยะ กู้คืนได้)
-- ประวัติ: erp_storefront_design_history เก็บสำเนา blocks ทุกครั้งที่บันทึก (API เก็บ 30 ครั้งล่าสุดต่อใบ) ไว้กดกู้
-- เข้าถึงผ่าน API ฝั่งเซิร์ฟเวอร์เท่านั้น (เปิด RLS ไม่ตั้ง policy + ถอนสิทธิ์ anon/authenticated)

create table public.erp_storefront_designs (
  id uuid primary key default gen_random_uuid(),
  name text not null default '',
  name_en text,
  design_date date not null default (now() at time zone 'Asia/Bangkok')::date,
  status text not null default 'draft' check (status in ('draft', 'live', 'old')),
  brand_id uuid references public.brands(id) on delete set null,
  campaign_id uuid references public.erp_creative_campaigns(id) on delete set null,
  blocks jsonb not null default '[]'::jsonb,
  platforms_done jsonb not null default '{}'::jsonb,   -- { shopee: true, lazada: false, tiktok: false } = แต่งร้านจริงเสร็จแล้ว
  cover_r2_key text,
  note text,
  copied_from uuid,
  created_by uuid,
  created_by_name text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index erp_storefront_designs_list_idx on public.erp_storefront_designs (design_date desc, created_at desc) where deleted_at is null;
create index erp_storefront_designs_campaign_idx on public.erp_storefront_designs (campaign_id) where campaign_id is not null;
-- ใช้อยู่ตอนนี้ได้ทีละอันต่อแบรนด์ (ไม่มีแบรนด์ = นับเป็นกลุ่มเดียวกัน)
create unique index erp_storefront_designs_one_live_per_brand
  on public.erp_storefront_designs (coalesce(brand_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status = 'live' and deleted_at is null;

create table public.erp_storefront_design_history (
  id uuid primary key default gen_random_uuid(),
  design_id uuid not null references public.erp_storefront_designs(id) on delete cascade,
  blocks jsonb not null,
  name text,
  saved_by uuid,
  saved_by_name text,
  saved_at timestamptz not null default now()
);
create index erp_storefront_design_history_idx on public.erp_storefront_design_history (design_id, saved_at desc);

alter table public.erp_storefront_designs enable row level security;
alter table public.erp_storefront_design_history enable row level security;
revoke all on public.erp_storefront_designs from anon, authenticated;
revoke all on public.erp_storefront_design_history from anon, authenticated;
