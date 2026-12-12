-- อารมณ์วันนี้ของตัวละครจิบิ (ของกลาง components/avatar-maker) — ตั้งเองที่หน้าโปรไฟล์ · หมดอายุเที่ยงคืน (เวลาไทย)
-- รูปแบบ { mood: "happy"|"good"|"sleepy"|"tired"|"angry"|"surprised"|"idea", note: "≤20 ตัวอักษร", day: "YYYY-MM-DD" }
-- day ไม่ใช่วันนี้ = ถือว่าไม่มีอารมณ์ (ไม่ต้องมีงานล้างข้อมูล)
alter table public.user_profiles add column if not exists avatar_mood jsonb;
