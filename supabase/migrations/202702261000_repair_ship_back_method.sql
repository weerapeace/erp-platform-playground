-- งานซ่อม: ต้องมีเลขพัสดุส่งกลับก่อนเปลี่ยนเป็น "ส่งคืนลูกค้าแล้ว" (เจ้าของเลือก 2026-12-25)
--   เลขพัสดุส่งกลับใช้ช่องเดิม reship_tracking_no · ช่องใหม่นี้ = เหตุผลที่ไม่มีเลข (ลูกค้ามารับเอง / แมสเซนเจอร์)
alter table public.after_sales_cases add column if not exists ship_back_method text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'after_sales_cases_ship_back_method_check') then
    alter table public.after_sales_cases add constraint after_sales_cases_ship_back_method_check
      check (ship_back_method is null or ship_back_method in ('pickup','messenger'));
  end if;
end $$;
comment on column public.after_sales_cases.ship_back_method is 'งานซ่อมที่ส่งคืนโดยไม่มีเลขพัสดุ: pickup = ลูกค้ามารับเอง · messenger = แมสเซนเจอร์ · ว่าง = ส่งพัสดุ (ใช้ reship_tracking_no)';
notify pgrst, 'reload schema';
