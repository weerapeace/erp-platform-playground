-- 🧠 ความจำกลางของ ERP รอบ 8 (สเปกภาคผนวก 3 · 2026-12-07) — ใช้ร่วมกัน Claude / ChatGPT / Codex / ไมค์ / LINE / หน้าเว็บ
--   1) หมวด (category) + ผูกแบรนด์ (brand_id) + ปิดใช้งาน (disabled_at) + ช่องทางเพิ่ม chatgpt/codex/other_ai
--   2) ลืม/ลบ = archived_at (ซ่อนทันที) → ลบจริงอัตโนมัติหลัง 24 ชม. (pg_cron ทุกชั่วโมง · ฟังก์ชัน SQL ล้วน ไม่เรียกเว็บ ไม่ต้องใช้กุญแจ)
--      ตอนลบจริงล้างข้อความออกจากประวัติ (audit_logs) ด้วย — ประวัติเหลือแค่ ใคร/ช่องทาง/เวลา
--   3) ป้ายลืม (tombstones) = sha256 ของข้อความปกติ (ไม่เก็บข้อความ) กันผู้ช่วยจำกลับเอง เว้นผู้ใช้สั่งใหม่ชัด ๆ
--   4) erp_api_tokens.memories_sent_at = ส่งความจำหลักให้การเชื่อมต่อนี้ล่าสุดเมื่อไร (ไคลเอนต์ที่ไม่เรียก whoami ได้ความจำพ่วงไปกับเครื่องมือแรก)
--   ตอนสร้าง: ตารางความจำยังว่าง (0 แถว) — เปลี่ยนโครงได้ปลอดภัย

alter table public.erp_assistant_memories
  add column if not exists category text not null default 'other',
  add column if not exists brand_id uuid,
  add column if not exists disabled_at timestamptz,
  add column if not exists disabled_by uuid;

alter table public.erp_assistant_memories drop constraint if exists erp_assistant_memories_category_check;
alter table public.erp_assistant_memories add constraint erp_assistant_memories_category_check
  check (category in ('owner', 'team', 'brand', 'posting', 'business', 'reply', 'other'));
alter table public.erp_assistant_memories drop constraint if exists erp_assistant_memories_source_check;
alter table public.erp_assistant_memories add constraint erp_assistant_memories_source_check
  check (source in ('claude', 'chatgpt', 'codex', 'mic', 'line', 'manual', 'other_ai'));

create index if not exists erp_assistant_memories_archived_idx on public.erp_assistant_memories (archived_at) where archived_at is not null;

-- ป้ายลืม: ข้อความที่ผู้ใช้สั่งลืม (เก็บแค่ hash) · ส่วนตัว = user_id · ทีม = user_id null
create table if not exists public.erp_assistant_memory_tombstones (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('mine', 'team')),
  user_id uuid,
  text_hash text not null,
  memory_id uuid,
  created_by uuid,
  created_at timestamptz not null default now()
);
create unique index if not exists erp_assistant_memory_tombstones_key
  on public.erp_assistant_memory_tombstones (scope, coalesce(user_id, '00000000-0000-0000-0000-000000000000'::uuid), text_hash);
alter table public.erp_assistant_memory_tombstones enable row level security;
revoke all on public.erp_assistant_memory_tombstones from anon, authenticated;

alter table public.erp_api_tokens add column if not exists memories_sent_at timestamptz;

-- ลบจริงความจำที่สั่งลืมครบ 24 ชม. + ล้างข้อความในประวัติ (คืนจำนวนที่ลบ)
create or replace function public.erp_assistant_memory_purge() returns integer
language plpgsql security definer set search_path = public as $$
declare
  ids uuid[];
  n integer := 0;
begin
  select array_agg(id) into ids from public.erp_assistant_memories
   where archived_at is not null and archived_at < now() - interval '24 hours';
  if ids is null then return 0; end if;
  update public.audit_logs
     set metadata = (metadata - 'text' - 'changes' - 'query' - 'would_remember' - 'replaced') || jsonb_build_object('text_removed', true)
   where entity_type = 'erp_assistant_memories' and entity_id = any(ids);
  delete from public.erp_assistant_memories where id = any(ids);
  get diagnostics n = row_count;
  insert into public.audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  select null, 'assistant.memory_purged', 'erp_assistant_memories', x,
         jsonb_build_object('actor', 'ระบบ (ลบจริงอัตโนมัติหลังสั่งลืม 24 ชม.)')
    from unnest(ids) as x;
  return n;
end $$;
revoke all on function public.erp_assistant_memory_purge() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'assistant-memory-purge-hourly') then
    perform cron.unschedule('assistant-memory-purge-hourly');
  end if;
  perform cron.schedule('assistant-memory-purge-hourly', '7 * * * *', 'select public.erp_assistant_memory_purge()');
end $$;
