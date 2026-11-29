-- 🎓 ศูนย์เรียนรู้ — เนื้อหาบทเรียน 2 ภาษา (กฎกลาง docs/bilingual-content.md: ช่องเดิม = ไทย · <ช่อง>_en = อังกฤษ · ว่าง = ใช้ไทยแทน)
alter table public.erp_help_guides add column if not exists title_en text;
alter table public.erp_help_guides add column if not exists description_en text;
alter table public.erp_help_guide_steps add column if not exists title_en text;
alter table public.erp_help_guide_steps add column if not exists body_en text;
alter table public.erp_help_guide_steps add column if not exists checklist_en text[];

comment on column public.erp_help_guides.title_en is 'ชื่อบทเรียนภาษาอังกฤษ (ว่าง = ใช้ไทย)';
comment on column public.erp_help_guide_steps.checklist_en is 'เช็กลิสต์ภาษาอังกฤษ เรียงตรงกับ checklist ทีละข้อ (ว่าง = ใช้ไทย)';
