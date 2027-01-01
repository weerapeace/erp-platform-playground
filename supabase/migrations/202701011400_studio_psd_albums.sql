-- Creative Studio — เทมเพลตอัลบั้ม (หลายแผ่นต่อเนื่องกัน · เจ้าของเลือกแบบ A แถบยาว + ข้อ 1-4 · 2027-01-01)
-- เพิ่มช่องอย่างเดียว ข้อมูลเดิมไม่เปลี่ยน · แผ่นของเทมเพลตอยู่ใน sizes[].pages[]
alter table public.studio_psd_templates add column if not exists kind text not null default 'single';
alter table public.studio_psd_jobs add column if not exists pages jsonb;      -- [{uid, page}] เรียงซ้าย → ขวา · null = งานแผ่นเดียว
alter table public.studio_psd_jobs add column if not exists page_pngs jsonb;  -- [{id, key}] รูปที่ส่งให้ตรวจ ทีละแผ่น
do $$ begin
  alter table public.studio_psd_templates add constraint studio_psd_templates_kind_chk check (kind in ('single','album'));
exception when duplicate_object then null; end $$;
