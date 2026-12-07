-- ขั้นตอนรอบนับ (สเปกหน้านับ ข้อ 2-6 + ภาคผนวก A · เจ้าของเลือก 2026-12-07)
--   A  พัก/นับต่อ: จำว่าพักเมื่อไร ใครพัก ช่องล่าสุด (ใช้ข้ามเครื่องได้ ไม่ใช่แค่เครื่องเดียว)
--   3  ผลต่าง: เกณฑ์ต่อรอบ (% และ ชิ้น) · 4 นับซ้ำ + อนุมัติ: ตาราง erp_stock_count_reviews (1 แถว = SKU ที่ต่างเกินเกณฑ์)
--   5  ปิดรอบเป็นขั้นตอน: ข้ามช่อง (พร้อมเหตุผล) · ปรับยอดใช้ยอดนับซ้ำ · เก็บสรุปไว้ "ปรับกลับ" ได้
--   2  สิทธิ์ใหม่ stock.count_approve (อนุมัติผลต่างเกินเกณฑ์) แยกจาก stock.adjust
-- แก้บั๊กเดิม: นับได้ 0 ชิ้น → erp_stock_post_internal ปฏิเสธ (qty ต้อง > 0) → กดปรับยอดพังทั้งรอบ
--   ตอนนี้ adjust (ตั้งยอดเป็นค่านี้) รับ 0 และติดลบได้ · in/out/transfer ยังต้อง > 0 เหมือนเดิม

-- 1) หัวรอบนับ
ALTER TABLE public.erp_stock_counts
  ADD COLUMN IF NOT EXISTS paused_at timestamptz,
  ADD COLUMN IF NOT EXISTS paused_by text,
  ADD COLUMN IF NOT EXISTS last_location text,
  ADD COLUMN IF NOT EXISTS variance_pct numeric NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS variance_abs numeric NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS skipped_locations jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS apply_summary jsonb,
  ADD COLUMN IF NOT EXISTS applied_by text,
  ADD COLUMN IF NOT EXISTS reverted_at timestamptz,
  ADD COLUMN IF NOT EXISTS reverted_by text,
  ADD COLUMN IF NOT EXISTS stale_notified_at timestamptz;

-- 2) SKU ที่ต่างเกินเกณฑ์: นับซ้ำ → อนุมัติ / ไม่ปรับ
CREATE TABLE IF NOT EXISTS public.erp_stock_count_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id uuid NOT NULL REFERENCES public.erp_stock_counts(id) ON DELETE CASCADE,
  product_id uuid NOT NULL,
  product_sku text,
  system_qty numeric NOT NULL DEFAULT 0,
  first_qty numeric NOT NULL DEFAULT 0,
  first_by text,
  recount_qty numeric,
  recount_by text,
  recount_at timestamptz,
  -- recount = รอนับซ้ำ · recounted = นับซ้ำแล้ว รออนุมัติ · approved = อนุมัติปรับ · excluded = ไม่ปรับ SKU นี้ (คงยอดระบบ)
  status text NOT NULL DEFAULT 'recount' CHECK (status IN ('recount','recounted','approved','excluded')),
  decided_by text,
  decided_at timestamptz,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (count_id, product_id)
);
CREATE INDEX IF NOT EXISTS erp_stock_count_reviews_count_idx ON public.erp_stock_count_reviews (count_id);
ALTER TABLE public.erp_stock_count_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_stock_count_reviews FROM anon, authenticated;
GRANT ALL ON public.erp_stock_count_reviews TO service_role;

-- 3) adjust รับ 0 / ติดลบได้ (ตั้งยอดเป็นค่านี้) — ส่วนอื่นเหมือนเดิมทุกบรรทัด
CREATE OR REPLACE FUNCTION public.erp_stock_post_internal(p_movement_type text, p_product_id uuid, p_to_warehouse_id uuid, p_from_warehouse_id uuid, p_qty numeric, p_unit_cost numeric DEFAULT 0, p_reference_type text DEFAULT NULL::text, p_reference_id uuid DEFAULT NULL::uuid, p_reference_label text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_actor text DEFAULT NULL::text, p_movement_date date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_prod record; v_from_code text; v_to_code text; v_num text; v_id uuid;
BEGIN
  IF p_qty IS NULL OR (p_movement_type <> 'adjust' AND p_qty <= 0) THEN RAISE EXCEPTION 'qty ต้อง > 0'; END IF;
  SELECT code AS sku, COALESCE(name_th, code) AS name INTO v_prod FROM public.skus_v2 WHERE id = p_product_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบสินค้า (skus_v2) %', p_product_id; END IF;
  IF p_from_warehouse_id IS NOT NULL THEN SELECT code INTO v_from_code FROM public.erp_playground_warehouses WHERE id = p_from_warehouse_id; END IF;
  IF p_to_warehouse_id   IS NOT NULL THEN SELECT code INTO v_to_code   FROM public.erp_playground_warehouses WHERE id = p_to_warehouse_id;   END IF;

  v_num := erp_next_number('sm');
  PERFORM erp_stock_apply_movement(p_movement_type, p_product_id, p_from_warehouse_id, p_to_warehouse_id, p_qty, COALESCE(p_unit_cost,0));

  INSERT INTO public.erp_playground_stock_movements
    (movement_number, movement_type, movement_date, product_id, product_sku, product_name,
     from_warehouse_id, from_warehouse_code, to_warehouse_id, to_warehouse_code,
     qty, unit_cost, total_cost, reference_type, reference_id, reference_label, performed_by, note)
  VALUES (v_num, p_movement_type, COALESCE(p_movement_date, current_date), p_product_id, v_prod.sku, v_prod.name,
     p_from_warehouse_id, v_from_code, p_to_warehouse_id, v_to_code,
     p_qty, COALESCE(p_unit_cost,0), p_qty*COALESCE(p_unit_cost,0),
     NULLIF(p_reference_type,''), p_reference_id, NULLIF(p_reference_label,''), p_actor, NULLIF(p_note,''))
  RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (action, entity_type, entity_id, metadata)
  VALUES (p_movement_type, 'erp_playground_stock_movement', v_id,
    jsonb_build_object('movement_number', v_num, 'product', v_prod.sku||' · '||v_prod.name, 'qty', p_qty,
      'from', v_from_code, 'to', v_to_code, 'actor', p_actor, 'reference', p_reference_label, 'system', true));
  RETURN v_id;
END;
$function$;

-- 4) ปรับยอดตามนับ — ใช้ยอดนับซ้ำ (ถ้ามี) · ข้าม SKU ที่ "ไม่ปรับ" · ยังมีตัวรอนับซ้ำ/รออนุมัติ = ไม่ให้ปรับ
--    เก็บสรุป (ยอดก่อน → หลัง ต่อ SKU) ไว้ทำหน้าสรุป + ปรับกลับ
CREATE OR REPLACE FUNCTION public.erp_stock_count_apply(p_count_id uuid, p_actor text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_c record; v_l record; v_n int := 0; v_open int; v_before numeric; v_sum jsonb := '[]'::jsonb;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'counting' THEN RAISE EXCEPTION 'รอบนับนี้ไม่ได้อยู่ระหว่างนับ (สถานะ %)', v_c.status; END IF;
  SELECT count(*) INTO v_open FROM public.erp_stock_count_reviews WHERE count_id = p_count_id AND status IN ('recount','recounted');
  IF v_open > 0 THEN RAISE EXCEPTION 'ยังมี % รายการที่ต่างเกินเกณฑ์ รอนับซ้ำหรือรออนุมัติ', v_open; END IF;
  FOR v_l IN
    SELECT l.product_id, max(l.product_sku) AS sku, sum(l.counted_qty) AS total, max(l.system_qty) AS sys,
           max(r.status) AS rstatus, max(r.recount_qty) AS recount
      FROM public.erp_stock_count_lines l
      LEFT JOIN public.erp_stock_count_reviews r ON r.count_id = l.count_id AND r.product_id = l.product_id
     WHERE l.count_id = p_count_id AND l.product_id IS NOT NULL AND l.counted_qty IS NOT NULL
     GROUP BY l.product_id
  LOOP
    CONTINUE WHEN v_l.rstatus = 'excluded';
    IF COALESCE(v_l.recount, v_l.total) <> v_l.sys THEN
      SELECT qty_on_hand INTO v_before FROM public.erp_playground_stock_balances WHERE product_id = v_l.product_id AND warehouse_id = v_c.warehouse_id;
      PERFORM erp_stock_post_internal('adjust', v_l.product_id, v_c.warehouse_id, NULL, COALESCE(v_l.recount, v_l.total), 0,
        'stock_count', p_count_id, v_c.count_no, format('ปรับตามนับ %s', v_c.count_no), p_actor, NULL);
      v_sum := v_sum || jsonb_build_object('product_id', v_l.product_id, 'sku', v_l.sku, 'system', v_l.sys,
        'before', COALESCE(v_before, 0), 'after', COALESCE(v_l.recount, v_l.total));
      v_n := v_n + 1;
    END IF;
  END LOOP;
  UPDATE public.erp_stock_counts SET status='applied', applied_at=now(), applied_by=p_actor, apply_summary=v_sum,
    paused_at=NULL, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

-- 5) ปรับกลับทั้งรอบ — สร้างรายการปรับสวนทาง (ไม่ลบประวัติ) · ยอดที่ขยับหลังปรับ (รับของ/ขาย) ยังอยู่ครบ
--    ยอดใหม่ = ยอดตอนนี้ − (หลังปรับ − ก่อนปรับ) · ทำได้ครั้งเดียวต่อรอบ
CREATE OR REPLACE FUNCTION public.erp_stock_count_revert(p_count_id uuid, p_actor text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_c record; v_x jsonb; v_now numeric; v_n int := 0;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'applied' THEN RAISE EXCEPTION 'รอบนี้ยังไม่ได้ปรับสต๊อก'; END IF;
  IF v_c.reverted_at IS NOT NULL THEN RAISE EXCEPTION 'รอบนี้ปรับกลับไปแล้ว'; END IF;
  IF v_c.apply_summary IS NULL THEN RAISE EXCEPTION 'รอบนี้ปรับก่อนมีระบบปรับกลับ — ปรับกลับอัตโนมัติไม่ได้ ให้เปิดรอบนับใหม่'; END IF;
  FOR v_x IN SELECT * FROM jsonb_array_elements(v_c.apply_summary) LOOP
    SELECT qty_on_hand INTO v_now FROM public.erp_playground_stock_balances
     WHERE product_id = (v_x->>'product_id')::uuid AND warehouse_id = v_c.warehouse_id;
    PERFORM erp_stock_post_internal('adjust', (v_x->>'product_id')::uuid, v_c.warehouse_id, NULL,
      COALESCE(v_now, 0) - ((v_x->>'after')::numeric - (v_x->>'before')::numeric), 0,
      'stock_count_revert', p_count_id, v_c.count_no, format('ปรับกลับรอบนับ %s', v_c.count_no), p_actor, NULL);
    v_n := v_n + 1;
  END LOOP;
  UPDATE public.erp_stock_counts SET reverted_at=now(), reverted_by=p_actor, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

REVOKE ALL ON FUNCTION public.erp_stock_count_apply(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_revert(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_apply(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_revert(uuid, text) TO service_role;

-- 6) สิทธิ์อนุมัติผลต่าง — ตั้งต้นให้ผู้จัดการ (แอดมินได้ทุกสิทธิ์อยู่แล้ว) · ติ๊กเพิ่มได้ที่ /admin/roles-permissions
INSERT INTO public.erp_permissions (key, label, category, description, is_dangerous, sort_order)
VALUES ('stock.count_approve', 'อนุมัติผลต่างนับสต๊อก', 'inventory', 'อนุมัติ/ไม่ปรับ รายการที่นับต่างจากยอดระบบเกินเกณฑ์ ก่อนปิดรอบนับ', true, 31)
ON CONFLICT (key) DO NOTHING;
INSERT INTO public.erp_role_permissions (role_key, permission_key)
SELECT 'manager', 'stock.count_approve' WHERE EXISTS (SELECT 1 FROM public.erp_roles WHERE key = 'manager')
ON CONFLICT DO NOTHING;
