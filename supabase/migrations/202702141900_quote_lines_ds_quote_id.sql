-- บรรทัดใบเสนอราคา ↔ ช่องรอบเสนอราคาของใบงานออกแบบ (เจ้าของเลือก 2026-12-13 ข้อ 7)
-- แก้ราคา/จำนวนในใบเสนอราคา (ทำในใบงาน) → ช่องรอบเสนอราคาที่ผูกเปลี่ยนตาม · ไม่ผูก = null (ข้อมูลเดิมไม่กระทบ)
-- ลบช่องรอบราคา = บรรทัดยังอยู่ แค่หลุดการผูก (on delete set null)
alter table public.erp_playground_quote_lines
  add column if not exists ds_quote_id uuid references public.design_sheet_quotes(id) on delete set null;
create index if not exists erp_playground_quote_lines_ds_quote_id_idx on public.erp_playground_quote_lines(ds_quote_id) where ds_quote_id is not null;

-- ฟังก์ชันสร้าง/แก้ใบ: เก็บ ds_quote_id ของบรรทัดด้วย (นอกนั้นเหมือนเดิมทุกตัวอักษร)
CREATE OR REPLACE FUNCTION public.erp_playground_quote_create(p_header jsonb, p_lines jsonb, p_actor text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_id uuid; v_line jsonb; v_idx int := 0; v_cust record; v_qdate date; v_valid date; v_qnum text;
BEGIN
  SELECT NULL::text AS name, NULL::text AS code INTO v_cust;
  IF NOT erp_can('qt.create') THEN RAISE EXCEPTION 'ไม่มีสิทธิ์ (qt.create)'; END IF;
  IF p_header ? 'customer_id' AND NULLIF(p_header->>'customer_id','') IS NOT NULL THEN
    SELECT name, code INTO v_cust FROM public.erp_playground_customers WHERE id = (p_header->>'customer_id')::uuid LIMIT 1;
  END IF;
  v_qdate := COALESCE((p_header->>'quote_date')::date, current_date);
  v_valid := COALESCE(NULLIF(p_header->>'valid_until','')::date, v_qdate + 30);
  v_qnum  := public.erp_next_number('qt');
  INSERT INTO public.erp_playground_quotations
    (quote_number, status, customer_id, customer_name, customer_code, sale_person_name, currency, exchange_rate,
     header_discount_type, header_discount_value, shipping_fee, vat_rate, vat_included, wht_rate,
     quote_date, valid_until, note)
  VALUES (v_qnum, 'draft',
    NULLIF(p_header->>'customer_id','')::uuid,
    COALESCE(NULLIF(p_header->>'customer_name',''), v_cust.name),
    COALESCE(NULLIF(p_header->>'customer_code',''), v_cust.code),
    NULLIF(p_header->>'sale_person_name',''),
    COALESCE(NULLIF(p_header->>'currency',''), 'THB'),
    COALESCE((p_header->>'exchange_rate')::numeric, 1),
    COALESCE(NULLIF(p_header->>'header_discount_type',''), 'percent'),
    COALESCE((p_header->>'header_discount_value')::numeric, 0),
    COALESCE((p_header->>'shipping_fee')::numeric, 0),
    COALESCE((p_header->>'vat_rate')::numeric, 7),
    COALESCE((p_header->>'vat_included')::boolean, false),
    COALESCE((p_header->>'wht_rate')::numeric, 0),
    v_qdate, v_valid, NULLIF(p_header->>'note',''))
  RETURNING id INTO v_id;
  IF p_lines IS NOT NULL AND jsonb_array_length(p_lines) > 0 THEN
    FOR v_line IN SELECT * FROM jsonb_array_elements(p_lines) LOOP
      INSERT INTO public.erp_playground_quote_lines
        (quote_id, product_id, sku, product_name, qty, unit, unit_price, discount_type, discount_value, tax_code, note, image_key, ds_quote_id, sort_order)
      VALUES (v_id, NULLIF(v_line->>'product_id','')::uuid, v_line->>'sku',
        COALESCE(NULLIF(v_line->>'product_name',''), v_line->>'sku', 'รายการ'),
        COALESCE((v_line->>'qty')::numeric, 1), COALESCE(NULLIF(v_line->>'unit',''), 'ชิ้น'),
        COALESCE((v_line->>'unit_price')::numeric, 0), COALESCE(NULLIF(v_line->>'discount_type',''), 'percent'),
        COALESCE((v_line->>'discount_value')::numeric, 0), NULLIF(v_line->>'tax_code',''), v_line->>'note',
        NULLIF(v_line->>'image_key',''), (SELECT d.id FROM public.design_sheet_quotes d WHERE d.id::text = NULLIF(v_line->>'ds_quote_id','')), v_idx);
      v_idx := v_idx + 1;
    END LOOP;
  END IF;
  PERFORM erp_quote_compute_totals(v_id);
  INSERT INTO public.audit_logs (action, entity_type, entity_id, metadata)
  VALUES ('create','erp_playground_quote', v_id,
    jsonb_build_object('actor', p_actor, 'quote_number', v_qnum,
      'customer', COALESCE(NULLIF(p_header->>'customer_name',''), v_cust.name),
      'line_count', jsonb_array_length(COALESCE(p_lines,'[]'::jsonb))));
  RETURN v_id;
END; $function$;

CREATE OR REPLACE FUNCTION public.erp_playground_quote_update(p_id uuid, p_header jsonb, p_lines jsonb, p_actor text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_status text; v_idx int := 0; v_line jsonb; v_cust record;
BEGIN
  SELECT NULL::text AS name, NULL::text AS code INTO v_cust;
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
        (quote_id, product_id, sku, product_name, qty, unit, unit_price, discount_type, discount_value, tax_code, note, image_key, ds_quote_id, sort_order)
      VALUES (p_id, NULLIF(v_line->>'product_id','')::uuid, v_line->>'sku',
        COALESCE(NULLIF(v_line->>'product_name',''), v_line->>'sku', 'รายการ'),
        COALESCE((v_line->>'qty')::numeric, 1), COALESCE(NULLIF(v_line->>'unit',''), 'ชิ้น'),
        COALESCE((v_line->>'unit_price')::numeric, 0), COALESCE(NULLIF(v_line->>'discount_type',''), 'percent'),
        COALESCE((v_line->>'discount_value')::numeric, 0), NULLIF(v_line->>'tax_code',''), v_line->>'note',
        NULLIF(v_line->>'image_key',''), (SELECT d.id FROM public.design_sheet_quotes d WHERE d.id::text = NULLIF(v_line->>'ds_quote_id','')), v_idx);
      v_idx := v_idx + 1;
    END LOOP;
  END IF;
  PERFORM erp_quote_compute_totals(p_id);
  RETURN p_id;
END; $function$;
