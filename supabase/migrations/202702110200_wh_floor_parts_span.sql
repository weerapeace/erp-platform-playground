-- เสาต่อหลายชั้น (2026-12-11): "all" = ทุกชั้นของตึก · {"from":floor_id,"to":floor_id} = ช่วงชั้น · null = ชั้นนี้ชั้นเดียว
alter table public.erp_wh_floor_parts add column if not exists span jsonb;
comment on column public.erp_wh_floor_parts.span is 'เสาต่อหลายชั้น: "all" = ทุกชั้นของตึก · {"from":floor_id,"to":floor_id} = ช่วงชั้น · null = ชั้นนี้ชั้นเดียว';
