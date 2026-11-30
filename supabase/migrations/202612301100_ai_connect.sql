-- ประตู ERP ให้ Claude / Codex (MCP) — เจ้าของเลือก 2026-11-30 แบบ ข + ตั้งค่าตามตำแหน่ง/ยกเว้นรายคน + พนักงานต่างชาติ (ไทย+อังกฤษ+แปลกลับ)
-- docs/ai-connect.md
--
-- 1) erp_api_tokens = "รหัสส่วนตัว" ที่ผู้ใช้สร้างเองในหน้า /account/ai-connect แล้ววางใน Claude Code / Codex
--    เก็บแค่ค่า hash (sha256) — ตัวรหัสจริงโชว์ครั้งเดียวตอนสร้าง · เพิกถอน = revoked_at (ไม่ลบแถว เก็บไว้ดูประวัติ)
--    รหัสทำได้เท่าสิทธิ์ของเจ้าของรหัสเสมอ (เช็กสิทธิ์สดทุกครั้งที่เรียก) · scope read = อ่านอย่างเดียวแม้เจ้าของมีสิทธิ์แก้
-- 2) ai_drafts = ร่างข้อความที่ AI เขียนให้ (ของกลาง ใช้ได้หลายตาราง) — บัญชีที่ตั้งเป็น "ร่าง" บันทึกได้แค่ที่นี่
--    หัวหน้าเปิด ERP ตรวจ → ใช้ร่าง (บันทึกลงสินค้าตามทางเดิม) / แก้ก่อนใช้ / ส่งกลับให้แก้ / ทิ้ง (กู้คืนได้)
--    base = ค่าตอนร่าง (ไว้เตือนถ้ามีคนแก้สินค้าไปก่อน) · meanings = คำแปลกลับภาษาอังกฤษของช่องไทย (ให้พนักงานต่างชาติเช็ก)
-- ทั้งสองตารางเข้าถึงผ่านเซิร์ฟเวอร์เท่านั้น (RLS เปิด ไม่มี policy + revoke)

create table if not exists public.erp_api_tokens (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.user_profiles(id) on delete cascade,
  name          text not null,
  client        text not null default 'other' check (client in ('claude_code', 'codex', 'claude_app', 'other')),
  scope         text not null default 'write' check (scope in ('read', 'write')),
  token_hash    text not null unique,
  token_hint    text not null,                 -- erp_pat_AbC…xYz9 (ไว้ให้คนจำได้ว่าตัวไหน)
  expires_at    timestamptz,
  last_used_at  timestamptz,
  use_count     integer not null default 0,
  created_at    timestamptz not null default now(),
  revoked_at    timestamptz,
  revoked_by    uuid references public.user_profiles(id) on delete set null
);
create index if not exists erp_api_tokens_user_idx on public.erp_api_tokens (user_id, created_at desc);

alter table public.erp_api_tokens enable row level security;
revoke all on table public.erp_api_tokens from anon, authenticated;

create table if not exists public.ai_drafts (
  id              uuid primary key default gen_random_uuid(),
  entity_type     text not null,               -- parent_skus_v2 (รอบนี้) · ตารางอื่นในอนาคต
  entity_id       uuid not null,
  fields          jsonb not null default '{}'::jsonb,   -- {คอลัมน์: ค่าใหม่}
  base            jsonb not null default '{}'::jsonb,   -- {คอลัมน์: ค่าตอนร่าง}
  meanings        jsonb not null default '{}'::jsonb,   -- {คอลัมน์ไทย: คำแปลกลับอังกฤษ}
  note            text,                        -- คำสั่ง/หมายเหตุจากคนสั่งงาน
  lang            text not null default 'th' check (lang in ('th', 'en')),
  source          text not null default 'mcp', -- claude_code / codex / claude_app / other
  token_id        uuid references public.erp_api_tokens(id) on delete set null,
  created_by      uuid references public.user_profiles(id) on delete set null,
  created_by_name text,
  status          text not null default 'pending' check (status in ('pending', 'applied', 'returned', 'discarded', 'superseded')),
  review_note     text,                        -- หัวหน้าบอกว่าให้แก้อะไร (ส่งกลับ)
  applied_fields  text[],
  reviewed_by     uuid references public.user_profiles(id) on delete set null,
  reviewed_by_name text,
  reviewed_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index if not exists ai_drafts_entity_idx on public.ai_drafts (entity_type, entity_id, status);
create index if not exists ai_drafts_status_idx on public.ai_drafts (status, created_at desc);
create index if not exists ai_drafts_creator_idx on public.ai_drafts (created_by, created_at desc);

alter table public.ai_drafts enable row level security;
revoke all on table public.ai_drafts from anon, authenticated;

-- สิทธิ์ตั้งค่า "ใครบันทึกจาก Claude/Codex ได้แค่ไหน" + เห็น/เพิกถอนรหัสของทุกคน (เริ่ม = แอดมิน)
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('ai_connect.manage', 'ตั้งค่าเชื่อมต่อ Claude/Codex', 'ระบบ', 'ตั้งว่าแต่ละตำแหน่ง/คนใช้ Claude/Codex ได้แค่ไหน (บันทึกตรง/ร่าง/อ่าน/ปิด) + ดูและเพิกถอนรหัสของทุกคน', true, 9150)
on conflict (key) do nothing;
insert into public.erp_role_permissions (role_key, permission_key) values ('admin', 'ai_connect.manage')
on conflict do nothing;

-- กระดิ่ง: พนักงานส่งร่างจาก Claude/Codex → แจ้งหัวหน้า/แอดมิน (แก้คนรับได้ที่หน้ากฎแจ้งเตือน)
insert into public.erp_notification_rules (event_type, name, description, recipients, title_template, body_template, link_pattern, priority, exclude_actor, active, sort_order)
select 'ai_draft.submitted', 'ร่างจาก Claude/Codex รอตรวจ', 'พนักงานให้ AI เขียนรายละเอียดสินค้าแล้วบันทึกเป็นร่าง — รอคนตรวจกดใช้',
  '[{"type":"role","value":"admin"},{"type":"role","value":"manager"}]'::jsonb,
  'ร่างรายละเอียดรอตรวจ · {{label}}', '{{actor}} ส่งผ่าน {{via}} · {{fields}}', '/master/parent-skus?open={{entity_id}}&aidraft=1', 'normal', true, true, 900
where not exists (select 1 from public.erp_notification_rules where event_type = 'ai_draft.submitted');
