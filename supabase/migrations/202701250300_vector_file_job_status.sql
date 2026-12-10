-- สถานะงานต่อไฟล์ (O4 · เจ้าของตัดสิน 2026-12-10: สถานะเป็น "ต่อไฟล์") — ร่าง / รอลูกค้า / ยืนยันแล้ว / ส่งผลิต
-- เพิ่มอย่างเดียว · null = ยังไม่ได้ตั้ง (กล่องใบสั่งขายเดาจากเวอร์ชันแบบเดิม) · อ่าน/เขียนผ่าน lib/vector-editor/job-status
alter table public.erp_vector_files
  add column if not exists job_status text,
  add column if not exists job_status_at timestamptz,
  add column if not exists job_status_by_name text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'erp_vector_files_job_status_check') then
    alter table public.erp_vector_files add constraint erp_vector_files_job_status_check
      check (job_status is null or job_status in ('draft', 'waiting_customer', 'confirmed', 'production'));
  end if;
end $$;
comment on column public.erp_vector_files.job_status is 'สถานะงานต่อไฟล์: draft ร่าง · waiting_customer รอลูกค้า · confirmed ยืนยันแล้ว · production ส่งผลิต (= พร้อมผลิต) · null = ยังไม่ตั้ง';
