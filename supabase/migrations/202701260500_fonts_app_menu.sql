-- เมนูแอป "ฟอนต์" (2026-12-10 · เจ้าของเลือกแบบ A) — แอปออกแบบ หมวด "🎨 ออกแบบสินค้า" ถัดจาก Vector Editor (sort 20)
--   เมนูแม่ "ฟอนต์" (/design/fonts → คลังฟอนต์) + เมนูลูก 2 อัน: คลังฟอนต์ · สร้างฟอนต์เอง
--   เพิ่มอย่างเดียว (ไม่แก้/ลบแถวเดิม) · มีแถว href นั้นแล้ว = ข้าม · ปิดได้ที่ /admin/app-manager
INSERT INTO public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides, search_keywords)
SELECT '/design/fonts', 'i:typography', 'ฟอนต์', '🎨 ออกแบบสินค้า', array['design'], 21, 35, 'vector.view', true, true, true, '{}'::jsonb, array['font','ฟอนต์','คลังฟอนต์','typeface']
WHERE NOT EXISTS (SELECT 1 FROM public.erp_menu_items WHERE href = '/design/fonts');

INSERT INTO public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides, parent_id, search_keywords)
SELECT v.href, v.icon, v.label, 'ฟอนต์', array['design'], v.sort_order, 35, 'vector.view', true, true, false, '{}'::jsonb, p.id, v.kw
FROM (VALUES
  ('/design/vector/fonts', 'i:typography', 'คลังฟอนต์', 1, array['font library','คลังฟอนต์']),
  ('/design/vector/font-creator', 'i:pencil', 'สร้างฟอนต์เอง', 2, array['font creator','สร้างฟอนต์'])
) AS v(href, icon, label, sort_order, kw)
CROSS JOIN (SELECT id FROM public.erp_menu_items WHERE href = '/design/fonts' LIMIT 1) p
WHERE NOT EXISTS (SELECT 1 FROM public.erp_menu_items m WHERE m.href = v.href);
