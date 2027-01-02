-- Creative Studio — หน้าตาคำ สีของแต่ละส่วน และโทนทั้งภาพ ของงานเทมเพลต Photoshop (เจ้าของเลือกแบบ A + ข้อ 1–7 · 2027-01-02)
-- เพิ่มช่องว่างอย่างเดียว ไม่แก้/ลบข้อมูลเดิม · กติกา lib/studio-tpl-look.ts
alter table public.studio_psd_jobs add column if not exists look jsonb;
comment on column public.studio_psd_jobs.look is 'หน้าตาคำ สีของแต่ละส่วน และโทนทั้งภาพที่ตั้งจากเว็บ (lib/studio-tpl-look.ts JobLook) · null = ตามแบบ';
