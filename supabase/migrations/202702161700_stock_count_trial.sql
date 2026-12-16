-- โหมดทดลองนับ (เจ้าของเลือก 2026-12-16 ข้อ 1.1-1.3) — lib/stock-count-trial.ts
--
-- ทำไมต้องแก้ฐานข้อมูล:
--   1) is_trial  = ธงบนรอบนับเดิม (ไม่สร้างตาราง/ระบบนับใหม่) → นับ/สแกนได้จริงด้วยระบบเดิมทั้งหมด
--   2) trigger กันที่ฐานข้อมูล: รอบทดลองปรับสต๊อกจริงไม่ได้ ไม่ว่าจะเรียกปิดรอบจากทางไหน
--      (หน้านับ / API เก่าของ stock-sync / เรียก RPC ตรง) — erp_stock_count_apply โพสต์สต๊อกก่อนแล้วค่อยตั้งสถานะ applied
--      trigger ยกเลิกตอนตั้งสถานะ = ทั้งรายการย้อนกลับหมด (สต๊อกไม่ขยับ)
--   3) trial_log = ตัวนับเหตุการณ์ (สแกนติด/ไม่ติด · เลือกเอง · เข้าช่อง) สำหรับรายงานสุขภาพระบบ
--      เขียนผ่าน erp_stock_count_trial_log เท่านั้น (ล็อกแถว · บวกเลขในฐานข้อมูล กันหลายเครื่องส่งพร้อมกันแล้วทับกัน)
--   4) erp_stock_count_trial_convert = เปลี่ยนเป็นรอบจริง (ถ่ายยอดระบบใหม่ ณ ตอนเปลี่ยน) / กลับเป็นทดลอง — ทำได้เฉพาะรอบที่กำลังนับ
-- ไม่กระทบรอบเดิม: ค่าเริ่ม is_trial = false

ALTER TABLE public.erp_stock_counts
  ADD COLUMN IF NOT EXISTS is_trial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS trial_log jsonb,
  ADD COLUMN IF NOT EXISTS trial_converted_at timestamptz,
  ADD COLUMN IF NOT EXISTS trial_converted_by text;

CREATE INDEX IF NOT EXISTS erp_stock_counts_trial_idx ON public.erp_stock_counts (is_trial) WHERE is_trial;

-- ── กันรอบทดลองปรับสต๊อก + เปลี่ยนโหมดได้เฉพาะตอนกำลังนับ ──
CREATE OR REPLACE FUNCTION public.erp_stock_counts_trial_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.is_trial AND (NEW.status = 'applied' OR (NEW.applied_at IS NOT NULL AND OLD.applied_at IS NULL)) THEN
    RAISE EXCEPTION 'รอบ % เป็นรอบทดลอง ปรับสต๊อกจริงไม่ได้ — กด "เปลี่ยนเป็นรอบจริง" ก่อน', NEW.count_no;
  END IF;
  IF NEW.is_trial IS DISTINCT FROM OLD.is_trial AND OLD.status <> 'counting' THEN
    RAISE EXCEPTION 'เปลี่ยนรอบทดลอง/รอบจริงได้เฉพาะรอบที่กำลังนับ';
  END IF;
  RETURN NEW;
END; $$;

DROP TRIGGER IF EXISTS erp_stock_counts_trial_guard ON public.erp_stock_counts;
CREATE TRIGGER erp_stock_counts_trial_guard BEFORE UPDATE ON public.erp_stock_counts
  FOR EACH ROW EXECUTE FUNCTION public.erp_stock_counts_trial_guard();

-- ── บันทึกเหตุการณ์รอบทดลอง (หน้าจอส่งเป็นชุด) ──
--   p_events = [{k: scan_ok|scan_miss|pick|bin, code?, loc?, at?}] สูงสุด 200 ต่อครั้ง
--   รอบที่ไม่ใช่ทดลอง/ไม่ได้กำลังนับ = ไม่บันทึก คืน false (ไม่ error — หน้าจอส่งแบบไม่รอผล)
CREATE OR REPLACE FUNCTION public.erp_stock_count_trial_log(p_count_id uuid, p_events jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_c record; v_log jsonb; e jsonb; k text; v_ts timestamptz; v_hit jsonb; v_list text;
BEGIN
  SELECT id, is_trial, status, trial_log INTO v_c FROM public.erp_stock_counts WHERE id = p_count_id FOR UPDATE;
  IF NOT FOUND OR NOT v_c.is_trial OR v_c.status <> 'counting' THEN RETURN false; END IF;
  IF p_events IS NULL OR jsonb_typeof(p_events) <> 'array' THEN RETURN true; END IF;
  v_log := COALESCE(v_c.trial_log, '{}'::jsonb);

  FOR e IN SELECT x FROM jsonb_array_elements(p_events) WITH ORDINALITY AS t(x, i) WHERE i <= 200 LOOP
    k := e->>'k';
    IF k NOT IN ('scan_ok', 'scan_miss', 'pick', 'bin') THEN CONTINUE; END IF;
    BEGIN v_ts := (e->>'at')::timestamptz; EXCEPTION WHEN others THEN v_ts := NULL; END;
    IF v_ts IS NULL OR v_ts > now() + interval '5 minutes' OR v_ts < now() - interval '2 days' THEN v_ts := now(); END IF;
    v_hit := jsonb_build_object('code', left(NULLIF(btrim(COALESCE(e->>'code', '')), ''), 80),
                                'loc', left(NULLIF(btrim(COALESCE(e->>'loc', '')), ''), 80), 'at', v_ts);

    IF k = 'bin' THEN
      IF jsonb_array_length(COALESCE(v_log->'bins', '[]'::jsonb)) < 3000 THEN
        v_log := jsonb_set(v_log, '{bins}', COALESCE(v_log->'bins', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('loc', v_hit->'loc', 'at', v_ts)));
      END IF;
    ELSE
      v_log := jsonb_set(v_log, ARRAY[k], to_jsonb(COALESCE((v_log->>k)::int, 0) + 1));
      IF k IN ('scan_miss', 'pick') THEN
        v_list := k || '_list';
        IF jsonb_array_length(COALESCE(v_log->v_list, '[]'::jsonb)) < 500 THEN
          v_log := jsonb_set(v_log, ARRAY[v_list], COALESCE(v_log->v_list, '[]'::jsonb) || jsonb_build_array(v_hit));
        END IF;
      END IF;
    END IF;
    IF v_log->>'first_at' IS NULL OR (v_log->>'first_at')::timestamptz > v_ts THEN v_log := jsonb_set(v_log, '{first_at}', to_jsonb(v_ts)); END IF;
    IF v_log->>'last_at' IS NULL OR (v_log->>'last_at')::timestamptz < v_ts THEN v_log := jsonb_set(v_log, '{last_at}', to_jsonb(v_ts)); END IF;
  END LOOP;

  UPDATE public.erp_stock_counts SET trial_log = v_log WHERE id = p_count_id;
  RETURN true;
END; $$;

-- ── เปลี่ยนเป็นรอบจริง / กลับเป็นทดลอง ──
--   เป็นรอบจริง: ยอดระบบของทุกบรรทัด SKU ถ่ายใหม่จากยอดคงเหลือตอนนี้ (รอบทดลองอาจเปิดมาหลายวัน) · ยอดที่นับไว้คงเดิม
--   กลับเป็นทดลอง: ทำได้ตราบใดที่ยังไม่ปิดรอบ (ยอดระบบที่ถ่ายใหม่คงไว้)
CREATE OR REPLACE FUNCTION public.erp_stock_count_trial_convert(p_count_id uuid, p_to_real boolean, p_actor text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
             WHERE l2.count_id = p_count_id AND l2.product_id IS NOT NULL) b
     WHERE l.id = b.id AND l.system_qty IS DISTINCT FROM COALESCE(b.qty_on_hand, 0);
    GET DIAGNOSTICS v_n = ROW_COUNT;
    UPDATE public.erp_stock_counts SET is_trial = false, trial_converted_at = now(), trial_converted_by = p_actor, updated_at = now() WHERE id = p_count_id;
  ELSE
    IF v_c.is_trial THEN RAISE EXCEPTION 'รอบ % เป็นรอบทดลองอยู่แล้ว', v_c.count_no; END IF;
    UPDATE public.erp_stock_counts SET is_trial = true, trial_converted_at = NULL, trial_converted_by = NULL, updated_at = now() WHERE id = p_count_id;
  END IF;
  RETURN jsonb_build_object('refreshed', v_n);
END; $$;

REVOKE ALL ON FUNCTION public.erp_stock_count_trial_log(uuid, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_count_trial_convert(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.erp_stock_counts_trial_guard() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_trial_log(uuid, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.erp_stock_count_trial_convert(uuid, boolean, text) TO service_role;
