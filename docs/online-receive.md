# รับสินค้าเข้า (ออนไลน์) — /master/online-receive

รับของสำเร็จรูปของแบรนด์ขายออนไลน์ (Louis Montini · Pixie Dustie — รายชื่อใน `lib/online-receive.ts` `ONLINE_RECEIVE_BRANDS`) เข้าคลัง **WH-ONLINE**

## 3 ทางเข้า
| แท็บ | ทำอะไร | ใช้ระบบเดิมตัวไหน |
|---|---|---|
| ตามใบสั่งผลิต (หลัก) | ของที่ผ่าน QC แล้ว (อยู่ WH-FG) โอนเข้า WH-ONLINE แยกตามเลขใบสั่งผลิต | `POST /api/online-stock/adjust` action `transfer` (note = เลขใบสั่งผลิต) |
| ตามใบสั่งซื้อ | รับของจากใบสั่งซื้อที่ปลายทาง WH-ONLINE หรือเป็นสินค้าของแบรนด์ | `useReceiveCart` → `/api/purchasing/receive` (คลังถูกตั้งเป็น WH-ONLINE) |
| โอนจากคลังสำเร็จ | ของใน WH-FG ที่ไม่ผูกใบสั่งผลิต | `transfer` WH-FG → WH-ONLINE |
| รับแล้ว | ชุดที่โอนใน 14 วัน + ปุ่มย้อนกลับ · ใบรับจากใบสั่งซื้อแก้/ลบที่ /purchasing/receive-history | |

- ไม่เปลี่ยนกติกาสต๊อก: QC ยังเป็นคนเอาของเข้า WH-FG (`erp_qc_receive_to_fg`) หน้านี้แค่โอนต่อ
- "พร้อมรับ" ของใบสั่งผลิต = min(ผ่าน QC − โอนเข้าออนไลน์แล้ว, ยอดใน WH-FG) — `onlineReceiveMoReady`
- ย้อนกลับ = โอนกลับ WH-ONLINE → WH-FG พร้อม `undo_of` (ลง audit) · toast ย้อนได้ 10 วิ + แท็บ "รับแล้ว"
- ส่งยอดขึ้นร้าน: หลังบันทึกมีลิงก์ไป /master/online-stock (การส่งยอดยังล็อกตาม `ONLINE_STOCK_LIVE`)
- สิทธิ์: ดู `stock.view` · โอน/ย้อน `stock.adjust` · รับจากใบสั่งซื้อ `products.edit`
- API อ่านอย่างเดียว: `GET /api/online-stock/receive`

## รับ + ผ่าน QC ที่หน้านี้ (เจ้าของสั่ง 2026-12-19 · ข้อเสนอ 1-5)
QC บางทีลืมรับ → ใบสั่งงานที่ "ช่างส่งคืนแล้ว รอ QC รับ" (received_qty − qc_pulled_qty > 0) กด "รับ + ผ่าน QC" ได้เลย
- กลุ่มบนหน้า: พร้อมรับ · ช่างส่งคืนแล้ว รอ QC รับ · ยังอยู่กับช่าง · เข้าครบแล้ว (`onlineReceiveMoInState` — ใบเดียวอยู่ได้หลายกลุ่ม)
- ป๊อป 2 ขั้น: 1) ตรวจ QC ของดี/ของเสีย (สาเหตุจาก `/api/qc-warehouse/reasons`) 2) ติ๊ก "ย้ายเข้าสต็อกออนไลน์เลย" (ค่าเริ่มติ๊ก)
- สแกน QR/เลขใบสั่งงานที่ยังไม่ผ่าน QC = เปิดป๊อปนี้ให้เลย
- ขั้นกลางใช้ร่วม `lib/online-receive-server.ts` (`qcReceiveToOnline` / `undoQcReceive`) — บอทไลน์รับของจะใช้ตัวเดียวกัน
  - เรียกของเดิมทั้งหมด: `qcReceive` → `transferStock` WH-FG→WH-ONLINE (note = เลขใบสั่งงาน) → `qcShip` (ของดีออกจากชั้น QC ไม่ค้างโชว์)
  - การกระทำโกดัง QC ย้ายจาก route มาไว้ `lib/qc-warehouse-actions.ts` (โค้ดเดิมไม่เปลี่ยน · route เรียกตัวเดียวกัน)
  - ใบรับ = audit `online_receive.qc` · ย้อน = `online_receive.qc_undo` (โอนกลับ → ของกลับขึ้นชั้น → ดึงกลับไปรอ QC · ของเสียด้วย)
  - แบ่งจำนวนลงใบจ่ายงานหลายใบ (ใบเก่าก่อน) = `allocateQcSlips`
- สิทธิ์: `qc.receive` + `stock.adjust` (ถ้าย้ายเข้าออนไลน์ / ย้อน) · ไม่มีสิทธิ์ปรับสต็อก = เอาติ๊กออก รับเข้า QC อย่างเดียวได้
- API: `POST /api/online-stock/receive` `{action:"qc_receive", mo_id, good, bad, to_online}` · `{action:"qc_undo", receipt_id}`
- ของกลางที่ปรับ: ช่องสแกน (`components/scan-input/scan-focus.tsx`) — ปิดป๊อปแล้วเคอร์เซอร์กลับช่องยิงเอง (ทุกหน้าที่ใช้ ScanInput)

## เปิดขายก่อน ตรวจ QC ทีหลัง (เจ้าของเลือก 2026-12-19 · ขายเต็มจำนวน · ข้อเสนอ 1,2,3,4,6)
- ป๊อปรับมี 2 ทาง: **เปิดขายเลย ตรวจ QC ทีหลัง** (ค่าเริ่ม) / ตรวจ QC เสร็จแล้ว
- เปิดขาย = `qcReceiveToOnline({presale:true})` — รับเข้า QC เป็นของดีทั้งหมด → เข้าออนไลน์ → ออกจากชั้น QC · ใบรับติด `presale:true, check:null`
- กลุ่ม **ขายได้แล้ว รอ QC ตรวจ** (`?state=presale`) → ปุ่ม "ตรวจ QC" → `presaleCheck`: ดี+เสีย = ที่เปิดขาย · ดีไม่ย้าย · เสีย → WH-ONLINE → WH-SCRAP + แจ้งเตือนของเสีย (logDefect/logParentIssue)
  - ออนไลน์เหลือไม่พอ (ขายไปแล้ว) = ย้ายเท่าที่มี + กระดิ่ง `online_receive.oversold` (ข้อเสนอ 2)
  - ย้อนผลตรวจ = `undoPresaleCheck` (toast 10 วิ) · ย้อนใบรับได้ต้องย้อนผลตรวจก่อน
- ค้างไม่ตรวจเกิน 3 วัน = กระดิ่ง `online_receive.qc_overdue` (cron stock-daily 06:00/18:00 · ข้อเสนอ 3) · ผู้รับตั้งที่กฎแจ้งเตือน (ไม่ตั้ง = แอดมิน)
- หน้าโกดัง QC มีแถบ "เปิดขายแล้ว รอ QC ตรวจ" (`components/online-receive/presale-banner.tsx` → ไปตรวจที่หน้านี้ · ข้อเสนอ 4)

## บอทไลน์รับของ (แบบ B · ยืนยัน 2 ครั้ง · ข้อเสนอ 1-5 + 6)
- กลุ่มไลน์ slot `online_receive` (ตั้งที่ปุ่ม "บอทไลน์รับของ" บนหน้านี้ · แอดมิน) · webhook กลาง `app/api/china-pay/line-webhook` งานที่ 10
- กติกา `lib/online-receive-line.ts` (อ่านข้อความ/จับคู่/ปุ่ม · เทสต์ `lib/__tests__/online-receive-line.test.ts`) · server `lib/online-receive-line-server.ts`
- พิมพ์ "TTM 131 ดำ เข้า 50" / "TTM131 เข้า49 เสีย1 ด้ายหลุด" → ใบสั่งงาน 2 แบรนด์ที่ช่างส่งคืนรอ QC
  - ชัด = "ใช่ตัวนี้ไหม" (การ์ดรูป) · ไม่แน่ใจ = เลือก 3 ตัวพร้อมรูป
  - ใช่ → ครั้งที่ 2: ไม่มีเสีย = "เปิดขายเลย" (presale) / "ตรวจแล้ว ดีหมด" · มีเสีย = "บันทึก QC + เปิดขาย" / "รับเข้า QC อย่างเดียว"
- ส่งรูปหลังพิมพ์ = แนบกับรายการ (ใบรับ attachments) · "ยกเลิก" ภายใน 10 นาที = ย้อนใบล่าสุดของตัวเอง (ปุ่ม "ย้อนใบนี้" ด้วย)
- คน: ผูกไลน์กับบัญชี ERP + `qc.receive` · เปิดขาย/ย้อนต้อง `stock.adjust` · ปุ่มกดได้เฉพาะคนพิมพ์ · ตอบด้วย reply (ฟรี)
- ขั้นที่ค้างจำในตาราง `online_receive_line_sessions` (server เท่านั้น · migration 202702191200)

## 🧪 โหมดทดลอง (เจ้าของเลือก 2026-12-19 · แบบ A · ข้อเสนอ 1-5)
- ไลน์: ขึ้นต้น "ทดลอง" (หรือ test) เช่น "ทดลอง TTM131 ดำ เข้า 50" → ทุกขั้นเหมือนจริง (เลือก 3 ตัว · ยืนยัน 2 ครั้ง · แนบรูป · "ยกเลิก") แต่บันทึกเป็นใบทดลอง
  - มีใบตัวอย่าง MO-ทดลอง-001..005 (สินค้าจริงจากใบสั่งงานล่าสุด · รอ QC 100) ให้ลองได้แม้ไม่มีของรอ QC — `loadSampleCandidates`
  - ใครผูกไลน์ก็ลองได้ ไม่ต้องมีสิทธิ์ (ข้อเสนอ 5) · ตาราง `online_receive_line_sessions.is_trial`
- หน้าเว็บ: ปุ่ม "โหมดทดลอง" → ป๊อปรับ/เปิดขาย/ตรวจ QC บันทึกเป็นใบทดลอง (สิทธิ์ดูหน้าพอ)
- ใบทดลอง = audit `online_receive.trial` (`trialReceive/trialCheck/trialUndoCheck/trialClear/trialList` ใน lib/online-receive-server) — ไม่เรียก QC/โอนสต็อก/แจ้งเตือน
- แท็บ "ทดลอง" (`?tab=trial`): รายการ + ตรวจ QC ใบทดลองที่เปิดขาย + ล้างทีละรายการ/ทั้งหมด (ConfirmDialog) · ล้าง = จด cleared_at (ย้อนได้ 10 วิ)
- API: GET `?trial=1` · POST trial_receive / trial_check / trial_check_undo / trial_clear {ids|"all", restore}
