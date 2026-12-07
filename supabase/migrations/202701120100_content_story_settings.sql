-- สเปกโพสต์ทุกแพลตฟอร์ม รอบ 2 (2026-12-07): ตั้งค่า Story ต่อคอนเทนต์
-- { text, link_platform, link_url, y (0-1 ตำแหน่งกล่องข้อความ), mode: auto|manual, keys: [รูป 1-5 ตามลำดับ] }
-- ว่าง = ใช้ปุ่มลง Story แบบเดิม (ไม่มีข้อความบนภาพ)
alter table public.erp_creative_content add column if not exists story_settings jsonb;

-- กฎกระดิ่ง: Story โหมดกดเองถึงเวลา → เตือนคนตั้ง (แก้คนรับ/ปิดได้ที่หน้ากฎแจ้งเตือน)
insert into public.erp_notification_rules (event_type, name, description, recipients, title_template, body_template, link_pattern, priority, exclude_actor, active, sort_order)
select 'social_story.manual_due', 'ถึงเวลาลง Story (กดเองในแอป)', 'Story ที่ตั้งโหมดกดเอง ถึงเวลาแล้ว — เปิดลิงก์ ดาวน์โหลดรูป คัดลอกลิงก์ ไปลงในแอปแล้วติ๊กว่าลงแล้ว',
 '[{"type":"mentioned"}]'::jsonb, 'ถึงเวลาลง Story · {{label}}', '{{platforms}} · ลิงก์: {{link}}', '{{open}}', 'high', false, true, 920
where not exists (select 1 from public.erp_notification_rules where event_type = 'social_story.manual_due');
