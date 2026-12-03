-- หมวดกลางสำหรับลงขาย: เพิ่มชื่ออังกฤษ (ป๊อปเพิ่ม Parent SKU โหมด EN · เจ้าของขอ 2026-12-03)
alter table public.platform_central_categories add column if not exists name_en text;
