-- เทรนด์: ประเภท + หมวดย่อย 2 ชั้น (เจ้าของเลือกแบบ A · 2027-01-02)
-- ตารางใหม่ล้วน ไม่แก้ตารางเดิม · parent_id ว่าง = ประเภท · มี parent_id = หมวดย่อย
-- รูปอยู่หมวดไหน เก็บใน erp_creative_trends.ref_meta[รูป].themes (คอลัมน์เดิม) → รูปเดียวอยู่ได้หลายหมวด
create table if not exists public.erp_trend_themes (
  id          uuid primary key default gen_random_uuid(),
  parent_id   uuid references public.erp_trend_themes(id) on delete restrict,
  name        text not null,
  name_en     text,
  icon        text,
  summary     text,
  how_to_use  text,
  colors      text[] not null default '{}',
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint erp_trend_themes_not_self check (parent_id is null or parent_id <> id)
);
create index if not exists erp_trend_themes_list_idx on public.erp_trend_themes (parent_id, is_active, sort_order);
comment on table public.erp_trend_themes is 'ประเภท/หมวดย่อยของเทรนด์ 2 ชั้น · ลบ = is_active false (กู้คืนได้)';
alter table public.erp_trend_themes enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
revoke all on table public.erp_trend_themes from anon, authenticated;

-- ค่าเริ่มต้นตามที่เจ้าของบอก (ใส่เฉพาะตอนตารางยังว่าง)
do $$
declare v_design uuid;
begin
  if exists (select 1 from public.erp_trend_themes) then return; end if;
  insert into public.erp_trend_themes (name, name_en, icon, sort_order) values
    ('ธีมสี', 'Colour theme', 'i:palette', 1),
    ('ธีมถ่ายรูป', 'Photo theme', 'i:camera', 2),
    ('ธีมแบนเนอร์ / เลย์เอาต์', 'Banner & layout', 'i:layout-board', 3),
    ('ธีมดีไซน์', 'Design theme', 'i:brush', 4),
    ('กระเป๋าตามเทรนด์', 'Trending bags', 'i:shopping-bag', 5);
  select id into v_design from public.erp_trend_themes where name_en = 'Design theme';
  -- Whimsy: คัดลอกรายละเอียดจากเทรนด์ Whimsy ที่พิมพ์ไว้แล้ว (ของเดิมไม่ถูกแก้)
  insert into public.erp_trend_themes (parent_id, name, name_en, sort_order, summary) values
    (v_design, 'Whimsy', 'Whimsy', 1,
      (select summary from public.erp_creative_trends where title = 'Whimsy' and is_active order by updated_at desc limit 1)),
    (v_design, 'ลายสัตว์', 'Animal pattern', 2, null);
end $$;
