-- ประกาศแอปพนักงาน รอบ 4 — ประกาศหลายแบบ + กดรับทราบ (lib/staff-app-extras.ts · docs/staff-apps.md)
-- เจ้าของเลือกจาก widget 2026-12-17 · เพิ่มอย่างเดียว (ประกาศเดิมทั้งหมด = แบบ "แถบ" เหมือนเดิม)
--   display   = bar แถบบนหน้า · ack ป๊อปอัปต้องกดรับทราบ · popup ป๊อปเตือนปิดได้ · toast การ์ดมุมจอ
--   repeat    = once ครั้งเดียว · day วันละครั้ง · open ทุกครั้งที่เปิดแอป (ack = จนกว่าจะกดรับทราบ)
--   pop_anim  = แอนิเมชันตอนเด้ง bounce / slide / zoom / shake
--   audience  = ใครเห็นประกาศนี้ (รูปแบบเดียวกับ lib/menu-audience) · ว่าง = ทุกคนที่เห็นแอป
--   image_key = รูปแนบ (R2 key) · recur = วนซ้ำ { dow: [0-6] } หรือ { dom: [1-31] } (ว่าง = ทุกวันในช่วงแสดง)
-- ตารางรับทราบ = ใครกด "รับทราบ" เมื่อไหร่ (1 คนต่อ 1 ประกาศ) · อ่าน/เขียนผ่าน /api/staff-apps/announcements เท่านั้น

alter table public.erp_app_announcements
  add column if not exists display text not null default 'bar',
  add column if not exists repeat text not null default 'once',
  add column if not exists pop_anim text not null default 'bounce',
  add column if not exists audience jsonb,
  add column if not exists image_key text,
  add column if not exists recur jsonb;

do $$ begin
  alter table public.erp_app_announcements add constraint erp_app_announcements_display_chk check (display in ('bar','ack','popup','toast'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.erp_app_announcements add constraint erp_app_announcements_repeat_chk check (repeat in ('once','day','open'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.erp_app_announcements add constraint erp_app_announcements_anim_chk check (pop_anim in ('bounce','slide','zoom','shake'));
exception when duplicate_object then null; end $$;

create table if not exists public.erp_app_announcement_acks (
  announcement_id uuid not null references public.erp_app_announcements(id) on delete cascade,
  user_id uuid not null,
  user_name text,
  acked_at timestamptz not null default now(),
  primary key (announcement_id, user_id)
);
create index if not exists idx_erp_app_announcement_acks_user on public.erp_app_announcement_acks(user_id);
alter table public.erp_app_announcement_acks enable row level security;
revoke all on public.erp_app_announcement_acks from anon, authenticated;
