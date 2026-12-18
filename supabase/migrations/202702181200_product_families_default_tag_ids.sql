alter table public.product_families add column if not exists default_tag_ids uuid[] not null default '{}';
comment on column public.product_families.default_tag_ids is 'ประเภท → แท็กที่ติดให้อัตโนมัติเมื่อเลือกประเภทนี้ (2026-12-18)';
