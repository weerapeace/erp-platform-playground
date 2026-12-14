-- แต่งข้อความแจ้งเตือนรอบ 4 (2026-12-14): กระดิ่งในระบบแสดงข้อความแต่งได้ + รูป + ปุ่ม + แอนิเมชัน
-- body เดิม (ข้อความธรรมดา) ยังเขียนทุกครั้ง → แอป/หน้าเก่าที่ไม่อ่าน style ยังเห็นเหมือนเดิม
-- style = { text, font, icon, anim, tone, images[], round, popup, sound, buttons[], copy } (lib/notif-style.ts)
alter table public.erp_notifications add column if not exists style jsonb;
comment on column public.erp_notifications.style is 'หน้าตาแจ้งเตือนแบบแต่งได้ (lib/notif-style) · null = แบบเดิม';
