-- 🚫 คลังคำต้องห้าม (เช็กข้ามร้าน · เจ้าของเลือก 2026-12-01 ข้อ 6-10)
--   คำที่ร้านแบน (ban = ก่อนส่งต้องยืนยัน) / เราไม่อยากใช้ (avoid = เตือน) · platforms ว่าง = ทุกร้าน · suggestion = คำแนะนำแทน
--   ลบแบบเก็บไว้ก่อน (deleted_at) — กู้คืนได้ · อ่าน/เขียนผ่าน API เท่านั้น (/api/platform-catalog/banned-words)
-- เกณฑ์ราคาผิดปกติไม่ต้องมีตาราง: เก็บใน ui_config `platform_price_alert_rules`
create table if not exists public.platform_banned_words (
  id uuid primary key default gen_random_uuid(),
  word text not null,
  kind text not null default 'ban' check (kind in ('ban', 'avoid')),
  platforms text[] not null default '{}',
  suggestion text,
  note text,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now()
);
create unique index if not exists platform_banned_words_word_uq on public.platform_banned_words (lower(word)) where deleted_at is null;
alter table public.platform_banned_words enable row level security;
revoke all on public.platform_banned_words from anon, authenticated;
