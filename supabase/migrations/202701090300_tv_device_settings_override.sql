-- 📺 ทีวีโรงงาน — ตั้งค่าแยกทีละเครื่อง (เจ้าของเลือก 2026-12-07)
-- เก็บเฉพาะหัวข้อที่เครื่องนี้ "ตั้งเอง" (รายการวน / หน้าตา / เสียง / จอเด้ง+สรุปเช้า / กลางคืน+ตัวเลือก)
-- {} = ใช้ค่ากลาง (china_app_settings skey tv_kiosk_settings) ทั้งหมด → ทีวีเดิมทำงานเหมือนเดิม
-- รวมค่า = mergeTvSettings (lib/tv-dashboard.ts) · RLS เดิมของตาราง (ปิดหมด อ่าน/เขียนผ่าน API) ครอบคลุมคอลัมน์นี้
alter table public.erp_tv_devices add column if not exists settings_override jsonb not null default '{}'::jsonb;
