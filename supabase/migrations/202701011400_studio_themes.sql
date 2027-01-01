-- Creative Studio — ธีมประจำ (แบรนด์/เทศกาล) + จำธีมที่ใช้ในงานเทมเพลต Photoshop (เจ้าของอนุญาต 2027-01-01)
-- เพิ่มอย่างเดียว ไม่แก้/ลบข้อมูลเดิม
create table if not exists public.studio_themes (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('brand','festival')),
  brand_id        uuid,
  name            text not null,
  name_en         text,
  colors          jsonb not null,
  font_head       jsonb not null,
  font_script     jsonb not null,
  spacing         int not null default 0,
  tone            jsonb not null default '{}'::jsonb,
  words           jsonb not null default '[]'::jsonb,
  date_from       date,
  date_to         date,
  yearly          boolean not null default true,
  font_from_brand boolean not null default true,
  created_by      uuid,
  updated_by      uuid,
  is_active       boolean not null default true,
  deleted_at      timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check ((date_from is null) = (date_to is null)),
  check (date_from is null or date_from <= date_to)
);
create index if not exists studio_themes_list_idx on public.studio_themes (is_active, kind);
alter table public.studio_themes enable row level security;
-- ไม่มี policy = เข้าผ่าน API (service role) เท่านั้น
alter table public.studio_psd_jobs add column if not exists theme jsonb;

-- ธีมตั้งต้นให้แก้ต่อ (ใส่เฉพาะตอนตารางยังว่าง) · สีหลักของแบรนด์ = สีในทะเบียนแบรนด์
with seed(kind, brand, name, name_en, main, second, mid, head, hw, script, sw, spacing, tone, words, d1, d2, yearly) as (values
  ('brand','IG International','IG International','IG International',null,'#3b2a14','#ffffff','Montserrat',700,'Dancing Script',600,0,'{"bright":0,"contrast":4,"fade":0,"sat":0,"temp":8}','[]',null,null,true),
  ('brand','Louis Montini','Louis Montini','Louis Montini',null,'#0f172a','#ffffff','Libre Caslon Display',400,'Pinyon Script',400,0,'{"bright":0,"contrast":6,"fade":0,"sat":-8,"temp":-10}','[]',null,null,true),
  ('brand','Nekomeow','Nekomeow','Nekomeow',null,'#7c2d12','#ffffff','Poppins',700,'Pacifico',400,-2,'{"bright":6,"contrast":0,"fade":8,"sat":8,"temp":14}','[]',null,null,true),
  ('brand','Pixie Dustie','Pixie Dustie','Pixie Dustie',null,'#7e22ce','#ffffff','Bodoni Moda',400,'Great Vibes',400,3,'{"bright":8,"contrast":-6,"fade":8,"sat":4,"temp":4}','[]',null,null,true),
  ('brand','Risara Ja Kissa','Risara Ja Kissa','Risara Ja Kissa',null,'#713f12','#ffffff','Playfair Display',400,'Yellowtail',400,0,'{"bright":6,"contrast":0,"fade":4,"sat":6,"temp":12}','[]',null,null,true),
  ('festival',null,'ตรุษจีน','Chinese New Year','#c8102e','#8a0c1f','#ffe08a','Playfair Display',400,'Yellowtail',400,0,'{"bright":0,"contrast":8,"fade":0,"sat":8,"temp":22}','[{"id":"cny-1","group":"other","top":"LUCKY","mid":"new year","bottom":"YOU","big":["L","u","k"],"line":"LUCKY NEW YEAR, LUCKY YOU"},{"id":"cny-2","group":"other","top":"LUCKY","mid":"little","bottom":"RED","big":["R","e","d"],"line":"A LITTLE RED FOR GOOD LUCK"},{"id":"cny-3","group":"other","top":"GOLDEN","mid":"new","bottom":"YEAR","big":["J","o","y"],"line":"CARRY THE GOOD FORTUNE"}]','2027-01-23','2027-02-07',false),
  ('festival',null,'วาเลนไทน์','Valentine''s Day','#e11d48','#9f1239','#ffffff','Bodoni Moda',400,'Great Vibes',400,3,'{"bright":6,"contrast":-4,"fade":8,"sat":0,"temp":10}','[{"id":"val-1","group":"other","top":"WITH","mid":"all my","bottom":"LOVE","big":["L","o","v"],"line":"WITH ALL MY LOVE"},{"id":"val-2","group":"other","top":"BE","mid":"my","bottom":"CARRY ON","big":["Y","o","u"],"line":"MADE TO BE LOVED"},{"id":"val-3","group":"other","top":"LOVE","mid":"at first","bottom":"SIGHT","big":["X","o","x"],"line":"LOVE AT FIRST SIGHT"}]','2027-02-01','2027-02-14',true),
  ('festival',null,'สงกรานต์','Songkran','#0891b2','#155e75','#ffffff','Bebas Neue',400,'Caveat',700,5,'{"bright":8,"contrast":6,"fade":0,"sat":16,"temp":-8}','[{"id":"skr-1","group":"other","top":"SPLASH","mid":"into","bottom":"SUMMER","big":["W","e","t"],"line":"SPLASH INTO SUMMER"},{"id":"skr-2","group":"other","top":"SOAK","mid":"up the","bottom":"SUN","big":["S","u","n"],"line":"SONGKRAN SPLASH SALE"},{"id":"skr-3","group":"other","top":"HAPPY","mid":"thai","bottom":"NEW YEAR","big":["Y","a","y"],"line":"HAPPY SONGKRAN"}]','2027-04-01','2027-04-16',true),
  ('festival',null,'11.11','11.11','#f43f00','#111827','#ffe600','Anton',400,'Caveat',700,0,'{"bright":0,"contrast":14,"fade":0,"sat":10,"temp":4}','[{"id":"d11-1","group":"double","top":"11.11","mid":"mega","bottom":"SALE","big":["11","/","11"],"line":"11.11 MEGA SALE"},{"id":"d11-2","group":"double","top":"11.11","mid":"only","bottom":"TODAY","big":["11","/","11"],"line":"11.11 ONE DAY ONLY"}]','2027-11-09','2027-11-11',true),
  ('festival',null,'คริสต์มาส','Christmas','#166534','#991b1b','#fff7e0','Playfair Display',400,'Pinyon Script',400,3,'{"bright":-3,"contrast":8,"fade":0,"sat":0,"temp":20}','[{"id":"xms-1","group":"other","top":"MERRY","mid":"little","bottom":"GIFTS","big":["J","o","y"],"line":"MERRY LITTLE GIFTS"},{"id":"xms-2","group":"other","top":"ALL","mid":"wrapped","bottom":"UP","big":["H","o","!"],"line":"ALL WRAPPED UP FOR YOU"},{"id":"xms-3","group":"other","top":"JOY","mid":"to","bottom":"CARRY","big":["J","o","y"],"line":"CARRY THE JOY"}]','2027-12-01','2027-12-25',true)
)
insert into public.studio_themes (kind, brand_id, name, name_en, colors, font_head, font_script, spacing, tone, words, date_from, date_to, yearly)
select s.kind, b.id, s.name, s.name_en, jsonb_build_object('main', lower(coalesce(s.main, b.color, '#4a12ff')), 'second', s.second, 'mid', s.mid),
  jsonb_build_object('family', s.head, 'weight', s.hw, 'font_id', null), jsonb_build_object('family', s.script, 'weight', s.sw, 'font_id', null), s.spacing, s.tone::jsonb, s.words::jsonb, s.d1::date, s.d2::date, s.yearly
from seed s left join public.brands b on b.name = s.brand
where (s.kind = 'festival' or b.id is not null) and not exists (select 1 from public.studio_themes);
