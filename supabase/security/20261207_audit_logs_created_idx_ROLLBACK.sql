-- ย้อนกลับ migration 202701120200_audit_logs_created_idx.sql (ดัชนีเวลาหน้าประวัติ · ตรวจความเร็ว 2026-12-07)
-- ผลของการย้อน: หน้าประวัติกลับไปอ่านทั้งตาราง audit_logs ทุกครั้ง (ช้าเหมือนเดิม ~2–3 วิ) · ไม่มีข้อมูลหาย
-- concurrently = ไม่ล็อกการเขียนประวัติ · ห้ามรันใน transaction (รันผ่าน execute_sql ทีละคำสั่ง) · รันช่วงคนใช้น้อย
-- (vacuum ในไฟล์หลักไม่ต้องย้อน — แค่อัปเดตสถิติ/แผนที่หน้าของตาราง)

drop index concurrently if exists public.idx_audit_logs_created;
