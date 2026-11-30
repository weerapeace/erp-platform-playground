-- 🧾 ใบขาย "ไม่ตัดสต๊อก" (2026-11-30 · เจ้าของอนุมัติ "อนุญาตแก้ฐานข้อมูลตามข้อ 1")
-- ใบกำกับภาษีของออเดอร์ออนไลน์ออกผ่านใบขาย แต่สต๊อกตัดที่ศูนย์ออเดอร์แล้ว
-- เดิม: ใบขายไม่มีคลัง → ขั้น "ยืนยัน" (reserve_stock) error → ค้างเป็นร่างที่มีเลขใบกำกับ
-- ใหม่: skip_stock = true → จอง/ตัด/คืนสต๊อก ข้ามใบนี้ (คืน 0) · ใบเดิมทั้งหมด false = ทำงานเหมือนเดิม

ALTER TABLE public.erp_playground_sales_orders
  ADD COLUMN IF NOT EXISTS skip_stock boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.erp_playground_sales_orders.skip_stock IS
  'true = ใบนี้ไม่จอง/ไม่ตัดสต๊อก (เช่น ใบกำกับของออเดอร์ออนไลน์ — ตัดสต๊อกที่ศูนย์ออเดอร์แล้ว)';

CREATE OR REPLACE FUNCTION public.erp_so_reserve_stock(p_so_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_so record; v_line record; v_count int := 0;
BEGIN
  SELECT * INTO v_so FROM public.erp_playground_sales_orders WHERE id = p_so_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบ SO'; END IF;
  IF v_so.skip_stock THEN RETURN 0; END IF;  -- ใบไม่ตัดสต๊อก
  IF v_so.from_warehouse_id IS NULL THEN
    RAISE EXCEPTION 'SO ไม่ได้ระบุคลังต้นทาง (from_warehouse) — แก้ที่ SO ก่อน reserve';
  END IF;
  IF v_so.stock_reserved THEN
    RETURN 0; -- กัน reserve ซ้ำ
  END IF;

  FOR v_line IN
    SELECT product_id, sum(qty) AS qty FROM public.erp_playground_so_lines
    WHERE so_id = p_so_id AND product_id IS NOT NULL
    GROUP BY product_id
  LOOP
    INSERT INTO public.erp_playground_stock_balances
      (product_id, warehouse_id, qty_on_hand, qty_reserved, last_movement_at, updated_at)
    VALUES (v_line.product_id, v_so.from_warehouse_id, 0, v_line.qty, now(), now())
    ON CONFLICT (product_id, warehouse_id) DO UPDATE SET
      qty_reserved = public.erp_playground_stock_balances.qty_reserved + v_line.qty,
      updated_at = now();
    v_count := v_count + 1;
  END LOOP;

  UPDATE public.erp_playground_sales_orders
    SET stock_reserved = true, updated_at = now()
    WHERE id = p_so_id;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.erp_so_ship_stock_out(p_so_id uuid, p_actor text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_so record; v_line record; v_count int := 0; v_num text;
BEGIN
  SELECT * INTO v_so FROM public.erp_playground_sales_orders WHERE id = p_so_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบ SO'; END IF;
  IF v_so.skip_stock THEN RETURN 0; END IF;  -- ใบไม่ตัดสต๊อก
  IF v_so.from_warehouse_id IS NULL THEN RAISE EXCEPTION 'SO ไม่ได้ระบุคลังต้นทาง — แก้ SO ก่อน ship'; END IF;
  IF v_so.stock_shipped THEN RETURN 0; END IF;

  IF v_so.stock_reserved THEN PERFORM erp_so_release_reservation(p_so_id); END IF;

  FOR v_line IN
    SELECT * FROM public.erp_playground_so_lines WHERE so_id = p_so_id AND product_id IS NOT NULL ORDER BY sort_order
  LOOP
    PERFORM erp_stock_apply_movement('out', v_line.product_id, v_so.from_warehouse_id, NULL, v_line.qty, 0);

    v_num := erp_next_number('sm');
    INSERT INTO public.erp_playground_stock_movements
      (movement_number, movement_type, movement_date,
       product_id, product_sku, product_name,
       from_warehouse_id, from_warehouse_code,
       qty, unit, unit_cost, total_cost,
       reference_type, reference_id, reference_label, performed_by, note)
    SELECT v_num, 'out', current_date,
           v_line.product_id, p.code, COALESCE(p.name_th, p.code),
           v_so.from_warehouse_id, v_so.from_warehouse_code,
           v_line.qty, v_line.unit, b.avg_cost, v_line.qty * COALESCE(b.avg_cost, 0),
           'erp_playground_so', p_so_id, v_so.so_number,
           p_actor, format('Auto OUT จาก SO %s', v_so.so_number)
    FROM public.skus_v2 p
    LEFT JOIN public.erp_playground_stock_balances b
      ON b.product_id = v_line.product_id AND b.warehouse_id = v_so.from_warehouse_id
    WHERE p.id = v_line.product_id;
    v_count := v_count + 1;
  END LOOP;

  UPDATE public.erp_playground_sales_orders SET stock_shipped = true, updated_at = now() WHERE id = p_so_id;
  RETURN v_count;
END;
$function$;

CREATE OR REPLACE FUNCTION public.erp_so_release_reservation(p_so_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_so record; v_line record; v_count int := 0;
BEGIN
  SELECT * INTO v_so FROM public.erp_playground_sales_orders WHERE id = p_so_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบ SO'; END IF;
  IF v_so.skip_stock THEN RETURN 0; END IF;  -- ใบไม่ตัดสต๊อก
  IF NOT v_so.stock_reserved THEN RETURN 0; END IF;
  IF v_so.from_warehouse_id IS NULL THEN RETURN 0; END IF;
  FOR v_line IN
    SELECT product_id, sum(qty) AS qty FROM public.erp_playground_so_lines
    WHERE so_id = p_so_id AND product_id IS NOT NULL GROUP BY product_id
  LOOP
    UPDATE public.erp_playground_stock_balances
      SET qty_reserved = GREATEST(0, qty_reserved - v_line.qty), updated_at = now()
      WHERE product_id = v_line.product_id AND warehouse_id = v_so.from_warehouse_id;
    v_count := v_count + 1;
  END LOOP;
  UPDATE public.erp_playground_sales_orders SET stock_reserved = false, updated_at = now() WHERE id = p_so_id;
  RETURN v_count;
END;
$function$;
