-- ทิศเปิดประตูในผังโกดัง 3D (เจ้าของอนุญาต 2026-12-28) · null = แบบเดิม
alter table public.erp_wh_floor_parts add column if not exists swing text check (swing is null or swing in ('in1','in2','out1','out2'));
comment on column public.erp_wh_floor_parts.swing is 'ทิศเปิดประตู: in/out = ฝั่งที่เปิด · 1/2 = บานพับต้น/ปลายช่อง · null = แบบเดิม (กันที่ทั้งสองฝั่ง)';
