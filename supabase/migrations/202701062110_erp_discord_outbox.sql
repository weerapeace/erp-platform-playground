-- คิว + ประวัติแจ้งเตือน Discord ตามเหตุการณ์ (lib/discord-events-server) · ใช้ผ่าน service role เท่านั้น
create table if not exists public.erp_discord_outbox (
  id uuid primary key default gen_random_uuid(),
  event_key text not null,
  dedupe_key text,
  vars jsonb not null default '{}'::jsonb,
  link text,
  status text not null default 'pending' check (status in ('pending','sending','sent','failed','skipped')),
  attempts int not null default 0,
  next_try_at timestamptz not null default now(),
  claimed_at timestamptz,
  channel_id text,
  channel_name text,
  message_id text,
  error text,
  grouped int,
  sent_at timestamptz,
  created_by text,
  created_at timestamptz not null default now()
);
comment on table public.erp_discord_outbox is 'คิว + ประวัติแจ้งเตือน Discord ตามเหตุการณ์ (lib/discord-events-server) · service role เท่านั้น';
create unique index if not exists erp_discord_outbox_dedupe on public.erp_discord_outbox (event_key, dedupe_key);
create index if not exists erp_discord_outbox_due on public.erp_discord_outbox (status, next_try_at);
create index if not exists erp_discord_outbox_created on public.erp_discord_outbox (created_at desc);
alter table public.erp_discord_outbox enable row level security;
revoke all on public.erp_discord_outbox from anon, authenticated;
