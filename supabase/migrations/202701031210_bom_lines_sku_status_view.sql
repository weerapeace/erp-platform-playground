-- 🔗 หน้ารวม "BOM ที่ต้องอัปเดต" (/master/bom/sku-sync) — บรรทัดสูตรที่รหัสหาไม่เจอ (orphan) หรือค่าไม่ตรง SKU (drift)
-- กติกาเดียวกับ lib/bom-sku-drift.ts skuDrift() — แก้ที่หนึ่ง ต้องแก้อีกที่ด้วย
create or replace function public.bom_uom_norm(u text) returns text language sql immutable set search_path = public as $$
  select case when lower(trim(coalesce(u,''))) in ('pcs.','pcs','units','unit') then 'ชิ้น'
              when lower(trim(coalesce(u,''))) in ('yard','yards','yd') then 'หลา'
              else trim(coalesce(u,'')) end $$;

create or replace view public.bom_lines_sku_status with (security_invoker = true) as
select l.id, l.bom_code, l.component_sku, l.component_name,
  s.id as sku_id, s.name_th as sku_name,
  (s.id is null) as orphan,
  (s.id is not null and (
    (coalesce(s.fabric_width_cm,0) > 0 and coalesce(l.face_width_cm,0) > 0 and l.face_width_cm <> s.fabric_width_cm
       and coalesce((l.sku_ack->>'face_width_cm')::numeric, -1) <> s.fabric_width_cm)
    or (coalesce(s.sheet_width_cm,0) > 0 and coalesce(l.sheet_width,0) > 0 and l.sheet_width <> s.sheet_width_cm
       and coalesce((l.sku_ack->>'sheet_width')::numeric, -1) <> s.sheet_width_cm)
    or (coalesce(s.sheet_length_cm,0) > 0 and coalesce(l.sheet_length,0) > 0 and l.sheet_length <> s.sheet_length_cm
       and coalesce((l.sku_ack->>'sheet_length')::numeric, -1) <> s.sheet_length_cm)
    or (coalesce(u.name,'') <> '' and coalesce(l.uom,'') <> '' and public.bom_uom_norm(l.uom) <> public.bom_uom_norm(u.name)
       and (l.sku_ack->>'uom') is distinct from u.name)
    or (s.supply_form is not null and l.supply_form is not null and l.supply_form <> s.supply_form
       and (l.sku_ack->>'supply_form') is distinct from s.supply_form)
  )) as drift
from public.bom_lines l
left join public.skus_v2 s on s.code = l.component_sku
left join public.uoms u on u.id = s.uom_id
where l.is_active is not false and coalesce(l.component_sku, '') <> '';

revoke all on public.bom_lines_sku_status from anon;
