# พิมพ์แล้วล็อก (doc-print-lock)

เจ้าของเลือก 2026-12-09 (สเปกใบเสนอราคา/ใบสั่งขาย ข้อ 2)

## ทำอะไร
- เอกสารที่ **พิมพ์/บันทึก PDF ให้ลูกค้าแล้ว** = ล็อก แก้/ลบไม่ได้ (ทั้งหน้าเว็บและประตู Claude)
- ปลดล็อก: คนที่มีสิทธิ์ `sales.unlock_printed` (เริ่มต้น = ตำแหน่ง admin · หัวหน้าฝ่ายขายเพิ่มรายคนที่หน้าสิทธิ์) · **ต้องพิมพ์เหตุผล** · บันทึกชื่อ เวลา
- ล็อกกลับ: กดได้ทันทีหลังปลด (ไม่ต้องพิมพ์ใหม่) หรือพิมพ์ใบใหม่ = ล็อกกลับเอง
- ทำเป็นใบใหม่: คัดลอกเป็นใบใหม่แทนการปลดล็อก
- ตาราง: คอลัมน์ "พิมพ์" (ยังไม่พิมพ์ / พิมพ์แล้ว N / ปลดล็อก) + ตัวกรอง "ยังไม่พิมพ์"

## ใช้ที่
| ประเภท (doc_type) | เอกสาร | หน้าพิมพ์ที่ล็อก | ไม่ล็อก |
|---|---|---|---|
| `quotation` | ใบเสนอราคา `/quotations` | `/print/quotation/[id]` | – |
| `so_doc` | ใบสั่งขาย `/sales/orders` | `/print/so-order/[id]` (ใหม่ · ฉบับลูกค้า) | ใบเช็ก `/print/so-order-status` (doc_type `so_order`) |

## ข้อมูล
- สถานะพิมพ์ = ตารางกลาง `print_logs` (usePrintLog) — ไม่เพิ่มคอลัมน์ในตารางเอกสาร
- ปลด/ล็อกกลับ = ตาราง `doc_print_unlocks` (doc_type, doc_id, action unlock/relock, reason, actor) + audit `unlock_printed` / `relock_printed`
- กติกา: ล็อก เว้นแต่ "ปลดล็อกล่าสุด" เกิดหลัง "พิมพ์ล่าสุด" — `lockStateOf` ใน `lib/doc-print-lock.ts`

## ชิ้นส่วน
- `lib/doc-print-lock.ts` — กติกา/ข้อความ · `lib/doc-print-lock-server.ts` — `docLockError(admin, type, id)` ใช้ใน API ก่อนแก้/ลบ (ตอบ 423)
- `app/api/doc-locks` — GET สถานะ+ประวัติ / หลายใบ · POST unlock/relock
- `components/doc-print-lock` — `useDocLock` · `useDocLockStates` · `DocLockBanner` · `DocPrintChip`

## เพิ่มเอกสารประเภทใหม่
1. เพิ่มใน `LOCK_DOC_TYPES` + `LOCK_DOC_LABEL` + `LOCK_DOC_VIEW_PERM` และ `PRINT_DOC_TYPES` (lib/print-log)
2. หน้าพิมพ์เรียก `usePrintLog(type, items)` · API แก้/ลบเรียก `docLockError`
3. หน้ารายละเอียดใส่ `DocLockBanner`

## ข้อจำกัด
- ล็อกนับจาก "เปิดหน้าพิมพ์" (บันทึกตอนกดพิมพ์/บันทึก PDF ตาม usePrintLog) — ถ้าเปิดดูเฉย ๆ ไม่นับ
- ถ้าอ่านตารางล็อกไม่ได้ (ฐานข้อมูลสะดุด) ระบบ **ปล่อยให้แก้ได้** (fail open) เพื่อไม่ให้งานหยุด

## รอบส่งของใบสั่งขาย (รอบ 3 · 2026-12-09)
- `so_round` = ใบส่งของต่อรอบ `/print/so-round/<round_id>?so=<so_order_id>` (แม่แบบ "ใบส่งสินค้า" ตัวเดียวกับใบขาย) · พิมพ์แล้วรอบนั้นแก้/ลบไม่ได้
