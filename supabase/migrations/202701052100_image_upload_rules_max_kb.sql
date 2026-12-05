-- ขนาดไฟล์ไม่เกิน (เจ้าของสั่ง 2026-12-05) — เกินแล้วลดคุณภาพจนถึง min_quality แล้วค่อยลดขนาด px
alter table public.erp_image_upload_rules
  add column if not exists max_kb int null check (max_kb is null or (max_kb between 50 and 20000)),
  add column if not exists min_quality int not null default 60 check (min_quality between 30 and 100);
comment on column public.erp_image_upload_rules.max_kb is 'ไฟล์ไม่เกินกี่ KB (null = ไม่จำกัด) — เกินแล้วลดคุณภาพจนถึง min_quality แล้วค่อยลดขนาด px';
