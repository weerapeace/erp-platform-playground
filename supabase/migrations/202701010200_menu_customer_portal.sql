-- เมนู "พอร์ทัลลูกค้า" ในแอปขาย (เจ้าของเลือก 2026-12-03 แบบ A) · ซ้ำ = ไม่เพิ่ม
insert into public.erp_menu_items (label, href, icon, section, section_order, sort_order, permission_key, show_in_sidebar, show_in_launcher, is_active, app_keys, app_overrides, search_keywords)
select 'พอร์ทัลลูกค้า', '/sales/customer-portal', 'i:building-store', 'งานขาย (Sales)', 35, 76, 'so.view', true, true, true, array['sales'], '{}'::jsonb,
       array['portal','ลูกค้า','ไลน์','line','qr','ลิงก์ลูกค้า']
where not exists (select 1 from public.erp_menu_items where href = '/sales/customer-portal');
