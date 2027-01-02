-- Creative Studio — ชิ้นส่วนที่วางเพิ่มบนเทมเพลต Photoshop (เจ้าของเลือกแบบ A + ข้อ 1–5 · 2027-01-02)
-- เพิ่มช่องว่างอย่างเดียว ไม่แก้/ลบข้อมูลเดิม · กติกา lib/studio-tpl-elements.ts
alter table public.studio_psd_jobs add column if not exists elements jsonb not null default '[]'::jsonb;
comment on column public.studio_psd_jobs.elements is 'ชิ้นส่วนที่วางเพิ่มบนเทมเพลต (lib/studio-tpl-elements.ts)';
