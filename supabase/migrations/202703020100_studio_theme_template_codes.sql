-- เทมเพลตแยกตามเทศกาล (เจ้าของอนุญาต 2027-01-02) — เก็บที่เทศกาล ใช้ได้ทั้งเทมเพลตรูปและภาพขยับ ออกรุ่นใหม่แล้วไม่หลุด
alter table public.studio_themes add column if not exists template_codes text[] not null default '{}'::text[];
comment on column public.studio_themes.template_codes is 'รหัสเทมเพลตที่อยู่ในเทศกาลนี้ (รูป = code · ภาพขยับ = motion:<key>)';
