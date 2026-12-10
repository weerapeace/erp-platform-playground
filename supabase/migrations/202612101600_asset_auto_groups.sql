-- อัลบั้มอัตโนมัติในคลังไฟล์กลาง (/master/assets) — 2026-12-10
-- ทำไม: แถบซ้ายต้องโชว์จำนวนไฟล์ต่อกลุ่ม "ที่มาตอนอัป" (ส่วนแรกของ r2_key) และ "หน้าที่ใช้" (asset_usages.module)
--        ถ้านับในหน้าจอต้องดึงไฟล์ 13k+ มาทั้งหมด → นับที่ฐานข้อมูลแทน (อ่านอย่างเดียว ไม่แก้ข้อมูล)
-- ความปลอดภัย: SECURITY INVOKER (ไม่ข้าม RLS) · เรียกได้เฉพาะ service_role (API ฝั่งเซิร์ฟเวอร์ที่ผ่าน guardApi แล้ว)
-- ชื่อกลุ่ม/การรวมโฟลเดอร์อยู่ในทะเบียนโค้ด lib/asset-auto-groups.ts — ฟังก์ชันนี้คืนค่าดิบรายโฟลเดอร์/รายโมดูล

-- ดัชนีให้ตัวกรอง "ที่มาตอนอัป" ใช้ได้จริง (นิพจน์ต้องตรงกับในฟังก์ชันทุกตัวอักษร)
create index if not exists idx_assets_active_folder
  on public.assets ((split_part(coalesce(r2_key, ''), '/', 1)), created_at desc)
  where status = 'active';
-- ดัชนีให้ตัวกรอง "หน้าที่ใช้" เริ่มจากโมดูลได้ (โมดูลเล็ก ๆ ไม่ต้องไล่ทั้งตาราง)
create index if not exists idx_asset_usages_module_asset
  on public.asset_usages (module, asset_id);

-- 1) จำนวนต่อกลุ่ม: kind = folder | usage | unused
create or replace function public.erp_asset_auto_groups(p_source text default 'upload', p_hide_customer boolean default true)
returns table(kind text, key text, n bigint)
language sql stable security invoker set search_path = public as $$
  with a as (
    select x.id, split_part(coalesce(x.r2_key, ''), '/', 1) as folder
    from assets x
    where x.status = 'active'
      and (p_source = 'all' or x.source = p_source)
      and not (p_hide_customer and x.source = 'customer_file')
  )
  select 'folder'::text, a.folder, count(*)::bigint from a group by a.folder
  union all
  select 'usage'::text, u.module, count(distinct u.asset_id)::bigint from asset_usages u join a on a.id = u.asset_id group by u.module
  union all
  select 'unused'::text, ''::text, count(*)::bigint from a where not exists (select 1 from asset_usages u where u.asset_id = a.id)
$$;

-- 2) กลุ่มย่อยในกลุ่ม = ส่วนแรกของ record_label ก่อน " · " (เช่น "เว็บ Louis Montini · BBP03-01" → ร้าน)
create or replace function public.erp_asset_auto_subgroups(
  p_source text default 'upload', p_hide_customer boolean default true,
  p_folders text[] default null, p_modules text[] default null, p_limit int default 40)
returns table(label text, n bigint)
language sql stable security invoker set search_path = public as $$
  with a as (
    select x.id from assets x
    where x.status = 'active'
      and (p_source = 'all' or x.source = p_source)
      and not (p_hide_customer and x.source = 'customer_file')
      and (p_folders is null or split_part(coalesce(x.r2_key, ''), '/', 1) = any(p_folders))
  )
  select split_part(u.record_label, ' · ', 1) as label, count(distinct u.asset_id)::bigint as n
  from asset_usages u join a on a.id = u.asset_id
  where (p_modules is null or u.module = any(p_modules))
    and coalesce(u.record_label, '') <> ''
  group by 1
  order by 2 desc, 1
  limit greatest(1, least(coalesce(p_limit, 40), 200))
$$;

-- 3) รายการไฟล์ในกลุ่ม (คืน id + จำนวนทั้งหมด) — API ดึงแถวเต็มต่อเอง
create or replace function public.erp_asset_auto_list(
  p_source text default 'upload', p_hide_customer boolean default true,
  p_kind text default 'folder', p_folders text[] default null, p_modules text[] default null, p_sub text default null,
  p_type text default null, p_min_bytes bigint default null, p_size_desc boolean default false, p_tag_ids uuid[] default null,
  p_limit int default 60, p_offset int default 0)
returns table(id uuid, total bigint)
language sql stable security invoker set search_path = public as $$
  select a.id, count(*) over ()::bigint as total
  from assets a
  where a.status = 'active'
    and (p_source = 'all' or a.source = p_source)
    and not (p_hide_customer and a.source = 'customer_file')
    and (p_folders is null or split_part(coalesce(a.r2_key, ''), '/', 1) = any(p_folders))
    and (p_kind <> 'unused' or not exists (select 1 from asset_usages u where u.asset_id = a.id))
    and ((p_modules is null and p_sub is null) or exists (
      select 1 from asset_usages u
      where u.asset_id = a.id
        and (p_modules is null or u.module = any(p_modules))
        and (p_sub is null or split_part(coalesce(u.record_label, ''), ' · ', 1) = p_sub)))
    and (p_type is null or a.asset_type = p_type)
    and (p_min_bytes is null or a.size_bytes > p_min_bytes)
    and (p_tag_ids is null or exists (select 1 from asset_tag_map m where m.asset_id = a.id and m.tag_id = any(p_tag_ids)))
  order by case when p_size_desc then a.size_bytes end desc nulls last, a.created_at desc
  limit greatest(1, least(coalesce(p_limit, 60), 200)) offset greatest(0, coalesce(p_offset, 0))
$$;

revoke all on function public.erp_asset_auto_groups(text, boolean) from public, anon, authenticated;
revoke all on function public.erp_asset_auto_subgroups(text, boolean, text[], text[], int) from public, anon, authenticated;
revoke all on function public.erp_asset_auto_list(text, boolean, text, text[], text[], text, text, bigint, boolean, uuid[], int, int) from public, anon, authenticated;
grant execute on function public.erp_asset_auto_groups(text, boolean) to service_role;
grant execute on function public.erp_asset_auto_subgroups(text, boolean, text[], text[], int) to service_role;
grant execute on function public.erp_asset_auto_list(text, boolean, text, text[], text[], text, text, bigint, boolean, uuid[], int, int) to service_role;
