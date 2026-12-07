-- จัดเรียงพิมพ์: เก็บตำแหน่งทุกชิ้น (รวมที่ลากเอง) ไว้กับงาน
-- เปิดงานใหม่แล้ววาดผลเดิมกลับได้ทันที ไม่ต้องกดจัดเรียงใหม่ (ตัวช่วย 1.6.1+)
-- รูปแบบ: { snap: text, keys: text[], sheets: [[{inst,tid,rot,x,y}]] } · ว่าง = ยังไม่เคยจัดเรียง/งานเก่า
alter table public.erp_nesting_jobs add column if not exists layout jsonb;

comment on column public.erp_nesting_jobs.layout is
  'ตำแหน่งชิ้นงานจากตัวช่วยจัดเรียง (mm) + ลายนิ้วมือค่าตั้ง (snap) ใช้วาดผลเดิมกลับตอนเปิดงาน';
