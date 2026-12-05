-- ขนาดรูปตอนอัปโหลด แยกตามจุด (เจ้าของสั่ง 2026-12-05) — หน้า /master/storage-rules แท็บ "ขนาดรูปตอนอัปโหลด"
-- ค่าเริ่มต้นอยู่ในโค้ด (lib/image-upload-rules.ts) · ตารางนี้เก็บเฉพาะจุดที่แอดมินแก้ · "กลับค่าเริ่มต้น" = ลบแถว
-- mode: resize = ย่อ (max_px null = ตามช่อง ใช้กับตัวจัดรูปสินค้า) · none = เก็บต้นฉบับ · ask = ถามทุกครั้ง
create table if not exists public.erp_image_upload_rules (
  spot_key   text primary key,
  mode       text not null default 'resize',
  max_px     int,
  quality    int not null default 85,
  updated_by text,
  updated_at timestamptz not null default now(),
  constraint erp_image_upload_rules_mode check (mode in ('resize', 'none', 'ask')),
  constraint erp_image_upload_rules_px check (max_px is null or (max_px between 400 and 8000)),
  constraint erp_image_upload_rules_quality check (quality between 50 and 100)
);
-- deny-all: อ่าน/เขียนผ่าน API (supabaseAdmin) เท่านั้น
alter table public.erp_image_upload_rules enable row level security;
revoke all on public.erp_image_upload_rules from anon, authenticated;
