-- สิทธิ์ใหม่ "ดูราคาใบสั่งขาย" (so.price.view) — 2026-12-10 · เจ้าของเลือก: ตั้งต้นให้ แอดมิน + หัวหน้า เท่านั้น
-- ไม่มีสิทธิ์ = API ใบสั่งขายตัดตัวเลขเงิน + สร้าง/แก้รายการใบสั่งขายไม่ได้ (lib/so-price-access) · เปิดรายคนเพิ่มได้ที่หน้าสิทธิ์ผู้ใช้
insert into erp_permissions (key, label, category, description, is_dangerous, sort_order)
values ('so.price.view', 'ดูราคา/ยอดเงินใบสั่งขาย', 'so',
        'เห็นราคา ส่วนลด ยอดรวมของใบสั่งขาย · ไม่มีสิทธิ์ = ซ่อนราคา และสร้าง/แก้รายการใบสั่งขายไม่ได้ (Sales order prices)', false, 15)
on conflict (key) do nothing;

insert into erp_role_permissions (role_key, permission_key)
select r, 'so.price.view' from unnest(array['admin', 'manager']) as r
where exists (select 1 from erp_roles where key = r)
on conflict do nothing;

insert into audit_logs (action, entity_type, entity_id, metadata)
values ('permission.create', 'erp_permission', null,
        jsonb_build_object('key', 'so.price.view', 'roles', jsonb_build_array('admin', 'manager'), 'reason', 'ลิ้นชักใบสั่งขายบนแดชบอร์ดผลิต — ซ่อนราคาจากพนักงาน (เจ้าของเลือก ก)'));
