-- โหมดง่ายของแดชบอร์ดงานออกแบบ: ตำแหน่ง/คนที่มีสิทธิ์นี้ เปิดหน้าแล้วเห็นแค่โหมดง่าย สลับไปโหมดเต็มไม่ได้
-- แอดมินติ๊กให้ตำแหน่งในป๊อป "ตั้งค่าโหมดง่าย" ที่ /master/design-dashboard (หรือหน้าจัดการสิทธิ์) · แอดมินไม่ถูกบังคับเสมอ
-- (เจ้าของสั่ง 2026-12-13) · ไม่ให้สิทธิ์ตำแหน่งไหนตั้งต้น — แอดมินเลือกเอง
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order) values
  ('design.basic_only','ใช้เฉพาะโหมดง่าย (แดชบอร์ดงานออกแบบ)','ออกแบบ','Design Dashboard: Basic mode only — cannot switch to Full mode',false,2400)
on conflict (key) do nothing;
