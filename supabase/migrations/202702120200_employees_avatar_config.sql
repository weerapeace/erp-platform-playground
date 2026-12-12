-- ตัวละครจิบิของพนักงาน (ของกลาง components/avatar-maker) — โชว์ในผังพนักงาน /payroll/board
-- คนที่มีบัญชีผู้ใช้ (user_profiles.employee_id) = ตัวเดียวกับหน้าโปรไฟล์ · API เขียนทั้งสองที่ให้ตรงกันเสมอ
-- null = ยังไม่แต่ง → หน้าจอสร้างตัวละครอัตโนมัติ (หน้าสุ่มคงที่ตามคน + ชุดแผนก)
alter table public.employees add column if not exists avatar_config jsonb;
-- คนที่แต่งไว้แล้วในหน้าโปรไฟล์ → คัดลอกมาให้ผังพนักงานเห็นทันที
update public.employees e set avatar_config = u.avatar_config
from public.user_profiles u
where u.employee_id = e.id and u.avatar_config is not null and e.avatar_config is null;
