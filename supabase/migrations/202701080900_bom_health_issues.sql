-- 🩺 ตรวจสุขภาพ BOM (/master/bom/health · เจ้าของเลือก 2026-12-07)
-- 1) view bom_health_issues = รายการปัญหาของสูตรที่ใช้งานอยู่ (อ่านอย่างเดียว ไม่แตะ bom_headers/bom_lines)
--    ต้องแก้ (error): จำนวน 0/ว่าง · จำนวนติดลบ · รหัสวัตถุดิบหาไม่เจอ · วัตถุดิบเลิกใช้แล้ว
--    ควรดู (warning): ค่าไม่ตรง SKU (หน่วย/หน้ากว้าง/ขนาดผืน/มาเป็น — กติกาเดียวกับ view bom_lines_sku_status)
--                     บรรทัดซ้ำเป๊ะ · สีในรุ่นยังไม่มีสูตร (พี่น้องในรุ่นเดียวกันมีสูตรแล้ว)
--    ป้าย/คำอธิบายภาษาคนอยู่ที่ lib/bom-health.ts (แก้ชนิดปัญหาที่นี่ ต้องแก้ที่นั่นด้วย)
-- 2) ตาราง bom_health_ignores = "ยกเว้น" ปัญหาที่ตั้งใจ (เช่น ซ้ำแต่ตั้งใจ) พร้อมเหตุผล
--    ลบแถว = เลิกยกเว้น (ย้อนกลับได้) · เขียน/ลบผ่าน API /api/bom/health เท่านั้น (ลง audit ทุกครั้ง)
--    เหตุผลที่ต้องเป็นตารางใหม่: ห้ามแตะ schema bom_lines (session หลักกำลังทำ Master/Child) และการยกเว้นต้องอยู่รอดแม้บรรทัดถูกบันทึกใหม่

create or replace view public.bom_health_issues with (security_invoker = true) as
-- เขียนแบบไม่มี CTE ที่ถูกอ้างซ้ำ → กรองด้วย bom_code / parent_id แล้ว Postgres ดันเงื่อนไขลงไปได้ (ป้ายในลิ้นชักรุ่นเร็ว)
select k.kind || ':' || b.line_id::text as issue_key, k.kind, k.severity, b.line_id, b.bom_code, b.bom_id, b.product_sku, b.product_name,
  b.parent_id, b.component_sku, b.component_name, b.qty, b.uom
from (
  select l.id as line_id, l.bom_code, h.id as bom_id, h.product_sku, h.product_name, p.parent_sku_id as parent_id,
    l.component_sku, l.component_name, l.qty, l.uom, s.id as sku_id, s.is_active as sku_active,
    row_number() over (partition by l.bom_code, l.component_sku, l.qty, coalesce(l.cut_width,0), coalesce(l.cut_length,0),
      coalesce(l.cut_block_code,''), coalesce(l.piece_name,''), coalesce(l.slot_code,''), coalesce(l.size_dim,'') order by l.sequence nulls last, l.id) as dup_rank
  from public.bom_lines l
  join public.bom_headers h on h.bom_code = l.bom_code and h.is_active is not false
  -- skus_v2.code is not unique (4 codes exist twice) -> pick ONE row per code, active first, or every line doubles
  left join lateral (select x.parent_sku_id from public.skus_v2 x where x.code = h.product_sku order by x.is_active desc nulls first, x.created_at limit 1) p on true
  left join lateral (select x.id, x.is_active from public.skus_v2 x where x.code = l.component_sku and coalesce(l.component_sku,'') <> '' order by x.is_active desc nulls first, x.created_at limit 1) s on true
  where l.is_active is not false
) b
cross join lateral (values
  ('qty_zero', 'error', coalesce(b.qty, 0) = 0),
  ('qty_negative', 'error', b.qty < 0),
  ('orphan', 'error', coalesce(b.component_sku,'') <> '' and b.sku_id is null),
  ('inactive', 'error', b.sku_id is not null and b.sku_active = false),
  ('duplicate', 'warning', coalesce(b.component_sku,'') <> '' and b.dup_rank > 1)
) k(kind, severity, hit)
where k.hit
union all
select 'drift:' || st.id::text, 'drift', 'warning', st.id, st.bom_code, h.id, h.product_sku, h.product_name, p.parent_sku_id,
  st.component_sku, st.component_name, l.qty, l.uom
from public.bom_lines_sku_status st
join public.bom_lines l on l.id = st.id
join public.bom_headers h on h.bom_code = st.bom_code and h.is_active is not false
left join lateral (select x.parent_sku_id from public.skus_v2 x where x.code = h.product_sku order by x.is_active desc nulls first, x.created_at limit 1) p on true
where st.drift
union all
select 'family_missing:' || c.code, 'family_missing', 'warning', null, null, null, c.code, c.name_th,
  c.parent_sku_id, null, null, null, null
from public.skus_v2 c
where c.is_active is not false and c.parent_sku_id is not null
  and not exists (select 1 from public.skus_v2 c3 where c3.code = c.code and c3.id < c.id and c3.is_active is not false)
  and not exists (select 1 from public.bom_headers h where h.product_sku = c.code and h.is_active is not false)
  and exists (select 1 from public.skus_v2 c2 join public.bom_headers h2 on h2.product_sku = c2.code and h2.is_active is not false
              where c2.parent_sku_id = c.parent_sku_id and c2.id <> c.id);

revoke all on public.bom_health_issues from anon;


create table if not exists public.bom_health_ignores (
  id uuid primary key default gen_random_uuid(),
  issue_key text not null unique,
  kind text not null,
  reason text not null check (length(trim(reason)) > 0),
  created_by uuid,
  created_by_name text,
  created_at timestamptz not null default now()
);
alter table public.bom_health_ignores enable row level security;
revoke all on public.bom_health_ignores from anon, authenticated;
