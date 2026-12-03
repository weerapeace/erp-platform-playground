-- ลบสินค้าบนร้านจากระบบ (เจ้าของเลือก 2026-12-03: 2 ขั้น ปิดขาย → ลบถาวร · เฉพาะ admin · ข้อเสนอ 1-5)
-- 1) สิทธิ์ใหม่ products.platforms.delete (อันตราย) — admin ได้เสมอ (erp_can) · คนอื่นต้องติ๊กให้รายคน/รายตำแหน่ง
-- 2) ถังขยะ platform_listing_trash — สำเนาข้อมูลก่อนลบ (แถวในระบบ + ข้อมูลสดจากร้าน) · ใครลบ เมื่อไหร่ · กู้คืน (TikTok)
--    อ่าน/เขียนผ่าน supabaseAdmin เท่านั้น (เปิด RLS ไม่มี policy)

insert into public.erp_permissions (key, label, category, is_dangerous)
values ('products.platforms.delete', 'ปิดขาย/ลบสินค้าบนร้าน (ลบถาวร)', '📦 สินค้า (Products)', true)
on conflict (key) do nothing;

create table if not exists public.platform_listing_trash (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null,
  platform_id uuid not null,
  platform_code text not null,
  brand_id uuid,
  external_product_id text,
  title text,
  matched_parent_sku_id uuid,
  listing_snapshot jsonb not null,
  live_snapshot jsonb,
  deleted_by uuid,
  deleted_by_name text,
  deleted_at timestamptz not null default now(),
  recoverable boolean not null default false,
  restored_at timestamptz,
  restored_by uuid,
  note text
);

create index if not exists platform_listing_trash_platform_idx on public.platform_listing_trash (platform_id, brand_id, deleted_at desc);
create index if not exists platform_listing_trash_listing_idx on public.platform_listing_trash (listing_id);

alter table public.platform_listing_trash enable row level security;
revoke all on public.platform_listing_trash from anon, authenticated;

comment on table public.platform_listing_trash is 'ถังขยะสินค้าบนร้านที่ลบจากระบบ — สำเนาก่อนลบ + ใครลบ + กู้คืน (TikTok) · /api/platform-catalog/listing-remove';
