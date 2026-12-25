-- เมนู "ชุดสินค้า (Bundle)" — แอปช่องทางขาย (หมวดสินค้า & สต๊อก) + แอปแพ็กกิ้ง (staff-rp4n) · รันหลังโค้ดขึ้นเว็บแล้ว
-- ย้อนกลับ: update public.erp_menu_items set is_active=false where href='/master/sku-sets';
insert into public.erp_menu_items (label, label_en, href, icon, app_keys, section, section_order, sort_order, permission_key, app_overrides, search_keywords)
select 'ชุดสินค้า (Bundle)', 'Product sets (Bundle)', '/master/sku-sets', 'i:gift', array['marketplace','staff-rp4n']::text[], 'งานขายออนไลน์', 20, 166, 'products.view',
  '{"marketplace":{"sort":103,"label":"ชุดสินค้า (Bundle)","label_en":"Product sets (Bundle)","section":"สินค้า & สต๊อก"},"staff-rp4n":{"sort":35}}'::jsonb,
  array['ชุด','บันเดิล','bundle','gift set','กิ๊ฟเซ็ต','เซ็ต','set']::text[]
where not exists (select 1 from public.erp_menu_items m where m.href = '/master/sku-sets');
