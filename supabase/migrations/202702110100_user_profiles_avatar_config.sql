-- ตัวละครจิบิของผู้ใช้ (ของกลาง components/avatar-maker) — เก็บสิ่งที่เลือก (ทรงผม/สี/ชุด ฯลฯ)
alter table public.user_profiles add column if not exists avatar_config jsonb;
comment on column public.user_profiles.avatar_config is 'ตัวละครจิบิของผู้ใช้ (ของกลาง components/avatar-maker): {g,hair,hc,eyes,ec,brows,bc,mouth,hat,tc,facc,outfit,oc,skin,bg,use_as_photo}';
