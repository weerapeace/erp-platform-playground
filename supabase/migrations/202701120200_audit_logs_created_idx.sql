-- ดัชนีเวลาให้หน้าประวัติ (audit_logs) — ตรวจความเร็วฐานข้อมูล 2026-12-07 · เจ้าของเลือกข้อ 1
--
-- ปัญหา: หน้า /admin/audit-log (API /api/audit-logs และป้ายนับต่อกลุ่ม) เรียง "ล่าสุดก่อน" + นับจำนวน แต่ตารางไม่มีดัชนีเวลา
--   → อ่านทั้งตาราง 119k แถว (34MB) ทุกครั้ง · เฉลี่ย 2.3–2.85 วิ · ตอนแคชเย็นนับอย่างเดียว 3.6 วิ (วัด 2026-12-07)
-- แก้: ดัชนี created_at (ล่าสุดก่อน) + พก action / entity_type ไว้ในดัชนี
--   → หน้าแรกเดินดัชนีตามเวลาเอาแค่ 100 แถว · ตัวนับ (กรองช่วงวัน/ซ่อนรายการรก/กลุ่มการกระทำ) นับจากดัชนีได้โดยไม่ต้องอ่านตาราง
--   ขนาดดัชนีประมาณ 6–8MB
--
-- ⚠️ วิธีรัน: ช่วงคนใช้น้อย 23:00–01:00 (DDL ทำให้ PostgREST โหลดโครงสร้างใหม่ ~1–2 วิ)
--   concurrently = ไม่ล็อกการเขียนประวัติระหว่างสร้าง แต่ "ห้ามรันใน transaction" → รันทีละคำสั่งผ่าน execute_sql (ไม่ใช่ apply_migration)
--   vacuum ต่อท้าย = ตั้งแผนที่ "หน้าที่อ่านจากดัชนีได้เลย" (ตอนนี้ 62%) ให้การนับไม่ต้องย้อนไปอ่านตาราง · ไม่ล็อกการใช้งาน
--
-- ย้อนกลับ: supabase/security/20261207_audit_logs_created_idx_ROLLBACK.sql
--   (drop index concurrently if exists public.idx_audit_logs_created;)
-- ลำดับ: รันหลัง 202701100200 ของ session ตรวจความปลอดภัยลงเสร็จ + เว้น 2–3 นาที (ไม่รวมไฟล์ แต่ละไฟล์ย้อนเองได้)
--
-- ✅ รันแล้ว 2026-12-07 23:04 (เวลาไทย) ผ่าน execute_sql ทีละคำสั่ง — ห้ามรันซ้ำ (ซ้ำก็ไม่พังเพราะ if not exists)
--   ไม่อยู่ในรายการ migration history ของ Supabase เพราะ concurrently ใช้ apply_migration ไม่ได้ · เช็กว่ามีจริง:
--   select indisvalid from pg_index where indexrelid = 'public.idx_audit_logs_created'::regclass;  → true
--   ผลวัดหลังรัน: ดัชนี 6.3MB · หน้าแรก 50 แถว 0.16ms (Index Scan) · นับ 30 วัน+กลุ่ม 7ms (Index Only Scan)
--   · นับทั้งตาราง 25ms แคชอุ่น / 0.75 วิ แคชเย็น (เดิม 3.6 วิ) · หน้าที่อ่านจากดัชนีได้เลย 62% → 98%

create index concurrently if not exists idx_audit_logs_created
  on public.audit_logs (created_at desc) include (action, entity_type);

vacuum (analyze) public.audit_logs;
