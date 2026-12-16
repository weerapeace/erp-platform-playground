-- รอบนับ: แก้ "ของที่ขาย/เคลื่อนไหวระหว่างนับเด้งกลับ" + เปิดรอบ/ส่วนนับแบบ atomic
--
-- 1) ยอดระบบ ณ ตอนนับ (snapshot ต่อสินค้า)
--    เดิม system_qty = ยอดตอนเปิดรอบ แล้วตอนปิดรอบ "ทับ" ยอดคลังเป็นยอดที่นับได้ทั้งก้อน
--    → ระบบ 10 นับได้ 9 ระหว่างรอบขายไป 3 (เหลือ 7) ปิดรอบได้ 9 = ของ 3 ชิ้นเด้งกลับ
--    ใหม่: ครั้งแรกที่สินค้าตัวนั้นถูกนับในรอบ (ช่องไหนก็ได้) จดยอดในระบบตอนนั้นลง system_qty ทุกแถวของสินค้านั้น
--          (system_snap_at) · ปิดรอบ = ยอดปัจจุบัน + (นับได้ − ยอดตอนนับ) → ของที่ขาย/รับเข้าหลังนับยังอยู่ครบ
-- 2) erp_stock_count_apply ปรับตาม "ส่วนต่าง" + จด moved (เคลื่อนไหวระหว่างนับ) / applied ลง apply_summary
--    erp_stock_count_revert ย้อนตาม applied (รอบเก่าที่ไม่มี applied = สูตรเดิม)
-- 3) erp_stock_count_trial_convert: ถ่ายยอดใหม่เฉพาะสินค้าที่ยังไม่ได้นับ (ที่นับแล้วมียอดตอนนับอยู่แล้ว)
-- 4) erp_stock_count_open_kind: เปิดรอบ + ติดธงทดลองในทรานแซกชันเดียว (ไม่มีช่วงที่รอบทดลองเป็นรอบจริง)
-- 5) erp_stock_count_add_part / erp_stock_count_patch_part: เพิ่ม/แก้ "ส่วนนับ" ในฐานข้อมูลทีเดียว
--    (เดิมอ่าน parts → แก้ในแอป → เขียนทับ = สองคนกดพร้อมกัน ส่วนของอีกคนหาย · และเปิดรอบซ้อน 2 รอบในโซนเดียว)
-- ฟังก์ชันใหม่ทั้งหมด service_role เท่านั้น (revoke anon/authenticated)

ALTER TABLE public.erp_stock_count_lines ADD COLUMN IF NOT EXISTS system_snap_at timestamptz;
COMMENT ON COLUMN public.erp_stock_count_lines.system_snap_at IS 'เวลาที่จดยอดในระบบของสินค้านี้ (ตอนถูกนับครั้งแรกในรอบ) — null = ยังเป็นยอดตอนเปิดรอบ';

-- ── 1) จดยอดตอนนับ ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.erp_stock_count_lines_snap()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_st text; v_wh uuid; v_sys numeric; v_at timestamptz; v_bal numeric;
BEGIN
  IF NEW.product_id IS NULL OR NEW.system_snap_at IS NOT NULL THEN RETURN NEW; END IF;
  IF NEW.counted_qty IS NULL AND COALESCE(NEW.damaged_qty, 0) = 0 AND COALESCE(NEW.sample_qty, 0) = 0 THEN RETURN NEW; END IF;
  SELECT status, warehouse_id INTO v_st, v_wh FROM public.erp_stock_counts WHERE id = NEW.count_id;
  IF v_st IS DISTINCT FROM 'counting' THEN RETURN NEW; END IF;
  -- สินค้านี้ถูกนับในช่องอื่นแล้ว = ใช้ยอดที่จดไว้ (ยอดระบบต่อสินค้าต้องเท่ากันทุกแถว)
  SELECT l.system_qty, l.system_snap_at INTO v_sys, v_at FROM public.erp_stock_count_lines l
   WHERE l.count_id = NEW.count_id AND l.product_id = NEW.product_id AND l.system_snap_at IS NOT NULL AND l.id <> NEW.id LIMIT 1;
  IF v_at IS NOT NULL THEN NEW.system_qty := v_sys; NEW.system_snap_at := v_at; RETURN NEW; END IF;
  SELECT b.qty_on_hand INTO v_bal FROM public.erp_playground_stock_balances b WHERE b.product_id = NEW.product_id AND b.warehouse_id = v_wh;
  NEW.system_qty := COALESCE(v_bal, 0);
  NEW.system_snap_at := now();
  -- แถวอื่นของสินค้าเดียวกัน (ยังไม่นับ) ใช้ยอดเดียวกัน · อัปเดตแค่ system_qty → ไม่ปลุก trigger นี้ซ้ำ
  UPDATE public.erp_stock_count_lines SET system_qty = NEW.system_qty, system_snap_at = NEW.system_snap_at
   WHERE count_id = NEW.count_id AND product_id = NEW.product_id AND id <> NEW.id;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS erp_stock_count_lines_snap ON public.erp_stock_count_lines;
CREATE TRIGGER erp_stock_count_lines_snap
  BEFORE INSERT OR UPDATE OF counted_qty, damaged_qty, sample_qty ON public.erp_stock_count_lines
  FOR EACH ROW EXECUTE FUNCTION public.erp_stock_count_lines_snap();

-- ── 2) ปิดรอบตามส่วนต่าง ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.erp_stock_count_apply(p_count_id uuid, p_actor text DEFAULT NULL::text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_c record; v_l record; v_n int := 0; v_before numeric; v_sum jsonb := '[]'::jsonb;
        v_phys numeric; v_valid boolean; v_adj boolean; v_scrap uuid; v_after numeric;
        v_target numeric; v_moved numeric; v_clamped boolean;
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
  UPDATE public.erp_stock_counts SET status='applied', applied_at=now(), applied_by=p_actor, apply_summary=v_sum,
    paused_at=NULL, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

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
  UPDATE public.erp_stock_counts SET reverted_at=now(), reverted_by=p_actor, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

-- ── 3) เปลี่ยนรอบทดลองเป็นรอบจริง: ถ่ายยอดเฉพาะสินค้าที่ยังไม่ได้นับ ───────
CREATE OR REPLACE FUNCTION public.erp_stock_count_trial_convert(p_count_id uuid, p_to_real boolean, p_actor text DEFAULT NULL::text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_c record; v_n int := 0;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'counting' THEN RAISE EXCEPTION 'รอบ % ไม่ได้อยู่ระหว่างนับ เปลี่ยนไม่ได้', v_c.count_no; END IF;
  IF p_to_real THEN
    IF NOT v_c.is_trial THEN RAISE EXCEPTION 'รอบ % เป็นรอบจริงอยู่แล้ว', v_c.count_no; END IF;
    UPDATE public.erp_stock_count_lines l SET system_qty = COALESCE(b.qty_on_hand, 0), updated_at = now()
      FROM (SELECT l2.id, bb.qty_on_hand FROM public.erp_stock_count_lines l2
              LEFT JOIN public.erp_playground_stock_balances bb ON bb.product_id = l2.product_id AND bb.warehouse_id = v_c.warehouse_id
             WHERE l2.count_id = p_count_id AND l2.product_id IS NOT NULL AND l2.system_snap_at IS NULL) b
     WHERE l.id = b.id AND l.system_qty IS DISTINCT FROM COALESCE(b.qty_on_hand, 0);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    UPDATE public.erp_stock_counts SET is_trial = false, trial_converted_at = now(), trial_converted_by = p_actor, updated_at = now() WHERE id = p_count_id;
  ELSE
    IF v_c.is_trial THEN RAISE EXCEPTION 'รอบ % เป็นรอบทดลองอยู่แล้ว', v_c.count_no; END IF;
    UPDATE public.erp_stock_counts SET is_trial = true, trial_converted_at = NULL, trial_converted_by = NULL, updated_at = now() WHERE id = p_count_id;
  END IF;
  RETURN jsonb_build_object('refreshed', v_n);
END; $function$;

-- ── 4) เปิดรอบ + ชนิด (จริง/ทดลอง) ทีเดียว ─────────────────────
CREATE OR REPLACE FUNCTION public.erp_stock_count_open_kind(p_warehouse_id uuid, p_actor text DEFAULT NULL, p_trial boolean DEFAULT false)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid;
BEGIN
  v_id := public.erp_stock_count_open(p_warehouse_id, p_actor);
  IF p_trial THEN UPDATE public.erp_stock_counts SET is_trial = true WHERE id = v_id; END IF;
  RETURN v_id;
END; $$;

-- ── 5) ส่วนนับ: เพิ่ม / แก้ ในฐานข้อมูลทีเดียว ───────────────────
-- เพิ่มส่วนนับเข้ารอบที่กำลังนับของคลังนี้ (ชนิดเดียวกัน) · ไม่มี = เปิดรอบใหม่ · ล็อกต่อคลัง+ชนิด กันเปิดซ้อน 2 รอบ
CREATE OR REPLACE FUNCTION public.erp_stock_count_add_part(p_warehouse_id uuid, p_trial boolean, p_part jsonb, p_actor text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_id uuid; v_no text; v_opened boolean := false;
BEGIN
  IF p_warehouse_id IS NULL OR p_part IS NULL OR jsonb_typeof(p_part) <> 'object' OR NOT (p_part ? 'id') THEN RAISE EXCEPTION 'ข้อมูลส่วนนับไม่ครบ'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('erp_stock_count_scope:' || p_warehouse_id::text || ':' || COALESCE(p_trial, false)::text));
  SELECT id INTO v_id FROM public.erp_stock_counts
   WHERE warehouse_id = p_warehouse_id AND status = 'counting' AND is_trial = COALESCE(p_trial, false)
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF v_id IS NULL THEN
    v_id := public.erp_stock_count_open_kind(p_warehouse_id, p_actor, COALESCE(p_trial, false));
    v_opened := true;
  END IF;
  UPDATE public.erp_stock_counts SET parts = COALESCE(parts, '[]'::jsonb) || jsonb_build_array(p_part), updated_at = now()
   WHERE id = v_id RETURNING count_no INTO v_no;
  RETURN jsonb_build_object('id', v_id, 'count_no', v_no, 'opened', v_opened);
END; $$;

-- แก้ส่วนนับตัวเดียว (รวมเฉพาะช่องที่ส่งมา) · ส่วนอื่นในรอบไม่ถูกเขียนทับ
CREATE OR REPLACE FUNCTION public.erp_stock_count_patch_part(p_count_id uuid, p_part_id text, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_c record; v_parts jsonb; v_found boolean;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'counting' THEN RAISE EXCEPTION 'รอบนี้ไม่ได้อยู่ระหว่างนับแล้ว แก้ส่วนนับไม่ได้'; END IF;
  SELECT EXISTS (SELECT 1 FROM jsonb_array_elements(COALESCE(v_c.parts, '[]'::jsonb)) e WHERE e->>'id' = p_part_id) INTO v_found;
  IF NOT v_found THEN RAISE EXCEPTION 'ไม่พบส่วนนับ'; END IF;
  SELECT jsonb_agg(CASE WHEN e->>'id' = p_part_id THEN e || (p_patch - 'id') ELSE e END ORDER BY o)
    INTO v_parts FROM jsonb_array_elements(v_c.parts) WITH ORDINALITY AS t(e, o);
  UPDATE public.erp_stock_counts SET parts = v_parts, updated_at = now() WHERE id = p_count_id;
  RETURN v_parts;
END; $$;

REVOKE ALL ON FUNCTION public.erp_stock_count_lines_snap() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_open_kind(uuid, text, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_add_part(uuid, boolean, jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_patch_part(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_open_kind(uuid, text, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_add_part(uuid, boolean, jsonb, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_patch_part(uuid, text, jsonb) TO service_role;
