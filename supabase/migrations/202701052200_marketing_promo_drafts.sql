-- ร่างโปรที่สร้างจากหน้า /master/promotions (ปุ่ม "+ สร้างโปร" · สเปก 4.1 · เจ้าของเลือกแบบ A 2026-12-05)
-- 1 แถว = 1 โปร (ส่งได้หลายร้าน) · targets = ผลต่อร้าน [{platform, brand_id, mode, status, promo_id, error, sent_at, closed_at}]
-- ลบ = ตั้ง deleted_at (เก็บไว้ก่อน) · อ่าน/เขียนผ่าน API ฝั่ง server เท่านั้น (แอดมิน) — ไม่มี policy
create table if not exists public.marketing_promo_drafts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('voucher', 'discount', 'flash_sale', 'bundle', 'add_on', 'shipping')),
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'partial', 'failed', 'closed')),
  start_at timestamptz,
  end_at timestamptz,
  config jsonb not null default '{}'::jsonb,
  sku_ids uuid[] not null default '{}',
  targets jsonb not null default '[]'::jsonb,
  acks jsonb not null default '[]'::jsonb,
  created_by uuid,
  created_by_name text,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists marketing_promo_drafts_live_idx on public.marketing_promo_drafts (created_at desc) where deleted_at is null;
alter table public.marketing_promo_drafts enable row level security;
revoke all on public.marketing_promo_drafts from anon, authenticated;
