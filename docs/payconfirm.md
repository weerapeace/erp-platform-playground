# PayConfirm — ยืนยันการจ่ายเงินจากสลิป

หน้า: `/cashflow/payconfirm` (ปุ่ม "ยืนยันจากสลิป" ในแท็บต้องจ่ายของ /cashflow) · สเปกการเงินข้อ 5

## ทำอะไร
1. อัปสลิปได้หลายไฟล์ (รูป/PDF) → เก็บที่ไฟล์แนบกลาง (`record_files`, entity `payment_matches`)
2. AI อ่านสลิป (ใช้ตัวอ่านที่มีอยู่ `cf.slip_ocr` · ปิดได้ที่ศูนย์บริการเสียเงิน → กรอกเองผ่าน "แก้ผลอ่าน")
3. จับคู่กับรายการต้องจ่ายในกระแสเงินสด (ตัวคิดเดียวกับ /cashflow) — กติกาอยู่ `lib/payconfirm.ts` `matchSlip`
   - **ตรงชัด** = ยอดตรงรายการเดียว + ชื่อปลายทางตรง + ต้นทางอนุญาตตัดเอง → ตัดเองได้ (ถ้าเปิดสวิตช์ในตั้งค่า · ค่าเริ่มต้น **ปิด**)
   - **ไม่ชัวร์** = ถามเสมอ (เลือกจากรายการแนะนำ / ดูบิลค้างทั้งหมด)
   - **ไม่พบ** = แท็บ "ไม่พบรายการ" → เลือกเอง · ไม่ใช่รายการบริษัท (ซ่อน กู้คืนได้) · บันทึกเป็นรายจ่ายใหม่
4. ตัดยอด = เรียก API "จ่ายแล้ว" เดิมของแต่ละต้นทาง (สิทธิ์ + audit ของต้นทางทำงานตามปกติ) — ไม่มีตัวตัดยอดแยก
5. แนบสลิปเข้าเอกสารต้นทางอัตโนมัติ (`/api/record-files/copy`)
6. ยกเลิกการตัดยอดได้ → ยอดค้างกลับมา

| ต้นทาง | ตัดยอด | ยกเลิก |
|---|---|---|
| ใบสั่งซื้อ (PO) | `/api/purchasing/mark-paid` | mark-paid paid:false |
| บัตร / หนี้อื่น | `/api/debt-cards/[id]/pay` | `/api/debt-cards/[id]/unpay` (ใหม่) |
| งวดเงินกู้ | `/api/loan-payment/record` | `/api/loan-payment/void` (ใหม่ · is_active=false → ระบบคิดยอดใหม่) |
| ค่าใช้จ่ายประจำ | `/api/cashflow/manual-done` paid | manual-done undo |
| เงินเดือน | ไม่ตัด — จับคู่ + แนบสลิป แล้วไปทำที่หน้ารอบจ่าย | — |

ยังไม่รวม (เฟสถัดไป): โอนเงินจีน (ยังไม่มี API จ่ายแล้วกลาง) · Subscription (ไม่อยู่ในกระแสเงินสด)

## ข้อมูล
- `company_bank_accounts` — บัญชีธนาคารบริษัท (ตั้งในป๊อปตั้งค่า · ลบแบบเก็บไว้ กู้คืนได้)
- `payment_matches` — สลิป 1 ใบ = 1 แถว (สถานะ waiting / auto_done / confirmed / handoff / not_found / failed / hidden / undone) · `fingerprint` กันสลิปซ้ำ (unique เฉพาะแถวที่ยังไม่ซ่อน/ยกเลิก)
- ตั้งค่า: `china_app_settings` skey `payconfirm_settings` = `{ autoCut }`
- ทั้ง 2 ตารางปิด anon/authenticated — อ่านเขียนผ่าน API เท่านั้น

## สิทธิ์ / audit
- ดู = `cashflow.view` · อัป/ยืนยัน/ยกเลิก/ตั้งค่า = `cashflow.manage` (+ สิทธิ์ของ API ต้นทางตอนตัด)
- ทุกปุ่มมีกล่องยืนยัน · ทุก action ลง audit (`payment_matches` / `company_bank_accounts`)
- กันกดซ้ำ: ยืนยันจะ "จอง" แถวด้วย `cut_at is null` ก่อนเรียกต้นทาง

## เฟสต่อไป
- เฟส 2: ดึงเมลแจ้งโอน (channel `email`, evidence_kind `email`)
- เฟส 3: บอท LINE ถามว่าจ่ายจากบัญชีไหน + สมาชิกกลุ่ม (ข้อ 5.4)
- `statement_line_id` เผื่อเชื่อมกับการกระทบยอด (Reconcile)

## ไฟล์
`lib/payconfirm.ts` (กติกา · มีเทสต์) · `lib/payconfirm-server.ts` (ตัด/ยกเลิก/แนบ) · `app/api/payconfirm/**` · `components/payconfirm/*` · `app/cashflow/payconfirm/page.tsx`
