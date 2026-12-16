-- เมนู "สตูดิโอวิดีโอโปรโมท" (2026-12-16) — หมวดการตลาด แอป marketing + tasks · ใส่หลังโค้ดขึ้นเว็บจริงแล้ว · ปิดได้ที่ /admin/app-manager
INSERT INTO public.erp_menu_items (href, icon, label, section, app_keys, sort_order, section_order, permission_key, is_active, show_in_sidebar, show_in_launcher, app_overrides, search_keywords)
SELECT '/marketing/promo-video', 'i:movie', 'สตูดิโอวิดีโอโปรโมท', 'การตลาด', array['marketing','tasks'], 14, 59, 'tasks.view', true, true, false, '{}'::jsonb, array['promo video','วิดีโอ','คลิป','video','reels','tiktok']
WHERE NOT EXISTS (SELECT 1 FROM public.erp_menu_items WHERE href = '/marketing/promo-video');
