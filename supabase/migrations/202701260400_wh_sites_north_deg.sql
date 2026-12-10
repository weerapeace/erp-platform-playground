-- ทิศเหนือของผังสาขา (3D คลัง รอบ ④ · 2026-12-10) — แดด/เงาในภาพรวมสาขา + ป้าย "ทิศเหนือ"
alter table public.erp_wh_sites add column if not exists north_deg integer not null default 0;
alter table public.erp_wh_sites drop constraint if exists erp_wh_sites_north_deg_check;
alter table public.erp_wh_sites add constraint erp_wh_sites_north_deg_check check (north_deg between 0 and 359);
comment on column public.erp_wh_sites.north_deg is 'ทิศเหนือของผังสาขา (องศาตามเข็มนาฬิกาจากด้านบนของผัง) — แดด/เงาในภาพรวมสาขา';
-- ค่าตั้งต้น = ทิศเหนือของตึกแรกในสาขา (ตึกวางตรงกับผังสาขา)
update public.erp_wh_sites s set north_deg = b.north_deg
from (select distinct on (site_id) site_id, north_deg from public.erp_wh_buildings where deleted_at is null order by site_id, sort, created_at) b
where b.site_id = s.id and s.north_deg = 0;
