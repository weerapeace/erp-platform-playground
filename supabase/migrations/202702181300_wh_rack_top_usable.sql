alter table public.erp_wh_racks add column if not exists top_usable boolean not null default false;
comment on column public.erp_wh_racks.top_usable is 'ด้านบนชั้นวางใช้วางของ = นับเป็นระดับพิเศษ (levels+1) ในตัวเลือกช่อง/รอบนับ (2026-12-18)';
