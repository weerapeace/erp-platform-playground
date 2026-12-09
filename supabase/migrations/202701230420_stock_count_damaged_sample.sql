-- นับสต๊อก: ของเสีย/ตัวอย่างตอนนับ + หมายเหตุ SKU + ขั้นนับซ้ำไม่บังคับ (สเปกหน้านับ A1 · A3 · B · เจ้าของตัดสิน 2026-12-09)
--
-- 1) ของเสีย/ตัวอย่าง (A3): นับจริง 100 = ช่องนับ 90 + ของเสีย 9 + ตัวอย่าง 1
--    ทำไมต้องเป็นคอลัมน์ในบรรทัดนับ: ต้องรู้ "ช่องไหน" เจอของเสีย/ตัวอย่างกี่ชิ้น และต้องเอาไปคิดผลต่าง + ตอนปิดรอบ
--    (ห้ามใส่ 100 ในช่องนับแล้วไปหักทีหลัง — สเปกสั่ง) · ค่าเริ่ม 0 = บรรทัดเดิมทั้งหมดเหมือนเดิม
--    ผลต่าง = (นับ + เสีย + ตัวอย่าง) − ยอดระบบ
--    ปิดรอบ (ใช้ทางปรับยอดเดิม erp_stock_post_internal ทั้งหมด ไม่มีทางปรับยอดใหม่):
--      ① ปรับยอดคลังเป็น "ยอดจริงทั้งหมด" (ถ้าต่างจากยอดระบบ) ② ของเสีย → โอน (transfer) เข้า WH-SCRAP
--      ③ ตัวอย่าง → ตัดจ่าย (out) หมายเหตุ "ตัวอย่าง" ในประวัติความเคลื่อนไหว
--    ปรับกลับทั้งรอบ: ย้อน ③ (รับคืน) → ② (โอนกลับจาก WH-SCRAP) → ① (ปรับสวนทาง) · รอบเก่าที่สรุปไม่มีค่าใหม่ = ทำแบบเดิม
-- 2) นับซ้ำไม่บังคับ (B): เกินเกณฑ์ = ป้ายเตือน + ปุ่มนับซ้ำในแถว · ปิดรอบไม่ต้องรอนับซ้ำ/อนุมัติแล้ว
--    ยอดนับซ้ำ = ยอดในช่อง (ของดี) แทนยอดนับแรก · ใช้เฉพาะเมื่อยอดรวมไม่เปลี่ยนหลังนับซ้ำ (ตรงกับ lib/stock-count-round reviewOf)
--    "ไม่ปรับ" (excluded) ยังใช้ได้ (ไม่บังคับ)
-- 3) หมายเหตุ SKU (A1): skus_v2.note — ช่องหมายเหตุหลายบรรทัดของหน้า SKU/ฟอร์มสินค้า (ยังไม่มีช่องนี้เลย · description เดิมคือรายละเอียดขาย คนละเรื่อง)
--    ลงทะเบียน field กลาง (erp_module_fields โมดูล skus-v2) · ซ่อนในตารางเป็นค่าเริ่ม แสดงในฟอร์ม

ALTER TABLE public.erp_stock_count_lines
  ADD COLUMN IF NOT EXISTS damaged_qty numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sample_qty  numeric NOT NULL DEFAULT 0;
DO $$ BEGIN
  ALTER TABLE public.erp_stock_count_lines ADD CONSTRAINT erp_stock_count_lines_damaged_sample_chk CHECK (damaged_qty >= 0 AND sample_qty >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
COMMENT ON COLUMN public.erp_stock_count_lines.damaged_qty IS 'ของเสียที่เจอในช่องนี้ (ไม่รวมใน counted_qty) → ปิดรอบโอนเข้า WH-SCRAP';
COMMENT ON COLUMN public.erp_stock_count_lines.sample_qty  IS 'ตัวอย่างที่เจอในช่องนี้ (ไม่รวมใน counted_qty) → ปิดรอบตัดจ่าย หมายเหตุ "ตัวอย่าง"';

ALTER TABLE public.skus_v2 ADD COLUMN IF NOT EXISTS note text;
COMMENT ON COLUMN public.skus_v2.note IS 'หมายเหตุ SKU (หลายบรรทัด · ภายใน) — สเปกหน้านับ A1';

INSERT INTO public.erp_module_fields
  (module_id, field_key, column_name, field_label, field_label_en, ui_field_type, data_type, source, group_key,
   is_visible, is_required, is_editable, is_filterable, is_sortable, is_searchable, show_in_form, form_column_span,
   is_bulk_editable, is_inline_editable, display_order, is_active, description)
SELECT m.id, 'note', 'note', 'หมายเหตุ', 'Note', 'textarea', 'text', 'physical', 'other',
   false, false, true, false, false, true, true, 2,
   false, false, 85, true, 'หมายเหตุ SKU หลายบรรทัด (ภายใน) — เพิ่มจากหน้านับสต๊อก 2026-12-09'
  FROM public.erp_modules m
 WHERE m.module_key = 'skus-v2'
   AND NOT EXISTS (SELECT 1 FROM public.erp_module_fields f WHERE f.module_id = m.id AND f.field_key = 'note');

-- ปิดรอบ: ปรับยอดตามนับ + ของเสียเข้า WH-SCRAP + ตัดจ่ายตัวอย่าง · เก็บสรุปต่อ SKU ไว้หน้าสรุป + ปรับกลับ
--   สรุป: { product_id, sku, system, before, physical, damaged, sample, adjusted, after }
--   after = ยอดคลังนี้หลังปิดรอบ (ไม่รวมของเสีย/ตัวอย่างที่ออกไปแล้ว)
CREATE OR REPLACE FUNCTION public.erp_stock_count_apply(p_count_id uuid, p_actor text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_c record; v_l record; v_n int := 0; v_before numeric; v_sum jsonb := '[]'::jsonb;
        v_phys numeric; v_valid boolean; v_adj boolean; v_scrap uuid; v_after numeric;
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
    v_valid := v_l.rstatus IS NOT NULL AND v_l.rfirst = v_phys;      -- นับเพิ่มหลังนับซ้ำ = ผลเดิมใช้ไม่ได้
    CONTINUE WHEN v_valid AND v_l.rstatus = 'excluded';
    IF v_valid AND v_l.rstatus <> 'recount' AND v_l.recount IS NOT NULL THEN
      v_phys := v_l.recount + v_l.dmg + v_l.smp;
    END IF;
    v_adj := v_phys <> v_l.sys;
    CONTINUE WHEN NOT v_adj AND v_l.dmg = 0 AND v_l.smp = 0;

    SELECT qty_on_hand INTO v_before FROM public.erp_playground_stock_balances WHERE product_id = v_l.product_id AND warehouse_id = v_c.warehouse_id;
    v_before := COALESCE(v_before, 0);
    IF v_adj THEN
      PERFORM erp_stock_post_internal('adjust', v_l.product_id, v_c.warehouse_id, NULL, v_phys, 0,
        'stock_count', p_count_id, v_c.count_no, format('ปรับตามนับ %s', v_c.count_no), p_actor, NULL);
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
    v_after := (CASE WHEN v_adj THEN v_phys ELSE v_before END) - v_l.dmg - v_l.smp;
    v_sum := v_sum || jsonb_build_object('product_id', v_l.product_id, 'sku', v_l.sku, 'system', v_l.sys,
      'before', v_before, 'physical', v_phys, 'damaged', v_l.dmg, 'sample', v_l.smp, 'adjusted', v_adj, 'after', v_after);
    v_n := v_n + 1;
  END LOOP;
  UPDATE public.erp_stock_counts SET status='applied', applied_at=now(), applied_by=p_actor, apply_summary=v_sum,
    paused_at=NULL, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

-- ปรับกลับทั้งรอบ — รายการสวนทาง (ไม่ลบประวัติ) · ยอดที่ขยับหลังปิดรอบ (รับของ/ขาย) ยังอยู่ครบ · ทำได้ครั้งเดียว
--   ย้อนตัวอย่าง (รับคืนเข้าคลัง) → ย้อนของเสีย (โอนกลับจาก WH-SCRAP) → ย้อนการปรับยอด (ยอดตอนนี้ − (physical − before))
--   สรุปรอบเก่า (ไม่มี physical/damaged/sample/adjusted) = physical = after · ปรับยอดแล้ว — ทำแบบเดิมทุกอย่าง
CREATE OR REPLACE FUNCTION public.erp_stock_count_revert(p_count_id uuid, p_actor text DEFAULT NULL::text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_c record; v_x jsonb; v_now numeric; v_n int := 0; v_pid uuid; v_dmg numeric; v_smp numeric; v_phys numeric; v_scrap uuid;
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
      SELECT qty_on_hand INTO v_now FROM public.erp_playground_stock_balances WHERE product_id = v_pid AND warehouse_id = v_c.warehouse_id;
      PERFORM erp_stock_post_internal('adjust', v_pid, v_c.warehouse_id, NULL,
        COALESCE(v_now, 0) - (v_phys - (v_x->>'before')::numeric), 0,
        'stock_count_revert', p_count_id, v_c.count_no, format('ปรับกลับรอบนับ %s', v_c.count_no), p_actor, NULL);
    END IF;
    v_n := v_n + 1;
  END LOOP;
  UPDATE public.erp_stock_counts SET reverted_at=now(), reverted_by=p_actor, updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

REVOKE ALL ON FUNCTION public.erp_stock_count_apply(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_revert(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_apply(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_revert(uuid, text) TO service_role;
