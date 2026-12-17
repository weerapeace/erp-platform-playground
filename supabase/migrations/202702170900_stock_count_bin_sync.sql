-- ปิดรอบนับ → อัปเดต "ของในช่อง" (erp_wh_bin_items) ตามผลนับ อัตโนมัติ · ปรับกลับรอบ = คืนของในช่องแบบเดิม
--
-- ที่มา: ปิดรอบไม่เคยแตะ erp_wh_bin_items → ผังคลัง 3D / หน้า "ของอยู่ไหน" ไม่ตรงกับผลนับ (การนับรอบแรก = วางของลงช่องไปในตัว)
-- แผน (ช่องไหน · สินค้าอะไร · กี่ชิ้น) คำนวณฝั่งแอป (lib/stock-count-bins.ts — แปลงรหัสช่องด้วยผังจริง + หักของที่อยู่ในกล่องในช่องนั้น)
--   แล้วส่งเข้า erp_stock_count_apply(p_bins) → ทำในทรานแซกชันเดียวกับปรับยอด
-- กติกาต่อช่องในแผน (= ช่องที่นับในรอบนี้):
--   สินค้าที่นับได้ > 0 → ของวางตรงในช่อง = จำนวนนั้น (แถวเดิมแก้จำนวน · ไม่มี = เพิ่มแถว · แถวซ้ำของ SKU เดียวกัน = ลบแบบถังขยะ)
--   SKU ที่เคยอยู่ในช่องแต่รอบนี้ไม่เจอ / นับได้ 0 → ลบแบบถังขยะ (deleted_at)
--   ของที่ไม่มี SKU (พิมพ์ชื่อเอง) และของในกล่อง (erp_wh_boxes) ไม่แตะ
-- บันทึกสิ่งที่เปลี่ยนไว้ที่ erp_stock_counts.bin_sync (ไว้ปรับกลับ + สรุป "อัปเดตตำแหน่ง N ช่อง")
-- ไม่เปลี่ยนรูปตาราง erp_wh_bin_items (หน้าค้น/ผังอ่านได้เหมือนเดิม)

ALTER TABLE public.erp_stock_counts ADD COLUMN IF NOT EXISTS bin_sync jsonb;
COMMENT ON COLUMN public.erp_stock_counts.bin_sync IS 'ปิดรอบแล้วอัปเดตของในช่องอะไรบ้าง {bins, inserted, updated, removed, changes:[{op,id,old?,new?}]} — ใช้ปรับกลับ';

CREATE OR REPLACE FUNCTION public.erp_stock_count_sync_bins(p_bins jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_s jsonb; v_x jsonb; v_r record; v_want numeric; v_seen text[]; v_changes jsonb := '[]'::jsonb;
        v_rack uuid; v_item uuid; v_floor uuid; v_level int; v_binno int; v_spot_changed boolean;
        v_bins int := 0; v_ins int := 0; v_upd int := 0; v_del int := 0; v_id uuid; v_sku record;
BEGIN
  FOR v_s IN SELECT * FROM jsonb_array_elements(p_bins) LOOP
    v_floor := (v_s->>'floor_id')::uuid; v_rack := NULLIF(v_s->>'rack_id', '')::uuid; v_item := NULLIF(v_s->>'item_id', '')::uuid;
    v_level := (v_s->>'level')::int; v_binno := (v_s->>'bin')::int;
    CONTINUE WHEN v_floor IS NULL OR (v_rack IS NULL AND v_item IS NULL) OR v_level IS NULL OR v_binno IS NULL;
    v_seen := ARRAY[]::text[]; v_spot_changed := false;
    FOR v_r IN SELECT b.id, b.sku_id, b.qty FROM public.erp_wh_bin_items b
       WHERE b.deleted_at IS NULL AND b.sku_id IS NOT NULL AND b.level = v_level AND b.bin = v_binno
         AND (CASE WHEN v_rack IS NOT NULL THEN b.rack_id = v_rack ELSE b.rack_id IS NULL AND b.item_id = v_item END)
       ORDER BY b.created_at, b.id FOR UPDATE LOOP
      v_want := NULL;
      SELECT (x->>'qty')::numeric INTO v_want FROM jsonb_array_elements(COALESCE(v_s->'items', '[]'::jsonb)) x WHERE x->>'sku_id' = v_r.sku_id::text LIMIT 1;
      IF v_want IS NULL OR v_want <= 0 OR v_r.sku_id::text = ANY(v_seen) THEN
        UPDATE public.erp_wh_bin_items SET deleted_at = now(), updated_at = now() WHERE id = v_r.id;
        v_changes := v_changes || jsonb_build_object('op', 'delete', 'id', v_r.id, 'old', v_r.qty);
        v_del := v_del + 1; v_spot_changed := true;
      ELSE
        v_seen := v_seen || v_r.sku_id::text;
        IF v_r.qty <> v_want THEN
          UPDATE public.erp_wh_bin_items SET qty = v_want, updated_at = now() WHERE id = v_r.id;
          v_changes := v_changes || jsonb_build_object('op', 'update', 'id', v_r.id, 'old', v_r.qty, 'new', v_want);
          v_upd := v_upd + 1; v_spot_changed := true;
        END IF;
      END IF;
    END LOOP;
    FOR v_x IN SELECT * FROM jsonb_array_elements(COALESCE(v_s->'items', '[]'::jsonb)) LOOP
      CONTINUE WHEN (v_x->>'sku_id') IS NULL OR (v_x->>'sku_id') = ANY(v_seen) OR COALESCE((v_x->>'qty')::numeric, 0) <= 0;
      SELECT s.id, s.code, COALESCE(s.name_th, s.code) AS name, p.code AS parent_code INTO v_sku
        FROM public.skus_v2 s LEFT JOIN public.parent_skus_v2 p ON p.id = s.parent_sku_id WHERE s.id = (v_x->>'sku_id')::uuid;
      CONTINUE WHEN v_sku.id IS NULL;
      INSERT INTO public.erp_wh_bin_items (floor_id, rack_id, item_id, level, bin, sku_id, code, name, parent_code, qty, note)
        VALUES (v_floor, v_rack, CASE WHEN v_rack IS NULL THEN v_item ELSE NULL END, v_level, v_binno, v_sku.id, COALESCE(v_sku.code, ''), COALESCE(v_sku.name, ''), v_sku.parent_code, (v_x->>'qty')::numeric, '')
        RETURNING id INTO v_id;
      v_seen := v_seen || (v_x->>'sku_id');
      v_changes := v_changes || jsonb_build_object('op', 'insert', 'id', v_id, 'new', (v_x->>'qty')::numeric);
      v_ins := v_ins + 1; v_spot_changed := true;
    END LOOP;
    IF v_spot_changed THEN v_bins := v_bins + 1; END IF;
  END LOOP;
  RETURN jsonb_build_object('bins', v_bins, 'inserted', v_ins, 'updated', v_upd, 'removed', v_del, 'changes', v_changes, 'at', now());
END; $$;

CREATE OR REPLACE FUNCTION public.erp_stock_count_unsync_bins(p_sync jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_x jsonb; v_n int := 0;
BEGIN
  IF p_sync IS NULL OR p_sync ? 'reverted_at' THEN RETURN 0; END IF;
  FOR v_x IN SELECT * FROM jsonb_array_elements(COALESCE(p_sync->'changes', '[]'::jsonb)) LOOP
    IF v_x->>'op' = 'insert' THEN
      UPDATE public.erp_wh_bin_items SET deleted_at = now(), updated_at = now() WHERE id = (v_x->>'id')::uuid AND deleted_at IS NULL;
    ELSIF v_x->>'op' = 'update' THEN
      UPDATE public.erp_wh_bin_items SET qty = (v_x->>'old')::numeric, updated_at = now() WHERE id = (v_x->>'id')::uuid;
    ELSIF v_x->>'op' = 'delete' THEN
      UPDATE public.erp_wh_bin_items SET deleted_at = NULL, updated_at = now() WHERE id = (v_x->>'id')::uuid;
    END IF;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END; $$;

-- ปิดรอบ + ตำแหน่งของในช่อง = erp_stock_count_apply_bins (ตัวใหม่ · ไม่ลบ/เปลี่ยนรูปตัวเดิม)
--   erp_stock_count_apply(uuid, text) เดิม = เรียกตัวใหม่โดยไม่ส่งแผนช่อง (ผู้เรียกเดิมใช้ได้เหมือนเดิม)
CREATE OR REPLACE FUNCTION public.erp_stock_count_apply_bins(p_count_id uuid, p_actor text DEFAULT NULL::text, p_bins jsonb DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_c record; v_l record; v_n int := 0; v_before numeric; v_sum jsonb := '[]'::jsonb;
        v_phys numeric; v_valid boolean; v_adj boolean; v_scrap uuid; v_after numeric;
        v_target numeric; v_moved numeric; v_clamped boolean; v_bin jsonb;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'counting' THEN RAISE EXCEPTION 'รอบนับนี้ไม่ได้อยู่ระหว่างนับ (สถานะ %)', v_c.status; END IF;
  FOR v_l IN
    SELECT l.product_id, max(l.product_sku) AS sku, max(l.system_qty) AS sys,
           sum(COALESCE(l.counted_qty, 0)) AS shelf, sum(l.damaged_qty) AS dmg, sum(l.sample_qty) AS smp,
           max(r.status) AS rstatus, max(r.recount_qty) AS recount, max(r.first_qty) AS rfirst
      FROM public.erp_stock_count_lines l
      LEFT JOIN public.erp_stock_count_reviews r ON r.count_id = l.count_id AND r.product_id = l.product_id
     WHERE l.count_id = p_count_id AND l.product_id IS NOT NULL
       AND (l.counted_qty IS NOT NULL OR l.damaged_qty > 0 OR l.sample_qty > 0)
     GROUP BY l.product_id
  LOOP
    v_phys := v_l.shelf + v_l.dmg + v_l.smp;
    v_valid := v_l.rstatus IS NOT NULL AND v_l.rfirst = v_phys;
    CONTINUE WHEN v_valid AND v_l.rstatus = 'excluded';
    IF v_valid AND v_l.rstatus <> 'recount' AND v_l.recount IS NOT NULL THEN
      v_phys := v_l.recount + v_l.dmg + v_l.smp;
    END IF;

    SELECT qty_on_hand INTO v_before FROM public.erp_playground_stock_balances WHERE product_id = v_l.product_id AND warehouse_id = v_c.warehouse_id FOR UPDATE;
    v_before := COALESCE(v_before, 0);
    v_moved := v_before - v_l.sys;                 -- ขาย/รับ/โอน หลังจดยอดตอนนับ
    v_target := v_phys + v_moved;                  -- = ยอดปัจจุบัน + (นับได้ − ยอดตอนนับ)
    v_clamped := v_target < 0;                     -- ขายออกมากกว่าที่นับได้ (นับหลังขายแต่ยอดยังไม่ตัด) → ไม่ให้ติดลบ
    IF v_clamped THEN v_target := 0; END IF;
    v_adj := v_target <> v_before;
    CONTINUE WHEN NOT v_adj AND v_l.dmg = 0 AND v_l.smp = 0;

    IF v_adj THEN
      PERFORM erp_stock_post_internal('adjust', v_l.product_id, v_c.warehouse_id, NULL, v_target, 0,
        'stock_count', p_count_id, v_c.count_no,
        CASE WHEN v_moved <> 0 THEN format('ปรับตามนับ %s (เคลื่อนไหวระหว่างนับ %s)', v_c.count_no, v_moved) ELSE format('ปรับตามนับ %s', v_c.count_no) END,
        p_actor, NULL);
    END IF;
    IF v_l.dmg > 0 THEN
      IF v_scrap IS NULL THEN
        SELECT id INTO v_scrap FROM public.erp_playground_warehouses WHERE code = 'WH-SCRAP';
        IF v_scrap IS NULL THEN RAISE EXCEPTION 'ไม่พบคลังของเสีย (WH-SCRAP) — ตั้งคลังนี้ก่อนปิดรอบที่มีของเสีย'; END IF;
      END IF;
      PERFORM erp_stock_post_internal('transfer', v_l.product_id, v_scrap, v_c.warehouse_id, v_l.dmg, 0,
        'stock_count', p_count_id, v_c.count_no, format('ของเสียจากนับ %s', v_c.count_no), p_actor, NULL);
    END IF;
    IF v_l.smp > 0 THEN
      PERFORM erp_stock_post_internal('out', v_l.product_id, NULL, v_c.warehouse_id, v_l.smp, 0,
        'stock_count', p_count_id, v_c.count_no, format('ตัวอย่าง (รอบนับ %s)', v_c.count_no), p_actor, NULL);
    END IF;
    v_after := (CASE WHEN v_adj THEN v_target ELSE v_before END) - v_l.dmg - v_l.smp;
    v_sum := v_sum || jsonb_build_object('product_id', v_l.product_id, 'sku', v_l.sku, 'system', v_l.sys,
      'before', v_before, 'physical', v_phys, 'damaged', v_l.dmg, 'sample', v_l.smp, 'adjusted', v_adj, 'after', v_after,
      'moved', v_moved, 'applied', CASE WHEN v_adj THEN v_target - v_before ELSE 0 END, 'clamped', v_clamped);
    v_n := v_n + 1;
  END LOOP;
  -- ตำแหน่งของในช่อง (ผังคลัง 3D) ตามผลนับ — ในทรานแซกชันเดียวกับปรับยอด · รอบทดลองมาไม่ถึงตรงนี้ (trigger กันปิดรอบ)
  IF p_bins IS NOT NULL AND jsonb_typeof(p_bins) = 'array' AND jsonb_array_length(p_bins) > 0 THEN
    v_bin := public.erp_stock_count_sync_bins(p_bins);
  END IF;
  UPDATE public.erp_stock_counts SET status='applied', applied_at=now(), applied_by=p_actor, apply_summary=v_sum,
    bin_sync=v_bin, paused_at=NULL, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

CREATE OR REPLACE FUNCTION public.erp_stock_count_apply(p_count_id uuid, p_actor text DEFAULT NULL::text)
RETURNS integer LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT public.erp_stock_count_apply_bins(p_count_id, p_actor, NULL) $$;

CREATE OR REPLACE FUNCTION public.erp_stock_count_revert(p_count_id uuid, p_actor text DEFAULT NULL::text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_c record; v_x jsonb; v_now numeric; v_n int := 0; v_pid uuid; v_dmg numeric; v_smp numeric; v_phys numeric; v_scrap uuid; v_applied numeric;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'applied' THEN RAISE EXCEPTION 'รอบนี้ยังไม่ได้ปรับสต๊อก'; END IF;
  IF v_c.reverted_at IS NOT NULL THEN RAISE EXCEPTION 'รอบนี้ปรับกลับไปแล้ว'; END IF;
  IF v_c.apply_summary IS NULL THEN RAISE EXCEPTION 'รอบนี้ปรับก่อนมีระบบปรับกลับ — ปรับกลับอัตโนมัติไม่ได้ ให้เปิดรอบนับใหม่'; END IF;
  FOR v_x IN SELECT * FROM jsonb_array_elements(v_c.apply_summary) LOOP
    v_pid  := (v_x->>'product_id')::uuid;
    v_dmg  := COALESCE((v_x->>'damaged')::numeric, 0);
    v_smp  := COALESCE((v_x->>'sample')::numeric, 0);
    v_phys := COALESCE((v_x->>'physical')::numeric, (v_x->>'after')::numeric);
    IF v_smp > 0 THEN
      PERFORM erp_stock_post_internal('in', v_pid, v_c.warehouse_id, NULL, v_smp, 0,
        'stock_count_revert', p_count_id, v_c.count_no, format('ยกเลิกตัดตัวอย่าง (ปรับกลับรอบนับ %s)', v_c.count_no), p_actor, NULL);
    END IF;
    IF v_dmg > 0 THEN
      IF v_scrap IS NULL THEN SELECT id INTO v_scrap FROM public.erp_playground_warehouses WHERE code = 'WH-SCRAP'; END IF;
      IF v_scrap IS NULL THEN RAISE EXCEPTION 'ไม่พบคลังของเสีย (WH-SCRAP)'; END IF;
      PERFORM erp_stock_post_internal('transfer', v_pid, v_c.warehouse_id, v_scrap, v_dmg, 0,
        'stock_count_revert', p_count_id, v_c.count_no, format('โอนของเสียกลับ (ปรับกลับรอบนับ %s)', v_c.count_no), p_actor, NULL);
    END IF;
    IF COALESCE((v_x->>'adjusted')::boolean, true) THEN
      -- applied = ยอดที่ปรับไปจริง (รอบหลังแก้) · รอบเก่าไม่มี = สูตรเดิม (นับได้ − ยอดก่อนปรับ)
      v_applied := COALESCE((v_x->>'applied')::numeric, v_phys - (v_x->>'before')::numeric);
      SELECT qty_on_hand INTO v_now FROM public.erp_playground_stock_balances WHERE product_id = v_pid AND warehouse_id = v_c.warehouse_id;
      PERFORM erp_stock_post_internal('adjust', v_pid, v_c.warehouse_id, NULL,
        COALESCE(v_now, 0) - v_applied, 0,
        'stock_count_revert', p_count_id, v_c.count_no, format('ปรับกลับรอบนับ %s', v_c.count_no), p_actor, NULL);
    END IF;
    v_n := v_n + 1;
  END LOOP;
  -- คืนตำแหน่งของในช่องเป็นแบบก่อนปิดรอบ
  IF v_c.bin_sync IS NOT NULL THEN PERFORM public.erp_stock_count_unsync_bins(v_c.bin_sync); END IF;
  UPDATE public.erp_stock_counts SET reverted_at=now(), reverted_by=p_actor, updated_at=now(),
    bin_sync = CASE WHEN bin_sync IS NULL THEN NULL ELSE bin_sync || jsonb_build_object('reverted_at', now()) END WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

REVOKE ALL ON FUNCTION public.erp_stock_count_sync_bins(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_unsync_bins(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_apply_bins(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_apply_bins(uuid, text, jsonb) TO service_role;
