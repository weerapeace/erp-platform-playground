-- PayConfirm เฟส 2 — ดึงเมลแจ้งโอนจากธนาคาร (เจ้าของเลือกข้อ 1,2,3,5 · 2026-12-08)
-- เพิ่มช่องเก็บที่มาของเมล + สถานะ incoming (เมลเงินเข้า เก็บไว้แท็บแยก ไม่จับคู่/ไม่ตัด)
alter table public.payment_matches
  add column if not exists mail_box text,
  add column if not exists mail_message_id text,
  add column if not exists mail_subject text not null default '',
  add column if not exists mail_from text not null default '',
  add column if not exists mail_body text not null default '',
  add column if not exists direction text not null default 'out';

alter table public.payment_matches drop constraint if exists payment_matches_direction_check;
alter table public.payment_matches add constraint payment_matches_direction_check check (direction in ('out', 'in'));

alter table public.payment_matches drop constraint if exists payment_matches_status_check;
alter table public.payment_matches add constraint payment_matches_status_check
  check (status in ('waiting', 'auto_done', 'confirmed', 'not_found', 'failed', 'hidden', 'handoff', 'undone', 'incoming'));

-- เมลฉบับเดียวกัน (กล่องเดียวกัน) นำเข้าได้ครั้งเดียว — กันดึงซ้ำ
create unique index if not exists payment_matches_mail_uniq
  on public.payment_matches (mail_box, mail_message_id) where mail_message_id is not null;
