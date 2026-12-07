-- สมุดบันทึก "ใช้วัสดุจริง" ของใบสั่งผลิต (สเปก BOM Enhancement §6 + ส่วน 2 §2 · เจ้าของเลือก 2026-12-07 "เอาตามตัวอย่าง + ข้อเสนอ 1-5")
-- 1 แถว = บันทึก 1 ครั้ง ของ ใบสั่งผลิต + วัสดุ · ชนิด issue เบิก / return คืน / reusable_scrap เศษใช้ต่อได้ / waste ของเสีย
-- กันนับซ้ำ: client_key unique (กดบันทึกซ้ำ / เน็ตหลุดส่งซ้ำ = ได้แถวเดียว) · ลบ = is_active false (กดย้อนกลับได้)
-- ปรับสต็อก (ข้อเสนอ 4): เบิก = out · คืน = in ผ่าน erp_stock_post_internal ตัวเดิม · ลบแถว = กลับรายการสต็อกให้เอง
-- ไม่แตะข้อมูลเดิม: เพิ่มตารางใหม่ + 2 ช่องใหม่ใน manufacturing_orders (ว่างไว้ก่อน) · เขียน/อ่านผ่าน /api/mo/[id]/usage (guardApi) เท่านั้น

create table if not exists public.mo_material_usage (
  id                uuid        primary key default gen_random_uuid(),
  mo_id             uuid        not null references public.manufacturing_orders(id),
  mo_no             text        not null,
  component_sku     text        not null,
  kind              text        not null check (kind in ('issue','return','reusable_scrap','waste')),
  qty               numeric     not null check (qty > 0),
  uom               text,
  lot_no            text,
  actual_width_cm   numeric     check (actual_width_cm is null or actual_width_cm > 0),
  note              text,
  client_key        text        not null,
  warehouse_id      uuid,
  stock_movement_id uuid,
  actor_user_id     uuid,
  actor_name        text,
  created_at        timestamptz not null default now(),
  is_active         boolean     not null default true,
  voided_at         timestamptz,
  voided_by         text,
  void_movement_id  uuid
);
create unique index if not exists mo_material_usage_client_key on public.mo_material_usage (client_key);
create index if not exists mo_material_usage_mo on public.mo_material_usage (mo_no) where is_active;
create index if not exists mo_material_usage_comp on public.mo_material_usage (component_sku, created_at desc) where is_active;

alter table public.mo_material_usage enable row level security;   -- ไม่มี policy = เฉพาะ service_role
revoke all on table public.mo_material_usage from anon, authenticated;
grant all on table public.mo_material_usage to service_role;
comment on table public.mo_material_usage is 'ใช้วัสดุจริงต่อใบสั่งผลิต (เบิก/คืน/เศษใช้ต่อได้/ของเสีย) — /api/mo/[id]/usage · ลบ = is_active false';

alter table public.manufacturing_orders add column if not exists cut_qty  numeric check (cut_qty  is null or cut_qty  >= 0);
alter table public.manufacturing_orders add column if not exists good_qty numeric check (good_qty is null or good_qty >= 0);
comment on column public.manufacturing_orders.cut_qty  is 'จำนวนที่ตัดจริง (แท็บใช้จริง)';
comment on column public.manufacturing_orders.good_qty is 'จำนวนดีจริง — ตัวหารของ ใช้จริงต่อใบ (แท็บใช้จริง)';

-- บันทึกหลายแถวในครั้งเดียว (ทั้งหมดหรือไม่มีเลย) · p_rows = [{component_sku, kind, qty, uom, lot_no, actual_width_cm, note, client_key, post_stock}]
create or replace function public.erp_mo_usage_post(p_mo_id uuid, p_rows jsonb, p_warehouse_id uuid, p_actor text, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_mo record; r jsonb; v_id uuid; v_sku uuid; v_mv uuid; v_kind text; v_qty numeric; v_new int := 0; v_dup int := 0; v_stock int := 0;
begin
  select * into v_mo from public.manufacturing_orders where id = p_mo_id for update;
  if not found then raise exception 'ไม่พบใบสั่งผลิต'; end if;
  for r in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
    v_kind := r->>'kind'; v_qty := (r->>'qty')::numeric;
    if coalesce(r->>'component_sku','') = '' then raise exception 'ไม่รู้ว่าเป็นวัสดุตัวไหน'; end if;
    if v_qty is null or v_qty <= 0 then raise exception 'จำนวนต้องมากกว่า 0'; end if;
    insert into public.mo_material_usage (mo_id, mo_no, component_sku, kind, qty, uom, lot_no, actual_width_cm, note, client_key, actor_user_id, actor_name)
    values (p_mo_id, v_mo.mo_no, r->>'component_sku', v_kind, v_qty, nullif(r->>'uom',''), nullif(r->>'lot_no',''),
            nullif(r->>'actual_width_cm','')::numeric, nullif(r->>'note',''), r->>'client_key', p_actor_id, p_actor)
    on conflict (client_key) do nothing
    returning id into v_id;
    if v_id is null then v_dup := v_dup + 1; continue; end if;
    v_new := v_new + 1;
    if coalesce((r->>'post_stock')::boolean, false) and p_warehouse_id is not null and v_kind in ('issue','return') then
      select id into v_sku from public.skus_v2 where code = r->>'component_sku' limit 1;
      if v_sku is not null then
        insert into public.erp_playground_stock_balances (product_id, warehouse_id, qty_on_hand, qty_reserved, last_movement_at, updated_at)
          values (v_sku, p_warehouse_id, 0, 0, now(), now()) on conflict (product_id, warehouse_id) do nothing;
        if v_kind = 'issue' then
          v_mv := erp_stock_post_internal('out', v_sku, null, p_warehouse_id, v_qty, 0, 'mo_usage_issue', p_mo_id, v_mo.mo_no, format('เบิกผลิต %s (บันทึกใช้จริง)', v_mo.mo_no), p_actor, null);
        else
          v_mv := erp_stock_post_internal('in', v_sku, p_warehouse_id, null, v_qty, 0, 'mo_usage_return', p_mo_id, v_mo.mo_no, format('คืนวัสดุจาก %s', v_mo.mo_no), p_actor, null);
        end if;
        update public.mo_material_usage set warehouse_id = p_warehouse_id, stock_movement_id = v_mv where id = v_id;
        v_stock := v_stock + 1;
        -- เบิกผ่านสต็อกแล้ว → ปิดปุ่มเบิกตามมาตรฐานแบบเดิม (กันตัดสต็อกซ้ำ)
        if v_kind = 'issue' and not coalesce(v_mo.materials_issued, false) then
          update public.manufacturing_orders set materials_issued = true, materials_issued_at = now(), updated_at = now() where id = p_mo_id;
          v_mo.materials_issued := true;
        end if;
      end if;
    end if;
  end loop;
  return jsonb_build_object('inserted', v_new, 'duplicates', v_dup, 'stock_posted', v_stock);
end; $$;

-- ลบ 1 แถว (เก็บไว้) + กลับรายการสต็อกถ้าเคยปรับ · p_restore = true → เปิดแถวกลับ (ปุ่มย้อนกลับ) + ปรับสต็อกใหม่
create or replace function public.erp_mo_usage_void(p_id uuid, p_actor text, p_restore boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u record; v_sku uuid; v_mv uuid;
begin
  select * into u from public.mo_material_usage where id = p_id for update;
  if not found then raise exception 'ไม่พบรายการนี้'; end if;
  if not p_restore then
    if not u.is_active then raise exception 'รายการนี้ถูกลบไปแล้ว'; end if;
    if u.stock_movement_id is not null then
      select id into v_sku from public.skus_v2 where code = u.component_sku limit 1;
      if v_sku is not null then
        if u.kind = 'issue' then
          v_mv := erp_stock_post_internal('in', v_sku, u.warehouse_id, null, u.qty, 0, 'mo_usage_void', u.mo_id, u.mo_no, format('ยกเลิกบันทึกเบิก %s', u.mo_no), p_actor, null);
        else
          v_mv := erp_stock_post_internal('out', v_sku, null, u.warehouse_id, u.qty, 0, 'mo_usage_void', u.mo_id, u.mo_no, format('ยกเลิกบันทึกคืน %s', u.mo_no), p_actor, null);
        end if;
      end if;
    end if;
    update public.mo_material_usage set is_active = false, voided_at = now(), voided_by = p_actor, void_movement_id = v_mv where id = p_id;
  else
    if u.is_active then raise exception 'รายการนี้ยังไม่ได้ถูกลบ'; end if;
    if u.void_movement_id is not null then
      select id into v_sku from public.skus_v2 where code = u.component_sku limit 1;
      if u.kind = 'issue' then
        v_mv := erp_stock_post_internal('out', v_sku, null, u.warehouse_id, u.qty, 0, 'mo_usage_issue', u.mo_id, u.mo_no, format('เบิกผลิต %s (ย้อนการลบ)', u.mo_no), p_actor, null);
      else
        v_mv := erp_stock_post_internal('in', v_sku, u.warehouse_id, null, u.qty, 0, 'mo_usage_return', u.mo_id, u.mo_no, format('คืนวัสดุจาก %s (ย้อนการลบ)', u.mo_no), p_actor, null);
      end if;
      update public.mo_material_usage set stock_movement_id = v_mv where id = p_id;
    end if;
    update public.mo_material_usage set is_active = true, voided_at = null, voided_by = null, void_movement_id = null where id = p_id;
  end if;
  return jsonb_build_object('id', p_id, 'active', p_restore);
end; $$;

revoke all on function public.erp_mo_usage_post(uuid, jsonb, uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.erp_mo_usage_void(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.erp_mo_usage_post(uuid, jsonb, uuid, text, uuid) to service_role;
grant execute on function public.erp_mo_usage_void(uuid, text, boolean) to service_role;
