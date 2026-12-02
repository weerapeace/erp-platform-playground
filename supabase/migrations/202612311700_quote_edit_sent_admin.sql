-- แก้ใบเสนอราคาที่ "ส่งแล้ว / ตอบรับแล้ว" ได้ เฉพาะคนที่มีสิทธิ์ qt.edit_sent (เริ่มต้น = แอดมินเท่านั้น · เจ้าของขอ 2026-12-02)
--   ใบร่าง = เหมือนเดิม (qt.edit) · ใบแปลงเป็นใบสั่งขายแล้ว / ปฏิเสธ / ยกเลิก / หมดอายุ = ห้ามแก้
--   ยอดรวมคำนวณใหม่ผ่าน erp_quote_compute_totals (ของกลาง) เหมือนเดิม · ประวัติค่าเก่า→ใหม่ จดที่ API (auditChangeMeta)
INSERT INTO public.erp_permissions (key, label, category, description, is_dangerous, sort_order)
VALUES ('qt.edit_sent', 'แก้ Quotation ที่ส่งแล้ว', 'qt',
        'แก้ใบเสนอราคาที่ส่งลูกค้า/ตอบรับแล้ว (ยังไม่แปลงเป็นใบสั่งขาย) — ยอดคำนวณใหม่ + บันทึกประวัติ', true, 35)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.erp_role_permissions (role_key, permission_key)
VALUES ('admin', 'qt.edit_sent')
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.erp_playground_quote_update(p_id uuid, p_header jsonb, p_lines jsonb, p_actor text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_status text; v_idx int := 0; v_line jsonb; v_cust record;
BEGIN
  SELECT NULL::text AS name, NULL::text AS code INTO v_cust;   -- กันเคสไม่ได้เลือกลูกค้าจากทะเบียน (พิมพ์ชื่อเอง) → v_cust ต้องถูก assign เสมอ
  SELECT status INTO v_status FROM public.erp_playground_quotations WHERE id = p_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'ไม่พบใบเสนอราคา'; END IF;
  IF v_status = 'draft' THEN
    IF NOT erp_can('qt.edit') THEN RAISE EXCEPTION 'ไม่มีสิทธิ์ (qt.edit)'; END IF;
  ELSIF v_status IN ('sent', 'accepted') THEN
    IF NOT erp_can('qt.edit_sent') THEN RAISE EXCEPTION 'ใบนี้ส่งลูกค้าแล้ว — แก้ได้เฉพาะแอดมิน (สิทธิ์ qt.edit_sent)'; END IF;
  ELSE
    RAISE EXCEPTION 'ใบสถานะนี้แก้ไม่ได้ (ปัจจุบัน: %) — ใบที่แปลงเป็นใบสั่งขาย/ปิดแล้ว ให้คัดลอกเป็นใบใหม่', v_status;
  END IF;
  IF p_header IS NOT NULL THEN
    IF p_header ? 'customer_id' AND NULLIF(p_header->>'customer_id','') IS NOT NULL THEN
      SELECT name, code INTO v_cust FROM public.erp_playground_customers WHERE id = (p_header->>'customer_id')::uuid LIMIT 1;
    END IF;
    UPDATE public.erp_playground_quotations SET
      customer_id = COALESCE(NULLIF(p_header->>'customer_id','')::uuid, customer_id),
      customer_name = COALESCE(NULLIF(p_header->>'customer_name',''), v_cust.name, customer_name),
      customer_code = COALESCE(NULLIF(p_header->>'customer_code',''), v_cust.code, customer_code),
      sale_person_name = COALESCE(NULLIF(p_header->>'sale_person_name',''), sale_person_name),
      currency = COALESCE(NULLIF(p_header->>'currency',''), currency),
      exchange_rate = COALESCE((p_header->>'exchange_rate')::numeric, exchange_rate),
      header_discount_type = COALESCE(NULLIF(p_header->>'header_discount_type',''), header_discount_type),
      header_discount_value = COALESCE((p_header->>'header_discount_value')::numeric, header_discount_value),
      shipping_fee = COALESCE((p_header->>'shipping_fee')::numeric, shipping_fee),
      vat_rate = COALESCE((p_header->>'vat_rate')::numeric, vat_rate),
      vat_included = COALESCE((p_header->>'vat_included')::boolean, vat_included),
      wht_rate = COALESCE((p_header->>'wht_rate')::numeric, wht_rate),
      quote_date = COALESCE((p_header->>'quote_date')::date, quote_date),
      valid_until = COALESCE(NULLIF(p_header->>'valid_until','')::date, valid_until),
      note = COALESCE(p_header->>'note', note), updated_at = now()
    WHERE id = p_id;
  END IF;
  IF p_lines IS NOT NULL THEN
    DELETE FROM public.erp_playground_quote_lines WHERE quote_id = p_id;
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
      INSERT INTO public.erp_playground_quote_lines
        (quote_id, product_id, sku, product_name, qty, unit, unit_price, discount_type, discount_value, tax_code, note, image_key, sort_order)
      VALUES (p_id, NULLIF(v_line->>'product_id','')::uuid, v_line->>'sku',
        COALESCE(NULLIF(v_line->>'product_name',''), v_line->>'sku', 'รายการ'),
        COALESCE((v_line->>'qty')::numeric, 1), COALESCE(NULLIF(v_line->>'unit',''), 'ชิ้น'),
        COALESCE((v_line->>'unit_price')::numeric, 0), COALESCE(NULLIF(v_line->>'discount_type',''), 'percent'),
        COALESCE((v_line->>'discount_value')::numeric, 0), NULLIF(v_line->>'tax_code',''), v_line->>'note',
        NULLIF(v_line->>'image_key',''), v_idx);
      v_idx := v_idx + 1;
    END LOOP;
  END IF;
  PERFORM erp_quote_compute_totals(p_id);
  RETURN p_id;   -- ประวัติ (ค่าเก่า→ใหม่) จดที่ API PATCH /api/quotations/[id] แทนแถวเปล่าเดิม
END; $function$;
