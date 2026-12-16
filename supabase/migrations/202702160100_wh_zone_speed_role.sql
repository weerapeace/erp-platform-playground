-- ตัวแนะนำการเก็บตามความเร็วขาย (2026-12-16 · ข้อ 3.2): โซนสีตั้งเป็น "โซนขายดี" / "โซนของช้า" ได้
-- ใช้ในคำแนะนำ "ควรย้าย" (lib/warehouse-slotting) · null = ไม่กำหนด · เขียนผ่าน cleanZone เท่านั้น
alter table public.erp_wh_floor_zones add column if not exists speed_role text
  check (speed_role is null or speed_role in ('fast', 'slow'));
comment on column public.erp_wh_floor_zones.speed_role is 'โซนสี: fast = โซนขายดี · slow = โซนของช้า (ตัวแนะนำการเก็บ)';
