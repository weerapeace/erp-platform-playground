-- S0 นับสต๊อกแยกช่องเก็บ (สเปก stock-count-workflow · 2026-12-07)
-- 1) ผลนับ 1 บรรทัด = รอบนับ × สินค้า (หรือสินค้าใหม่ชั่วคราว) × ช่องเก็บ  → SKU เดียวนับได้หลายช่อง ไม่ทับกัน
--    location_code = รหัสช่องจากผังคลัง 3D (เช่น A-2F-A-03-2-1) · null = ยังไม่ระบุ / ยังไม่มีบนผัง
-- 2) สินค้าใหม่ที่ยังไม่มี SKU → erp_stock_count_new_items (รหัสชั่วคราว NEW-0001) ผูกผลนับไว้ก่อน แล้วค่อยเชื่อม SKU จริง
-- 3) กันกดซ้ำ/เน็ตส่งซ้ำ → erp_stock_count_ops จด client_key ที่ใช้แล้ว (ส่งซ้ำ = ได้ผลเดิม ไม่บวกยอดซ้ำ)
-- 4) ยืนยันปรับสต๊อก = รวมยอดทุกช่องของสินค้าเดียวกันก่อน (เดิมทีละบรรทัด → ช่องหลังทับช่องแรก)
-- ข้อมูลเดิม ณ วันทำ: รอบนับ 1 รอบ · 0 บรรทัด → ปลอดภัย

-- ── สินค้าใหม่ที่เจอตอนนับ (ยังไม่มี SKU) ──
CREATE SEQUENCE IF NOT EXISTS public.erp_stock_count_new_item_seq;
CREATE TABLE IF NOT EXISTS public.erp_stock_count_new_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  count_id uuid REFERENCES public.erp_stock_counts(id) ON DELETE SET NULL,
  temp_code text NOT NULL UNIQUE DEFAULT ('NEW-' || lpad(nextval('public.erp_stock_count_new_item_seq')::text, 4, '0')),
  name text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,      -- ข้อมูลขายที่กรอก (ตัวเลือก/สี/สีอะไหล่/ขนาด/หน่วย/ราคา/รายละเอียด)
  images jsonb NOT NULL DEFAULT '[]'::jsonb,    -- [{key, primary}] รูปที่ถ่าย (R2 key)
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','linked','cancelled')),
  linked_sku_id uuid,
  linked_at timestamptz,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_scni_count ON public.erp_stock_count_new_items (count_id);
CREATE INDEX IF NOT EXISTS idx_scni_status ON public.erp_stock_count_new_items (status) WHERE deleted_at IS NULL;
ALTER TABLE public.erp_stock_count_new_items ENABLE ROW LEVEL SECURITY;   -- อ่าน/เขียนผ่าน API (service role) เท่านั้น

-- ── บรรทัดผลนับ: เพิ่มช่องเก็บ / สินค้าใหม่ / คนนับ-เวลา / หมายเหตุ ──
ALTER TABLE public.erp_stock_count_lines
  ADD COLUMN IF NOT EXISTS location_code text,
  ADD COLUMN IF NOT EXISTS new_item_id uuid REFERENCES public.erp_stock_count_new_items(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS note text,
  ADD COLUMN IF NOT EXISTS counted_by text,
  ADD COLUMN IF NOT EXISTS counted_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

DO $$ BEGIN
  ALTER TABLE public.erp_stock_count_lines
    ADD CONSTRAINT erp_stock_count_lines_item_chk CHECK (product_id IS NOT NULL OR new_item_id IS NOT NULL);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 1 รอบ × 1 สินค้า × 1 ช่อง = 1 บรรทัดเท่านั้น
CREATE UNIQUE INDEX IF NOT EXISTS uq_scl_item_location ON public.erp_stock_count_lines
  (count_id, COALESCE(product_id, new_item_id), COALESCE(location_code, ''));
CREATE INDEX IF NOT EXISTS idx_scl_location ON public.erp_stock_count_lines (location_code) WHERE location_code IS NOT NULL;

-- ── กันส่งซ้ำ ──
CREATE TABLE IF NOT EXISTS public.erp_stock_count_ops (
  count_id uuid NOT NULL REFERENCES public.erp_stock_counts(id) ON DELETE CASCADE,
  client_key text NOT NULL,
  line_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (count_id, client_key)
);
ALTER TABLE public.erp_stock_count_ops ENABLE ROW LEVEL SECURITY;

-- ── บันทึกผลนับ 1 บรรทัด (ของกลางของหน้านับ / สแกน / ผังคลัง 3D) ──
-- p_mode 'set' = ตั้งยอดที่นับได้ (0 ได้) · 'add' = บวกเพิ่ม (สแกนซ้ำ +1)
-- มี p_client_key ที่เคยใช้แล้ว = คืนบรรทัดเดิม ไม่แตะยอด
-- บรรทัดตั้งต้นจากตอนเปิดรอบ (ไม่มีช่อง ยังไม่นับ) ถูก "จอง" มาใส่ช่องแรกที่นับ ไม่เกิดบรรทัดซ้ำ
CREATE OR REPLACE FUNCTION public.erp_stock_count_put_line(
  p_count_id uuid, p_product_id uuid, p_new_item_id uuid, p_location_code text,
  p_qty numeric, p_mode text DEFAULT 'set', p_client_key text DEFAULT NULL,
  p_actor text DEFAULT NULL, p_note text DEFAULT NULL
) RETURNS TABLE(line_id uuid, product_sku text, product_name text, location_code text, sys_qty numeric, cnt_qty numeric, replayed boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_c record; v_loc text; v_lid uuid; v_sku text; v_name text; v_sys numeric;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'counting' THEN RAISE EXCEPTION 'รอบนับ % ไม่ได้อยู่ระหว่างนับ แก้ไม่ได้', v_c.count_no; END IF;
  IF (p_product_id IS NULL) = (p_new_item_id IS NULL) THEN RAISE EXCEPTION 'ต้องระบุสินค้า 1 อย่าง (SKU หรือสินค้าใหม่)'; END IF;
  IF p_qty IS NULL OR p_qty < 0 THEN RAISE EXCEPTION 'จำนวนที่นับต้องเป็น 0 ขึ้นไป'; END IF;
  IF p_mode NOT IN ('set','add') THEN RAISE EXCEPTION 'mode ไม่ถูกต้อง'; END IF;
  v_loc := NULLIF(btrim(COALESCE(p_location_code, '')), '');

  -- ส่งซ้ำ → คืนผลเดิม
  IF p_client_key IS NOT NULL THEN
    SELECT o.line_id INTO v_lid FROM public.erp_stock_count_ops o WHERE o.count_id = p_count_id AND o.client_key = p_client_key;
    IF FOUND THEN
      RETURN QUERY SELECT l.id, l.product_sku, l.product_name, l.location_code, l.system_qty, l.counted_qty, true
        FROM public.erp_stock_count_lines l WHERE l.id = v_lid;
      RETURN;
    END IF;
  END IF;

  -- บรรทัดเดิมของ สินค้า × ช่อง นี้
  SELECT l.id INTO v_lid FROM public.erp_stock_count_lines l
   WHERE l.count_id = p_count_id
     AND COALESCE(l.product_id, l.new_item_id) = COALESCE(p_product_id, p_new_item_id)
     AND COALESCE(l.location_code, '') = COALESCE(v_loc, '')
   LIMIT 1;

  -- ยังไม่มี + นับแบบมีช่อง → จองบรรทัดตั้งต้น (ไม่มีช่อง + ยังไม่นับ) ถ้ามี
  IF v_lid IS NULL AND v_loc IS NOT NULL THEN
    SELECT l.id INTO v_lid FROM public.erp_stock_count_lines l
     WHERE l.count_id = p_count_id
       AND COALESCE(l.product_id, l.new_item_id) = COALESCE(p_product_id, p_new_item_id)
       AND l.location_code IS NULL AND l.counted_qty IS NULL
     LIMIT 1;
    IF v_lid IS NOT NULL THEN
      UPDATE public.erp_stock_count_lines SET location_code = v_loc WHERE id = v_lid;
    END IF;
  END IF;

  IF v_lid IS NULL THEN
    IF p_product_id IS NOT NULL THEN
      SELECT s.code, COALESCE(s.name_th, s.code) INTO v_sku, v_name FROM public.skus_v2 s WHERE s.id = p_product_id;
      IF v_sku IS NULL THEN RAISE EXCEPTION 'ไม่พบสินค้าในระบบ'; END IF;
      -- ยอดอ้างอิง = ยอดในระบบของคลังนี้ (ระดับ SKU×คลัง · บรรทัดอื่นของ SKU เดียวกันมีค่าเดียวกัน)
      SELECT l.system_qty INTO v_sys FROM public.erp_stock_count_lines l
       WHERE l.count_id = p_count_id AND l.product_id = p_product_id LIMIT 1;
      IF v_sys IS NULL THEN
        SELECT b.qty_on_hand INTO v_sys FROM public.erp_playground_stock_balances b
         WHERE b.product_id = p_product_id AND b.warehouse_id = v_c.warehouse_id;
      END IF;
    ELSE
      SELECT n.temp_code, COALESCE(n.name, n.temp_code) INTO v_sku, v_name
        FROM public.erp_stock_count_new_items n WHERE n.id = p_new_item_id AND n.deleted_at IS NULL;
      IF v_sku IS NULL THEN RAISE EXCEPTION 'ไม่พบสินค้าใหม่ (อาจถูกลบไปแล้ว)'; END IF;
    END IF;
    INSERT INTO public.erp_stock_count_lines
      (count_id, product_id, new_item_id, product_sku, product_name, location_code, system_qty, counted_qty, counted_by, counted_at, note, updated_at)
    VALUES (p_count_id, p_product_id, p_new_item_id, v_sku, v_name, v_loc, COALESCE(v_sys, 0), p_qty, p_actor, now(), p_note, now())
    RETURNING id INTO v_lid;
  ELSE
    UPDATE public.erp_stock_count_lines l SET
      counted_qty = CASE WHEN p_mode = 'add' THEN COALESCE(l.counted_qty, 0) + p_qty ELSE p_qty END,
      counted_by = COALESCE(p_actor, l.counted_by), counted_at = now(),
      note = COALESCE(p_note, l.note), updated_at = now()
    WHERE l.id = v_lid;
  END IF;

  IF p_client_key IS NOT NULL THEN
    INSERT INTO public.erp_stock_count_ops (count_id, client_key, line_id) VALUES (p_count_id, p_client_key, v_lid);
  END IF;

  RETURN QUERY SELECT l.id, l.product_sku, l.product_name, l.location_code, l.system_qty, l.counted_qty, false
    FROM public.erp_stock_count_lines l WHERE l.id = v_lid;
END; $function$;

-- ── สแกน: รับช่องเก็บ + client_key เพิ่ม (ค่าเดิมยังเรียกแบบเก่าได้) ──
DROP FUNCTION IF EXISTS public.erp_stock_count_scan(uuid, text);
CREATE OR REPLACE FUNCTION public.erp_stock_count_scan(
  p_count_id uuid, p_code text, p_location_code text DEFAULT NULL, p_client_key text DEFAULT NULL, p_actor text DEFAULT NULL
) RETURNS TABLE(found boolean, line_id uuid, product_sku text, product_name text, sys_qty numeric, cnt_qty numeric)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_sid uuid; r record;
BEGIN
  SELECT s.id INTO v_sid FROM public.skus_v2 s WHERE s.barcode = p_code OR s.code = p_code LIMIT 1;
  IF v_sid IS NULL THEN
    RETURN QUERY SELECT false, NULL::uuid, NULL::text, NULL::text, NULL::numeric, NULL::numeric; RETURN;
  END IF;
  SELECT * INTO r FROM public.erp_stock_count_put_line(p_count_id, v_sid, NULL, p_location_code, 1, 'add', p_client_key, p_actor, NULL);
  RETURN QUERY SELECT true, r.line_id, r.product_sku, r.product_name, r.sys_qty, r.cnt_qty;
END; $function$;

-- ── ยืนยันปรับสต๊อก: รวมทุกช่องของสินค้าเดียวกันก่อน · สินค้าใหม่ที่ยังไม่มี SKU ข้ามไว้ ──
CREATE OR REPLACE FUNCTION public.erp_stock_count_apply(p_count_id uuid, p_actor text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_c record; v_l record; v_n int := 0;
BEGIN
  SELECT * INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบรอบนับ'; END IF;
  IF v_c.status <> 'counting' THEN RAISE EXCEPTION 'รอบนับนี้ไม่ได้อยู่ระหว่างนับ (สถานะ %)', v_c.status; END IF;
  FOR v_l IN
    SELECT product_id, sum(counted_qty) AS total, max(system_qty) AS sys
      FROM public.erp_stock_count_lines
     WHERE count_id = p_count_id AND product_id IS NOT NULL AND counted_qty IS NOT NULL
     GROUP BY product_id
  LOOP
    IF v_l.total <> v_l.sys THEN
      PERFORM erp_stock_post_internal('adjust', v_l.product_id, v_c.warehouse_id, NULL, v_l.total, 0,
        'stock_count', p_count_id, v_c.count_no, format('ปรับตามนับ %s', v_c.count_no), p_actor, NULL);
      v_n := v_n + 1;
    END IF;
  END LOOP;
  UPDATE public.erp_stock_counts SET status='applied', applied_at=now(), updated_at=now() WHERE id = p_count_id;
  RETURN v_n;
END; $function$;

-- ── เชื่อมสินค้าใหม่กับ SKU จริง: ย้ายผลนับทุกช่องไปที่ SKU (ช่องที่ SKU นั้นนับไว้แล้ว = รวมยอด) ──
CREATE OR REPLACE FUNCTION public.erp_stock_count_link_new_item(p_new_item_id uuid, p_sku_id uuid, p_actor text DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_n record; v_sku record; v_l record; v_exist uuid; v_sys numeric; v_moved int := 0;
BEGIN
  SELECT * INTO v_n FROM public.erp_stock_count_new_items WHERE id = p_new_item_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบสินค้าใหม่'; END IF;
  IF v_n.status = 'linked' AND v_n.linked_sku_id = p_sku_id THEN RETURN 0; END IF;   -- กดซ้ำ
  IF v_n.status = 'linked' THEN RAISE EXCEPTION 'สินค้าใหม่ % เชื่อมกับ SKU อื่นไปแล้ว', v_n.temp_code; END IF;
  SELECT id, code, COALESCE(name_th, code) AS name INTO v_sku FROM public.skus_v2 WHERE id = p_sku_id;
  IF v_sku.id IS NULL THEN RAISE EXCEPTION 'ไม่พบ SKU'; END IF;

  FOR v_l IN
    SELECT l.*, c.warehouse_id, c.status AS cstatus FROM public.erp_stock_count_lines l
      JOIN public.erp_stock_counts c ON c.id = l.count_id
     WHERE l.new_item_id = p_new_item_id AND l.product_id IS NULL
  LOOP
    IF v_l.cstatus = 'applied' THEN CONTINUE; END IF;   -- รอบที่ปรับไปแล้ว ไม่ย้อนแตะ
    v_sys := NULL; v_exist := NULL;
    SELECT b.qty_on_hand INTO v_sys FROM public.erp_playground_stock_balances b
     WHERE b.product_id = p_sku_id AND b.warehouse_id = v_l.warehouse_id;
    SELECT l2.id INTO v_exist FROM public.erp_stock_count_lines l2
     WHERE l2.count_id = v_l.count_id AND l2.product_id = p_sku_id
       AND COALESCE(l2.location_code, '') = COALESCE(v_l.location_code, '') LIMIT 1;
    IF v_exist IS NOT NULL THEN
      UPDATE public.erp_stock_count_lines SET
        counted_qty = CASE WHEN counted_qty IS NULL AND v_l.counted_qty IS NULL THEN NULL
                           ELSE COALESCE(counted_qty, 0) + COALESCE(v_l.counted_qty, 0) END,
        note = concat_ws(E'\n', note, format('รวมจากสินค้าใหม่ %s', v_n.temp_code)), updated_at = now()
       WHERE id = v_exist;
      UPDATE public.erp_stock_count_ops SET line_id = v_exist WHERE line_id = v_l.id;
      DELETE FROM public.erp_stock_count_lines WHERE id = v_l.id;
    ELSE
      UPDATE public.erp_stock_count_lines SET
        product_id = p_sku_id, product_sku = v_sku.code, product_name = v_sku.name,
        system_qty = COALESCE(v_sys, 0), updated_at = now()
       WHERE id = v_l.id;   -- new_item_id เก็บไว้ = รู้ว่ามาจากสินค้าใหม่ตัวไหน
    END IF;
    v_moved := v_moved + 1;
  END LOOP;

  UPDATE public.erp_stock_count_new_items SET status = 'linked', linked_sku_id = p_sku_id, linked_at = now(), updated_at = now()
   WHERE id = p_new_item_id;
  RETURN v_moved;
END; $function$;

-- บรรทัดที่ย้ายไป SKU แล้วยังอ้าง new_item_id → ต้องไม่ชน unique (COALESCE(product_id, new_item_id) ใช้ product_id ก่อน) ✓

-- ── สิทธิ์: เรียกผ่าน API (service role) เท่านั้น ──
REVOKE ALL ON FUNCTION public.erp_stock_count_put_line(uuid, uuid, uuid, text, numeric, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_scan(uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_link_new_item(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_apply(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_put_line(uuid, uuid, uuid, text, numeric, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_scan(uuid, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_link_new_item(uuid, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_apply(uuid, text) TO service_role;
