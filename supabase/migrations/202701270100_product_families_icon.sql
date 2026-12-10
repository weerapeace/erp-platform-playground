-- ไอคอนรายแท็ก (หน้าเลือกดูตามแท็ก) — ค่าแบบระบบไอคอนกลาง "i:key" / "i:key#rrggbb" · ว่าง = ไอคอน tag สีส้ม
alter table public.product_families add column if not exists icon text;
comment on column public.product_families.icon is 'ไอคอนของแท็ก (ระบบไอคอนกลาง "i:key" หรือ "i:key#rrggbb") · ว่าง = ไอคอน tag สีส้ม';
