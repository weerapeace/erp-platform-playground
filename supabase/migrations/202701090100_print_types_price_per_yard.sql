-- ราคาต่อหลาของแผ่นพิมพ์แต่ละประเภท (DTF/UV/…) — หน้าจัดเรียงพิมพ์ใช้คิดราคาโดยประมาณ (หลา × ราคา)
-- ว่าง = ไม่คิดราคา · แก้ได้ที่ คลังไฟล์ → ⚙️ ประเภทงานพิมพ์
alter table public.erp_print_types add column if not exists price_per_yard numeric(12,2) null;
comment on column public.erp_print_types.price_per_yard is 'ราคาต่อหลา (บาท) ของแผ่นม้วนประเภทนี้ — ใช้คิดราคาโดยประมาณในหน้าจัดเรียงพิมพ์ · ว่าง = ไม่คิดราคา';
