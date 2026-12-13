-- คลังชิ้นส่วนตัวละคร: เพิ่มหมวด "ของในมือ" (held — อาวุธ/เครื่องมือ/ของถือ)
-- ชุด "แทนทั้งตัว" เก็บใน meta.full_body (jsonb เดิม ไม่ต้องเพิ่มคอลัมน์)
alter table public.avatar_parts drop constraint if exists avatar_parts_category_check;
alter table public.avatar_parts add constraint avatar_parts_category_check
  check (category in ('hair','eyes','brows','mouth','hat','facc','outfit','held'));
