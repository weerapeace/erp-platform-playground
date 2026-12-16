-- สตูดิโอวิดีโอโปรโมท ระยะ 2 (2026-12-16) — หลายฉากต่อกันในงานเดียว
--   scenes = [{id, template_key, item_ids (null = ทุกชิ้น), duration (null = ตามเทมเพลต), timing (เวลาเริ่มที่เลื่อนเอง)}]
--   ว่าง = ใช้ template_key ของงานเป็นฉากเดียว (งานเก่าจากระยะ 1 ไม่ต้องแปลงข้อมูล)
--   ตำแหน่งที่ลากบนจอ / ล็อก / พื้นที่ปลอดภัย เก็บใน options (layout · locks · safe) ไม่ต้องเพิ่มคอลัมน์
ALTER TABLE public.erp_promo_video_projects ADD COLUMN IF NOT EXISTS scenes jsonb NOT NULL DEFAULT '[]'::jsonb;
