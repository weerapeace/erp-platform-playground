-- Creative Studio — รูปประกอบของตัวหนังสือแต่ง + งาน Photoshop ที่ส่งหลายขนาดพร้อมกัน (เจ้าของอนุญาต 2027-01-01)
-- เพิ่มช่องว่างอย่างเดียว ไม่แก้/ลบข้อมูลเดิม
-- decor = ชื่อชุดรูปประกอบ หรือ pic:<ที่อยู่รูปของทีม> · batch_id = เลขเดียวกันทุกขนาดที่ส่งในครั้งเดียว
alter table public.studio_letterings add column if not exists decor text;
alter table public.studio_psd_jobs add column if not exists batch_id uuid;
create index if not exists studio_psd_jobs_batch_idx on public.studio_psd_jobs (batch_id) where batch_id is not null;
