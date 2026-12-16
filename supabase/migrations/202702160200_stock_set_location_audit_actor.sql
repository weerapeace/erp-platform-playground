-- ตั้งชั้นวาง (erp_playground_stock_set_location · 2026-12-16): ประวัติต้องรู้ "ใครทำ" จริง
--   actor_user_id = auth.uid() (เดิมว่าง · ชื่อมาจากคำขอ ปลอมได้) · metadata.changes ตามแบบกลาง (auditDiff: field/old/new)
--   ชื่อ p_actor ตอนนี้ API ใส่จาก session เอง (app/api/inventory/location) · เช็กสิทธิ์ stock.adjust เหมือนเดิม
CREATE OR REPLACE FUNCTION public.erp_playground_stock_set_location(p_product_id uuid, p_warehouse_id uuid, p_location_code text, p_actor text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_old text; v_new text; v_prod record;
BEGIN
  IF NOT erp_can('stock.adjust') THEN RAISE EXCEPTION 'ไม่มีสิทธิ์ตั้งชั้นวาง (stock.adjust)'; END IF;
  SELECT code AS sku, COALESCE(name_th, code) AS name INTO v_prod FROM public.skus_v2 WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบสินค้า (skus_v2)'; END IF;
  v_new := NULLIF(btrim(p_location_code), '');

  SELECT location_code INTO v_old FROM public.erp_playground_stock_balances
    WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id;

  INSERT INTO public.erp_playground_stock_balances (product_id, warehouse_id, qty_on_hand, qty_reserved, avg_cost, location_code, updated_at)
  VALUES (p_product_id, p_warehouse_id, 0, 0, 0, v_new, now())
  ON CONFLICT (product_id, warehouse_id)
  DO UPDATE SET location_code = v_new, updated_at = now();

  INSERT INTO public.audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
  VALUES (auth.uid(), 'set_location', 'erp_playground_stock_balance', p_product_id,
    jsonb_build_object('product', v_prod.sku||' · '||v_prod.name, 'record_label', v_prod.sku||' · '||v_prod.name, 'warehouse_id', p_warehouse_id,
      'old', v_old, 'new', v_new, 'actor', p_actor,
      'changes', CASE WHEN v_old IS NOT DISTINCT FROM v_new THEN '[]'::jsonb
                      ELSE jsonb_build_array(jsonb_build_object('field', 'location_code', 'old', v_old, 'new', v_new)) END));
END;
$function$;
REVOKE ALL ON FUNCTION public.erp_playground_stock_set_location(uuid, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.erp_playground_stock_set_location(uuid, uuid, text, text) TO authenticated, service_role;
