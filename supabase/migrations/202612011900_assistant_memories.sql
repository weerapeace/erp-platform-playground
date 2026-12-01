-- 🧠 ความจำผู้ช่วย + ค่าตั้งผู้ช่วยรายคน (หน้า /account/assistant · เจ้าของเลือก 2026-12-01 แบบ A + ข้อ 1,2,3,6)
-- ใช้ร่วมกันทุกช่องทาง: Claude (แอป/เสียง ผ่าน /api/mcp) · ปุ่มไมค์ใน ERP · แชต LINE บริษัท
-- scope = 'mine' (ของคนเดียว · user_id) | 'team' (ทุกคนเห็น · แอดมินตั้ง · user_id null)
-- ลบ = เก็บเข้าถัง (archived_at) กู้คืนได้ · ลบถาวรได้จากถังเท่านั้น · เข้าถึงผ่านเซิร์ฟเวอร์อย่างเดียว (RLS เปิด ไม่มี policy)

create table if not exists public.erp_assistant_memories (
  id uuid primary key default gen_random_uuid(),
  scope text not null default 'mine' check (scope in ('mine', 'team')),
  user_id uuid,
  text text not null check (char_length(text) between 1 and 300),
  source text not null default 'manual' check (source in ('claude', 'mic', 'line', 'manual')),
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_by_name text,
  updated_at timestamptz not null default now(),
  archived_at timestamptz,
  archived_by uuid,
  constraint erp_assistant_memories_owner check ((scope = 'mine' and user_id is not null) or (scope = 'team' and user_id is null))
);
create index if not exists erp_assistant_memories_user_idx on public.erp_assistant_memories (user_id, archived_at);
create index if not exists erp_assistant_memories_team_idx on public.erp_assistant_memories (scope, archived_at);

create table if not exists public.erp_assistant_prefs (
  user_id uuid primary key,
  prefs jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.erp_assistant_memories enable row level security;
alter table public.erp_assistant_prefs enable row level security;
revoke all on public.erp_assistant_memories from anon, authenticated;
revoke all on public.erp_assistant_prefs from anon, authenticated;
