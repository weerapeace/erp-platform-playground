-- 🐛 ใบขายที่ "ไม่ใส่คลัง" สร้างไม่ได้ (2026-11-30 · ส่วนหนึ่งของงานที่เจ้าของอนุมัติ "แก้ฐานข้อมูลตามข้อ 1")
-- erp_playground_so_create ประกาศ v_wh record แต่กำหนดค่าเฉพาะตอนส่งคลังมา → ไม่ส่งคลัง = error
--   "record v_wh is not assigned yet" → ปุ่มออกใบกำกับของศูนย์ออเดอร์ (ไม่ใส่คลังโดยตั้งใจ) ไม่เคยสร้างใบได้เลย
-- แก้: ตั้งค่าว่างให้ v_wh ก่อน (แบบเดียวกับ v_cust) · ส่วนอื่นของฟังก์ชันไม่แตะ (แก้ผ่าน replace บนตัวจริงในฐานข้อมูล)
DO $mig$
DECLARE d text;
BEGIN
  d := pg_get_functiondef('public.erp_playground_so_create'::regproc);
  IF position('AS code, NULL::text AS name INTO v_wh;' IN d) > 0 THEN
    RETURN;  -- ทำไปแล้ว
  END IF;
  IF position('SELECT NULL::text AS name, NULL::text AS code INTO v_cust;' IN d) = 0 THEN
    RAISE EXCEPTION 'ไม่พบจุดที่จะแก้ใน erp_playground_so_create — ตรวจฟังก์ชันก่อน';
  END IF;
  d := replace(d,
    'SELECT NULL::text AS name, NULL::text AS code INTO v_cust;',
    'SELECT NULL::text AS name, NULL::text AS code INTO v_cust;' || E'\n  ' ||
    'SELECT NULL::text AS code, NULL::text AS name INTO v_wh;  -- ไม่ส่งคลังมา (เช่น ใบกำกับออเดอร์ออนไลน์) ต้องไม่ error');
  EXECUTE d;
END
$mig$;
