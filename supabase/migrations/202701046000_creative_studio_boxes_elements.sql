-- Creative Studio รอบ 8 — กล่องจัดวาง + สติกเกอร์/องค์ประกอบ + ฟอนต์ (เจ้าของอนุมัติตาราง 2026-12-04)

-- 1) ตัวหนังสือศิลป์ + ป้าย/สติกเกอร์ เก็บตารางเดียวกัน แยกด้วยชนิด (ไม่สร้างตารางใหม่)
alter table public.studio_type_items add column if not exists kind text not null default 'type';
do $$ begin
  alter table public.studio_type_items add constraint studio_type_items_kind_chk check (kind in ('type', 'element'));
exception when duplicate_object then null; end $$;
alter table public.studio_type_items drop constraint if exists studio_type_items_source_check;
do $$ begin
  alter table public.studio_type_items add constraint studio_type_items_source_chk check (source in ('ai', 'manual', 'freepik'));
exception when duplicate_object then null; end $$;
comment on column public.studio_type_items.kind is 'type = ตัวหนังสือศิลป์ · element = ป้าย/สติกเกอร์/องค์ประกอบ (รอบ 8)';

-- 2) บริการใหม่ในศูนย์ AI — ปิดไว้ทั้งหมด รอเจ้าของเปิดที่ /admin/paid-services
insert into public.paid_service_settings (key, enabled, updated_by_name) values
  ('ai.studio_element_art', false, 'ระบบ (รอบ 8 — รอเจ้าของเปิด)'),
  ('ai.studio_copy', false, 'ระบบ (รอบ 8 — รอเจ้าของเปิด)'),
  ('freepik.search', false, 'ระบบ (รอบ 8 — ต้องสมัคร Freepik ก่อน)')
on conflict (key) do nothing;
