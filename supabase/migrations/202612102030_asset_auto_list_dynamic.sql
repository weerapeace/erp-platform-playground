-- อัลบั้มอัตโนมัติ: erp_asset_auto_list เดิม (sql + "p_x is null or ...") ได้แผนกลาง ๆ ตัวเดียว → กลุ่มย่อยร้านช้า 3.7 วิ
-- เปลี่ยนเป็น plpgsql ประกอบเงื่อนไขเฉพาะตัวกรองที่ใช้จริง (EXECUTE ... USING) → ฐานข้อมูลวางแผนตามค่าจริงทุกครั้ง (~0.15 วิ)
-- ลายเซ็น/ผลลัพธ์เหมือนเดิม · อ่านอย่างเดียว · security invoker · service_role เท่านั้น
create or replace function public.erp_asset_auto_list(
  p_source text default 'upload', p_hide_customer boolean default true,
  p_kind text default 'folder', p_folders text[] default null, p_modules text[] default null, p_sub text default null,
  p_type text default null, p_min_bytes bigint default null, p_size_desc boolean default false, p_tag_ids uuid[] default null,
  p_limit int default 60, p_offset int default 0)
returns table(id uuid, total bigint)
language plpgsql stable security invoker set search_path = public as $$
declare
  w text := 'a.status = ''active''';
  u text := '';
begin
  if coalesce(p_source, 'all') <> 'all' then w := w || ' and a.source = $1'; end if;
  if p_hide_customer then w := w || ' and a.source <> ''customer_file'''; end if;
  if p_folders is not null then w := w || ' and split_part(coalesce(a.r2_key, ''''), ''/'', 1) = any($2)'; end if;
  if p_kind = 'unused' then w := w || ' and not exists (select 1 from asset_usages x where x.asset_id = a.id)'; end if;
  if p_modules is not null or p_sub is not null then
    if p_modules is not null then u := u || ' and x.module = any($3)'; end if;
    if p_sub is not null then u := u || ' and split_part(coalesce(x.record_label, ''''), '' · '', 1) = $4'; end if;
    w := w || ' and exists (select 1 from asset_usages x where x.asset_id = a.id' || u || ')';
  end if;
  if p_type is not null then w := w || ' and a.asset_type = $5'; end if;
  if p_min_bytes is not null then w := w || ' and a.size_bytes > $6'; end if;
  if p_tag_ids is not null then w := w || ' and exists (select 1 from asset_tag_map m where m.asset_id = a.id and m.tag_id = any($7))'; end if;
  return query execute
    'select a.id, count(*) over ()::bigint from assets a where ' || w ||
    case when p_size_desc then ' order by a.size_bytes desc nulls last, a.created_at desc' else ' order by a.created_at desc' end ||
    ' limit $8 offset $9'
  using p_source, p_folders, p_modules, p_sub, p_type, p_min_bytes, p_tag_ids,
        greatest(1, least(coalesce(p_limit, 60), 200)), greatest(0, coalesce(p_offset, 0));
end
$$;

revoke all on function public.erp_asset_auto_list(text, boolean, text, text[], text[], text, text, bigint, boolean, uuid[], int, int) from public, anon, authenticated;
grant execute on function public.erp_asset_auto_list(text, boolean, text, text[], text[], text, text, bigint, boolean, uuid[], int, int) to service_role;
