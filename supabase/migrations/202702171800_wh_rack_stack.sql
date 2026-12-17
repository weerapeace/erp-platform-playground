-- ชั้นซ้อน (2026-12-17): ชั้นวางเล็กวางบนชั้นวางใหญ่
-- stack_on = id ชั้นล่าง (ไม่ผูก FK — กันตารางนี้มีทางเชื่อมตัวเองซ้ำจน embed งง · ชั้นล่างหาย/ถูกลบ = โค้ดปล่อยชั้นบนลงพื้นเอง)
-- stack_align = ชิดด้านไหน (center/front/back/left/right)
alter table public.erp_wh_racks add column if not exists stack_on uuid;
alter table public.erp_wh_racks add column if not exists stack_align text;
