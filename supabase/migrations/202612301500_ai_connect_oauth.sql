-- 🔌 ประตู ERP ให้ Claude — รอบ 2: ล็อกอินด้วยบัญชี ERP (OAuth 2.1) สำหรับแอป Claude (เว็บ/มือถือ/Desktop) + Claude Code/Codex
-- เจ้าของเลือก 2026-11-30: ทาง ก (ประตูล็อกอินเล็ก ๆ ใน ERP เอง) + ข้อเสนอ 1,2,3,5,6 · เอกสาร docs/ai-connect.md
--
-- การเชื่อมต่อ 1 ครั้ง = แถวหนึ่งใน erp_api_tokens (ตารางรหัสเดิมของรอบ 1) → ระดับ/ภาษา/audit/จำกัดความถี่/ร่าง/เพิกถอน ใช้ของเดิมทั้งหมด
--   token_hash         = กุญแจใช้งาน (erp_oat_…) ตัวปัจจุบัน อายุ 1 ชม. (expires_at) · เปลี่ยนทุกครั้งที่ต่ออายุ
--   refresh_hash       = กุญแจต่ออายุ (erp_ort_…) ตัวปัจจุบัน · หมุนทุกครั้ง (ตัวเก่าใช้ไม่ได้ทันที)
--   refresh_expires_at = ไม่ได้ใช้ 90 วัน หลุดเอง (เลื่อนออกไปทุกครั้งที่ต่ออายุ)
-- 1) erp_oauth_clients = แอปที่ลงทะเบียนตัวเองอัตโนมัติ (Dynamic Client Registration) — รับเฉพาะลิงก์ส่งกลับของ Claude / เครื่องตัวเอง (localhost)
-- 2) erp_oauth_codes   = รหัสอนุญาตชั่วคราว (ใช้ได้ครั้งเดียว อายุ 10 นาที · ต้องมี PKCE S256) — เก็บแค่ hash
-- ทุกตารางเข้าถึงผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + revoke)

create table if not exists public.erp_oauth_clients (
  id            uuid primary key default gen_random_uuid(),
  client_id     text not null unique,
  client_name   text not null,
  redirect_uris text[] not null,
  kind          text not null default 'other' check (kind in ('claude_code', 'codex', 'claude_app', 'other')),
  created_at    timestamptz not null default now(),
  last_used_at  timestamptz
);
alter table public.erp_oauth_clients enable row level security;
revoke all on table public.erp_oauth_clients from anon, authenticated;

create table if not exists public.erp_oauth_codes (
  code_hash      text primary key,
  client_id      text not null references public.erp_oauth_clients(client_id) on delete cascade,
  user_id        uuid not null references public.user_profiles(id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  scope          text not null default 'write' check (scope in ('read', 'write')),
  resource       text,
  expires_at     timestamptz not null,
  used_at        timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists erp_oauth_codes_expires_idx on public.erp_oauth_codes (expires_at);
alter table public.erp_oauth_codes enable row level security;
revoke all on table public.erp_oauth_codes from anon, authenticated;

alter table public.erp_api_tokens
  add column if not exists oauth_client_id    text references public.erp_oauth_clients(client_id) on delete set null,
  add column if not exists refresh_hash       text,
  add column if not exists refresh_expires_at timestamptz;
create unique index if not exists erp_api_tokens_refresh_hash_key on public.erp_api_tokens (refresh_hash) where refresh_hash is not null;
create index if not exists erp_api_tokens_oauth_idx on public.erp_api_tokens (user_id) where oauth_client_id is not null;

comment on column public.erp_api_tokens.oauth_client_id is 'มีค่า = การเชื่อมต่อแบบล็อกอิน (OAuth) จากแอป Claude/Claude Code/Codex · ว่าง = รหัสส่วนตัว erp_pat_';
