-- ดัชนีค้นหาคลังไฟล์กลาง (รอบ 4 "ช่องค้นหาเดียวค้นทุกแหล่ง" · เจ้าของเลือกแบบ A 2026-12-06)
--
-- ตารางเดียวรวมทุกแหล่ง: ไฟล์ในคลัง (อัปเอง/Artwork/งานพิมพ์/รูปสินค้า/SAMPLE/Contents/ชิ้นที่แยก)
-- + อัลบั้ม (รวม SAMPLE / Contents) + โพสต์ Contents (หัวข้อ + แคปชั่น)
-- อัปเดตเองด้วย trigger ทุกครั้งที่ข้อมูลต้นทางเพิ่ม/แก้/ลบ · สร้างใหม่ทั้งหมด = select asset_search_refresh();
--
-- ▶ เสียบแหล่งใหม่ (เช่น Supabase / ไฟล์ลูกค้า LINE) — ดู docs/asset-search-index.md
--   1) เขียนฟังก์ชัน asset_search_docs_<ชื่อ>(p_ids text[]) returns setof asset_search_doc
--      (p_ids null = ทุกแถว · ไม่ null = เฉพาะ ref_id เหล่านี้)
--   2) insert into asset_search_sources(src, doc_fn, label) values ('<ชื่อ>', 'asset_search_docs_<ชื่อ>', '...');
--   3) ใส่ trigger ที่ตารางต้นทาง: perform asset_search_touch('<ชื่อ>', array[new.id::text]);
--   4) select asset_search_refresh('<ชื่อ>');  และเพิ่ม kind ใหม่ใน lib/asset-search.ts (ป้าย/ไอคอน/ลำดับ)

create extension if not exists pg_trgm;

-- รูปร่างแถวที่ทุกแหล่งต้องคืน (ใช้เป็น return type ของ asset_search_docs_*)
do $$ begin
  create type asset_search_doc as (
    src          text,     -- แหล่งที่เติม (assets / albums / posts / ...) — คู่กับ ref_id เป็นคีย์
    ref_id       text,     -- id ของต้นทาง
    kind         text,     -- กลุ่มที่โชว์ผู้ใช้ (product / artwork / content / album / ...) — ทะเบียน lib/asset-search.ts
    ref_type     text,     -- asset | album | content_album | post | link  (UI ใช้ตัดสินว่ากดแล้วเปิดอะไร)
    title        text,
    subtitle     text,
    body         text,     -- ข้อความอื่นที่ค้นได้ (แคปชั่น · path · แท็ก · ข้อความในแชต)
    codes        text[],   -- รหัส SKU / Parent / เลขงาน (ดิบ) — ระบบตัดขีด/ช่องว่างให้เอง
    tags         text[],
    thumb_key    text,     -- r2 key รูปตัวอย่าง (ไม่มี = ไอคอนชนิดไฟล์)
    link         text,     -- ลิงก์เปิดในระบบ (path ภายใน /... หรือ https://...)
    brand_id     uuid,
    file_type    text,     -- image / video / document / design / ...
    size_bytes   bigint,
    perm_key     text,     -- สิทธิ์เพิ่มที่ต้องมีถึงเห็น (null = แค่ assets.view) เช่น ไฟล์ลูกค้า
    ref_created_at timestamptz
  );
exception when duplicate_object then null; end $$;

create table if not exists asset_search_index (
  src          text not null,
  ref_id       text not null,
  kind         text not null,
  ref_type     text not null,
  title        text,
  subtitle     text,
  body         text,
  codes        text[] not null default '{}',
  tags         text[] not null default '{}',
  thumb_key    text,
  link         text,
  brand_id     uuid,
  file_type    text,
  size_bytes   bigint,
  perm_key     text,
  ref_created_at timestamptz,
  search_norm  text not null default '',   -- ตัวเล็ก + รหัสแบบตัดขีด — ค้นด้วย ilike
  codes_norm   text[] not null default '{}',
  indexed_at   timestamptz not null default now(),
  primary key (src, ref_id)
);
create index if not exists asset_search_index_norm_trgm on asset_search_index using gin (search_norm gin_trgm_ops);
create index if not exists asset_search_index_codes on asset_search_index using gin (codes_norm);
create index if not exists asset_search_index_kind on asset_search_index (kind, ref_created_at desc);
alter table asset_search_index enable row level security;   -- deny-all · เข้าผ่าน API ที่ตรวจสิทธิ์ (supabaseAdmin)

-- ทะเบียนแหล่ง (ตัวเติมต่อแหล่ง)
create table if not exists asset_search_sources (
  src       text primary key,
  doc_fn    text not null,
  label     text not null,
  enabled   boolean not null default true,
  last_refreshed_at timestamptz,
  last_count int
);
alter table asset_search_sources enable row level security;

-- ตัดขีด/ช่องว่าง/ตัวพิเศษ → เทียบรหัสได้ทุกรูปแบบ (PIX-33 = pix 33 = PIX33)
create or replace function asset_search_compact(s text) returns text
language sql immutable as $$ select regexp_replace(lower(coalesce(s, '')), '[^0-9a-z฀-๿]+', '', 'g') $$;

-- ── ตัวเติม: ไฟล์ในคลัง (assets) ──
create or replace function asset_search_docs_assets(p_ids text[]) returns setof asset_search_doc
language sql stable as $$
  with a as (
    select * from assets
    where status = 'active' and (p_ids is null or id::text = any(p_ids))
  ),
  tg as (
    select m.asset_id, array_agg(distinct t.name) names
    from asset_tag_map m join asset_tags t on t.id = m.tag_id
    where m.asset_id in (select id from a) group by 1
  ),
  us as (   -- รหัสสินค้าที่ไฟล์ผูกอยู่ (รูปสินค้า) + ชื่อ/สี SKU + รหัส SKU ลูกของ Parent (พิมพ์ SKU ลูกเจอแม่)
    select u.asset_id,
      array_agg(distinct u.record_label) filter (where u.record_label is not null) labels,
      string_agg(distinct concat_ws(' ', s.name_th, s.color, s.color_th, p.name_th, p.name_en), ' ') names,
      (array_agg(p.brand_id) filter (where p.brand_id is not null))[1] brand_id
    from asset_usages u
    left join skus_v2 s on u.module = 'product_sku' and s.id::text = u.record_id
    left join parent_skus_v2 p on p.id::text = case when u.module = 'parent_sku' then u.record_id else s.parent_sku_id::text end
    where u.module in ('product_sku', 'parent_sku') and u.asset_id in (select id from a)
    group by 1
  ),
  kids as (
    select u.asset_id, array_agg(distinct c.code) codes
    from asset_usages u join skus_v2 c on c.parent_sku_id::text = u.record_id and c.is_active is not false
    where u.module = 'parent_sku' and u.asset_id in (select id from a)
    group by 1
  )
  select 'assets', a.id::text,
    case when a.source_asset_id is not null then 'piece'
         when a.source = 'odoo_product' then 'product'
         else coalesce(a.source, 'upload') end,
    'asset',
    coalesce(nullif(a.title, ''), a.file_name),
    concat_ws(' · ', nullif(a.file_name, coalesce(nullif(a.title, ''), a.file_name)), a.print_type),
    concat_ws(' ', a.description, a.keywords, a.master_path, a.master_url, a.artwork_type,
      (select string_agg(v, ' ') from jsonb_array_elements_text(coalesce(a.artwork_types, '[]')) v),
      us.names),
    array(select distinct x from unnest(
      coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(a.parent_sku_codes, '[]')) v), '{}')
      || coalesce(us.labels, '{}') || coalesce(kids.codes, '{}')) x where x is not null and x <> ''),
    coalesce(tg.names, '{}'),
    a.r2_key,
    '/master/assets?asset=' || a.id,
    coalesce(a.brand_id, us.brand_id),
    a.asset_type,
    a.size_bytes,
    null,
    a.created_at
  from a
  left join tg on tg.asset_id = a.id
  left join us on us.asset_id = a.id
  left join kids on kids.asset_id = a.id
$$;

-- ── ตัวเติม: อัลบั้ม (อัลบั้มทั่วไป · SAMPLE Images · อัลบั้ม Contents) ──
create or replace function asset_search_docs_albums(p_ids text[]) returns setof asset_search_doc
language sql stable as $$
  select 'albums', c.id::text,
    case when ca.id is not null then 'content'
         when c.description like 'sample-images%' then 'sample'
         else 'album' end,
    case when ca.id is not null then 'content_album' else 'album' end,
    coalesce(nullif(c.display_name, ''), c.name),
    case when ca.id is not null then 'อัลบั้ม Contents' when c.description like 'sample-images%' then 'อัลบั้ม SAMPLE' else 'อัลบั้ม' end,
    concat_ws(' ', c.name, case when c.description like 'sample-images%' then null else c.description end, c.note,
      (select string_agg(v, ' ') from jsonb_array_elements_text(coalesce(c.keywords, '[]')) v),
      ca.caption_draft, ca.caption_drafts::text),
    array(select distinct x from unnest(
      coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(c.parent_sku_codes, '[]')) v), '{}')
      || coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(c.sku_codes, '[]')) v), '{}')
      || coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(ca.parent_sku_codes, '[]')) v), '{}')) x
      where x is not null and x <> ''),
    '{}'::text[],
    (select r2_key from assets where id = c.cover_asset_id),
    case when ca.id is not null then '/master/assets?source=contents&album=' || c.id else '/master/assets?collection=' || c.id end,
    ca.brand_id,
    'album',
    null::bigint,
    null,
    c.created_at
  from asset_collections c
  left join content_albums ca on ca.id = c.id and ca.trashed_at is null
  where c.deleted_at is null and (p_ids is null or c.id::text = any(p_ids))
$$;

-- ── ตัวเติม: โพสต์ Contents (หัวข้อ + แคปชั่น + รหัสสินค้า) ──
create or replace function asset_search_docs_posts(p_ids text[]) returns setof asset_search_doc
language sql stable as $$
  select 'posts', p.id::text, 'content', 'post',
    coalesce(nullif(p.title, ''), p.content_no, 'โพสต์'),
    concat_ws(' · ', 'โพสต์', p.content_no, p.post_type),
    concat_ws(' ', p.product_name, p.note, p.brief, p.goal,
      (select string_agg(concat_ws(' ', cp.caption, cp.hashtags), ' ') from erp_creative_content_captions cp where cp.content_id = p.id),
      ps.name_th, s.name_th),
    array(select x from unnest(array[p.content_no, ps.code, s.code]) x where x is not null and x <> ''),
    '{}'::text[],
    null,
    '/tasks/content-calendar?content=' || p.id,
    p.brand_id,
    'post',
    null::bigint,
    null,
    p.created_at
  from erp_creative_content p
  left join parent_skus_v2 ps on ps.id = p.parent_sku_id
  left join skus_v2 s on s.id = p.sku_id
  where p.is_active is not false and coalesce(p.is_template, false) = false
    and (p_ids is null or p.id::text = any(p_ids))
$$;

insert into asset_search_sources (src, doc_fn, label) values
  ('assets', 'asset_search_docs_assets', 'ไฟล์ในคลัง'),
  ('albums', 'asset_search_docs_albums', 'อัลบั้ม'),
  ('posts',  'asset_search_docs_posts',  'โพสต์ Contents')
on conflict (src) do update set doc_fn = excluded.doc_fn, label = excluded.label;

-- เขียนแถวเข้าดัชนี (ใช้ร่วมทุกแหล่ง) — p_ids null = สร้างใหม่ทั้งแหล่ง
create or replace function asset_search_apply(p_src text, p_ids text[]) returns int
language plpgsql security definer set search_path = public as $$
declare v_fn text; v_n int;
begin
  select doc_fn into v_fn from asset_search_sources where src = p_src and enabled;
  if v_fn is null then return 0; end if;
  if p_ids is null then delete from asset_search_index where src = p_src;
  else delete from asset_search_index where src = p_src and ref_id = any(p_ids); end if;
  execute format($f$
    insert into asset_search_index (src, ref_id, kind, ref_type, title, subtitle, body, codes, tags, thumb_key, link,
      brand_id, file_type, size_bytes, perm_key, ref_created_at, search_norm, codes_norm, indexed_at)
    select d.src, d.ref_id, d.kind, d.ref_type, d.title, d.subtitle, d.body, coalesce(d.codes, '{}'), coalesce(d.tags, '{}'),
      d.thumb_key, d.link, d.brand_id, d.file_type, d.size_bytes, d.perm_key, d.ref_created_at,
      lower(concat_ws(' ', d.title, d.subtitle, d.body, array_to_string(d.codes, ' '), array_to_string(d.tags, ' '),
        (select string_agg(asset_search_compact(c), ' ') from unnest(d.codes) c))),
      coalesce((select array_agg(distinct asset_search_compact(c)) from unnest(d.codes) c where asset_search_compact(c) <> ''), '{}'),
      now()
    from %I($1) d
    on conflict (src, ref_id) do nothing
  $f$, v_fn) using p_ids;
  get diagnostics v_n = row_count;
  if p_ids is null then
    update asset_search_sources set last_refreshed_at = now(), last_count = v_n where src = p_src;
  end if;
  return v_n;
end $$;

-- สร้างดัชนีใหม่ (ทั้งหมด หรือแหล่งเดียว) — ปุ่ม "สร้างดัชนีใหม่" เรียกตัวนี้
create or replace function asset_search_refresh(p_src text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; out jsonb := '{}'::jsonb;
begin
  for r in select src from asset_search_sources where enabled and (p_src is null or src = p_src) loop
    out := out || jsonb_build_object(r.src, asset_search_apply(r.src, null));
  end loop;
  return out;
end $$;

-- อัปเดตรายแถว (เรียกจาก trigger) — พังแล้วต้องไม่ทำให้การบันทึกต้นทางล้ม
create or replace function asset_search_touch(p_src text, p_ids text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_ids is null or cardinality(p_ids) = 0 then return; end if;
  perform asset_search_apply(p_src, p_ids);
exception when others then
  raise warning 'asset_search_touch(%): %', p_src, sqlerrm;
end $$;

revoke all on function asset_search_apply(text, text[]) from public, anon, authenticated;
revoke all on function asset_search_refresh(text) from public, anon, authenticated;
revoke all on function asset_search_touch(text, text[]) from public, anon, authenticated;

-- ── triggers ──
create or replace function asset_search_trg_assets() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform asset_search_touch('assets', array[coalesce(new.id, old.id)::text]);
  return null;
end $$;
drop trigger if exists asset_search_assets on assets;
create trigger asset_search_assets after insert or update or delete on assets
  for each row execute function asset_search_trg_assets();

create or replace function asset_search_trg_asset_child() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform asset_search_touch('assets', array[coalesce(new.asset_id, old.asset_id)::text]);
  return null;
end $$;
drop trigger if exists asset_search_tag_map on asset_tag_map;
create trigger asset_search_tag_map after insert or delete on asset_tag_map
  for each row execute function asset_search_trg_asset_child();
-- ผูก/เลิกผูกรูปกับสินค้า (เฉพาะ product_sku / parent_sku — store_listing ที่เขียนเป็นหมื่นแถวไม่ต้องแตะดัชนี)
drop trigger if exists asset_search_usages on asset_usages;
drop trigger if exists asset_search_usages_ins on asset_usages;
drop trigger if exists asset_search_usages_del on asset_usages;
create trigger asset_search_usages_ins after insert on asset_usages
  for each row when (new.module in ('product_sku', 'parent_sku'))
  execute function asset_search_trg_asset_child();
create trigger asset_search_usages_del after delete on asset_usages
  for each row when (old.module in ('product_sku', 'parent_sku'))
  execute function asset_search_trg_asset_child();

-- แท็กเปลี่ยนชื่อ → ไฟล์ทุกไฟล์ที่ติดแท็กนั้น
create or replace function asset_search_trg_tag_rename() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.name is distinct from old.name then
    perform asset_search_touch('assets', array(select asset_id::text from asset_tag_map where tag_id = new.id));
  end if;
  return null;
end $$;
drop trigger if exists asset_search_tags on asset_tags;
create trigger asset_search_tags after update on asset_tags
  for each row execute function asset_search_trg_tag_rename();

create or replace function asset_search_trg_albums() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform asset_search_touch('albums', array[coalesce(new.id, old.id)::text]);
  return null;
end $$;
drop trigger if exists asset_search_collections on asset_collections;
create trigger asset_search_collections after insert or update or delete on asset_collections
  for each row execute function asset_search_trg_albums();
drop trigger if exists asset_search_content_albums on content_albums;
create trigger asset_search_content_albums after insert or update or delete on content_albums
  for each row execute function asset_search_trg_albums();

create or replace function asset_search_trg_posts() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform asset_search_touch('posts', array[coalesce(new.id, old.id)::text]);
  return null;
end $$;
drop trigger if exists asset_search_posts on erp_creative_content;
create trigger asset_search_posts after insert or update or delete on erp_creative_content
  for each row execute function asset_search_trg_posts();

create or replace function asset_search_trg_captions() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform asset_search_touch('posts', array[coalesce(new.content_id, old.content_id)::text]);
  return null;
end $$;
drop trigger if exists asset_search_captions on erp_creative_content_captions;
create trigger asset_search_captions after insert or update or delete on erp_creative_content_captions
  for each row execute function asset_search_trg_captions();

-- ── ค้นหา (เรียกจาก lib/asset-search-server) ──
-- คืน { counts: {kind: n}, total, rows: [...] } · rows = ผู้สมัครเรียงหยาบ (รหัสตรงเป๊ะ → ขึ้นต้น → ใหม่สุด)
-- แล้วฝั่งโค้ดจัดอันดับละเอียดด้วยตัวกลาง lib/search-score
create or replace function asset_search_query(
  p_tokens text[], p_compact text, p_perms text[] default '{}',
  p_kind text default null, p_kinds text[] default null, p_file_type text default null, p_brand uuid default null,
  p_tag text default null, p_since timestamptz default null, p_min_size bigint default null,
  p_sort text default 'best', p_limit int default 60, p_offset int default 0, p_per_kind int default 0
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  with m as (
    select i.*,
      (case when p_compact <> '' and p_compact = any(i.codes_norm) then 3
            when p_compact <> '' and exists (select 1 from unnest(i.codes_norm) c where c like p_compact || '%') then 2
            when asset_search_compact(i.title) like p_compact || '%' then 1 else 0 end) rk
    from asset_search_index i
    where (i.perm_key is null or i.perm_key = any(p_perms))
      and (p_kinds is null or i.kind = any(p_kinds))
      and (p_file_type is null or i.file_type = p_file_type)
      and (p_brand is null or i.brand_id = p_brand)
      and (p_tag is null or p_tag = any(i.tags))
      and (p_since is null or i.ref_created_at >= p_since)
      and (p_min_size is null or i.size_bytes >= p_min_size)
      and not exists (select 1 from unnest(p_tokens) t where i.search_norm not like '%' || t || '%')
  ),
  f as (select * from m where p_kind is null or kind = p_kind),
  o as (
    select f.*, row_number() over (partition by kind order by
        case when p_sort = 'best' then rk end desc nulls last,
        case when p_sort = 'size' then size_bytes end desc nulls last,
        ref_created_at desc nulls last) kr,
      row_number() over (order by
        case when p_sort = 'best' then rk end desc nulls last,
        case when p_sort = 'size' then size_bytes end desc nulls last,
        ref_created_at desc nulls last) gr
    from f
  )
  select jsonb_build_object(
    'counts', coalesce((select jsonb_object_agg(kind, n) from (select kind, count(*) n from m group by kind) c), '{}'),
    'total', (select count(*) from f),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'src', src, 'ref_id', ref_id, 'kind', kind, 'ref_type', ref_type, 'title', title, 'subtitle', subtitle,
        'codes', codes, 'tags', tags, 'thumb_key', thumb_key, 'link', link, 'brand_id', brand_id,
        'file_type', file_type, 'size_bytes', size_bytes, 'created_at', ref_created_at, 'rank', rk,
        'snippet', left(body, 160)) order by gr)
      from o where case when p_per_kind > 0 then kr <= p_per_kind else gr > p_offset and gr <= p_offset + p_limit end), '[]')
  ) into v;
  return v;
end $$;
revoke all on function asset_search_query(text[], text, text[], text, text[], text, uuid, text, timestamptz, bigint, text, int, int, int) from public, anon, authenticated;

-- เติมครั้งแรก
select asset_search_refresh();
