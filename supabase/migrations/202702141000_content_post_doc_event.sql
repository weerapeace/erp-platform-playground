-- 🔔 โพสต์คอนเทนต์ (erp_creative_content) จดเหตุการณ์เหมือนเอกสารอื่น — ป๊อป "ตั้งค่า Workflow" แท็บคอนเทนต์ (เจ้าของเลือก 2026-12-14 ข้อ 1)
--   ใช้ตัวจดกลาง erp_log_doc_event (202702131000) ไม่ทำใหม่ · แค่ "จด" ไม่แก้ข้อมูลโพสต์ ไม่ขวางการบันทึก
--   ย้อนกลับ: drop trigger if exists erp_doc_event_post on public.erp_creative_content;
drop trigger if exists erp_doc_event_post on public.erp_creative_content;
create trigger erp_doc_event_post after insert or delete or update on public.erp_creative_content
  for each row execute function public.erp_log_doc_event('post');
