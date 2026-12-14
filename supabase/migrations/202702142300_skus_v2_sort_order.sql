-- ลำดับ SKU ลูกในรุ่น (เจ้าของสั่ง 2026-12-14: ลากจัดเรียง SKU ลูก + รันรหัสใหม่) · ว่าง = เรียงตามรหัสแบบเดิม
alter table public.skus_v2 add column if not exists sort_order integer;
comment on column public.skus_v2.sort_order is 'ลำดับ SKU ลูกในรุ่น (ลากจัดเรียงในตาราง SKU ลูก) · ว่าง = เรียงตามรหัส';
create index if not exists skus_v2_parent_sort_idx on public.skus_v2 (parent_sku_id, sort_order);
