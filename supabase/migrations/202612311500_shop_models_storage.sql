-- แอปจัดร้าน รอบ 2 — หมวดไฟล์ "โมเดล 3D เฟอร์นิเจอร์ (.glb)" ในกฎที่เก็บไฟล์กลาง (/master/storage-rules)
-- ช่องอัป: app/misc/shop-planner/model-upload.tsx → lib/file-upload (uploadFileByRule category "shop_models")
-- Supabase = ส่งไฟล์ใหญ่ตรงจากเบราว์เซอร์ได้ (ไม่ติดลิมิต ~4 MB ของ Vercel) · ดูไฟล์ผ่าน /api/files/sign (สิทธิ์ shop_planner.view)
insert into erp_storage_rules (rule_key, label, label_en, description, file_types, provider, allowed_providers, max_bytes, sort_order, is_active)
values ('shop_models', 'โมเดล 3D เฟอร์นิเจอร์ (แอปจัดร้าน)', '3D furniture models (shop planner)',
        'ไฟล์ .glb ที่ใส่แทนกล่องในผังจัดร้าน /misc/shop-planner',
        array['glb'], 'supabase', array['supabase'], 52428800, 180, true)
on conflict (rule_key) do nothing;
