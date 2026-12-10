-- สีแสงโคมไฟ (3D คลัง รอบ ③ · 2026-12-10): เคลวิน 2700 วอร์ม – 6500 ขาว · null = 4000
alter table public.erp_wh_floor_items add column if not exists kelvin integer null;
alter table public.erp_wh_floor_items drop constraint if exists erp_wh_floor_items_kelvin_check;
alter table public.erp_wh_floor_items add constraint erp_wh_floor_items_kelvin_check check (kelvin is null or (kelvin between 2000 and 7000));
comment on column public.erp_wh_floor_items.kelvin is 'สีแสงโคมไฟ (เคลวิน 2700 วอร์ม – 6500 ขาว) · null = 4000';
