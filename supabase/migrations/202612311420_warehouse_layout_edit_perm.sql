-- คลัง 3D: แยกสิทธิ์ "จัดผังคลัง" ออกจาก stock.adjust (เจ้าของสั่ง 2026-12-02: ให้แค่หัวหน้าจัดผังได้)
-- เดิมใช้ stock.adjust ซึ่งพนักงาน (staff) มีอยู่แล้ว → ทุกคนจัดผังได้
-- ใหม่: stock.layout_edit ให้ admin + manager · คนอื่นดูผังได้ (stock.view) · ให้รายคนได้ที่ /admin/users → จัดการสิทธิ์เฉพาะคน
insert into public.erp_permissions (key, label, category, description, is_dangerous, sort_order)
select 'stock.layout_edit', 'จัดผังคลัง 3D', p.category,
       'เพิ่ม/แก้/ลบ/ย้าย สาขา ตึก ชั้น ชั้นวาง โซนพื้น ในหน้าคลัง 3D (/inventory/layout) · ลบแบบกู้คืนได้',
       false, coalesce(p.sort_order, 0) + 1
from public.erp_permissions p where p.key = 'stock.adjust'
on conflict (key) do nothing;

insert into public.erp_role_permissions (role_key, permission_key) values
  ('admin', 'stock.layout_edit'), ('manager', 'stock.layout_edit')
on conflict do nothing;
