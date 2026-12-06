-- 📥 ไฟล์จากลูกค้า (assets.source = 'customer_file') ในดัชนีค้นหารวม: kind = 'customer' + เห็นเฉพาะคนมีสิทธิ์ customer_files.view
create or replace function public.asset_search_docs_assets(p_ids text[])
 returns setof asset_search_doc
 language sql
 stable
as $function$
  with a as (
    select * from assets
    where status = 'active' and (p_ids is null or id::text = any(p_ids))
  ),
  tg as (
    select m.asset_id, array_agg(distinct t.name) names
    from asset_tag_map m join asset_tags t on t.id = m.tag_id
    where m.asset_id in (select id from a) group by 1
  ),
  us as (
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
         when a.source = 'customer_file' then 'customer'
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
    case when a.source = 'customer_file' then 'customer_files.view' end,
    a.created_at
  from a
  left join tg on tg.asset_id = a.id
  left join us on us.asset_id = a.id
  left join kids on kids.asset_id = a.id
$function$;
