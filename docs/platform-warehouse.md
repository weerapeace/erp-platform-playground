# คลังของแพลตฟอร์ม (คลัง Shopee) — แท็บในหน้าสต๊อกรวม

หน้า `/master/online-stock?tab=platform` · เจ้าของเลือก 2026-12-17 (แบบแท็บ + ข้อเสนอ 1-6 · ฝากบางรุ่นที่ขายดี · รุ่นเดียวกันมีทั้งคลังเราและคลัง Shopee)

## ใช้ทำอะไร
- ดูว่าแต่ละ SKU มีของ **ในคลังเรา (ออนไลน์) / ในคลัง Shopee / ระหว่างทาง** เท่าไร + ยอดที่ Shopee ส่งให้ 30 วัน + พอขายกี่วัน
- ทำ **ใบส่งของไปฝากคลัง Shopee**: ร่าง → ส่งออก → Shopee รับแล้ว (บันทึกส่วนที่รับไม่ครบได้) · พิมพ์ใบแพ็ค
- ของในคลัง Shopee **ขายได้เฉพาะทาง Shopee** และ Shopee เป็นคนแพ็คส่ง — จึงแยกเป็นคลังของตัวเอง ไม่ปนกับคลังออนไลน์

## สต๊อกเดินยังไง (ledger กลางเดิม `erp_stock_post_internal`)
| ขั้น | ย้ายสต๊อก | อ้างอิง (reference_type) |
|---|---|---|
| ส่งออก | คลังต้นทาง (WH-ONLINE / WH-FG) → `WH-SHOPEE-TRANSIT` | `platform_wh_ship` |
| Shopee รับ | ระหว่างทาง → `WH-SHOPEE` (ยอดที่รับ) | `platform_wh_receive` |
| รับไม่ครบ | ตัดส่วนที่ขาดออกจากระหว่างทาง | `platform_wh_short` |
| ย้อนการรับ | คลัง Shopee → ระหว่างทาง + คืนส่วนที่ขาด · ใบกลับเป็น "ระหว่างทาง" | `platform_wh_unreceive` |
| ยกเลิก (หลังส่ง) | ระหว่างทาง → คลังต้นทาง | `platform_wh_cancel` |

- ร่างยังไม่ย้ายสต๊อก · ส่งเกินของที่มีได้ (เตือนสีส้ม ยอดต้นทางติดลบ)
- กันกดซ้ำ: เปลี่ยนสถานะแบบมีเงื่อนไขก่อนลงสต๊อก
- **แก้ไข:** ร่าง = แก้คลังต้นทาง/รายการ/จำนวน · หลังส่ง = แก้เลขอ้างอิง Shopee/หมายเหตุ
- **ย้อนกลับ:** รับแล้ว → ปุ่ม "ย้อนการรับ" + ปุ่มย้อนในแจ้งผลมุมจอ · ลบ → ย้อนในแจ้งผล / กู้คืนจากถังขยะ
- **ลบ:** เฉพาะร่าง/ยกเลิก (ไม่มียอดค้าง) = ลงถังขยะ (`deleted_at`) · ยกเลิกใบที่ส่งแล้ว = ย้อนไม่ได้ (ยืนยันก่อน · ทำใบใหม่แทน)
- ทุกการกระทำลงประวัติ `audit_logs` entity `platform_wh_shipment` (changes)

## ป้ายผู้ส่งในออเดอร์ (เริ่มเก็บรอบ 1)
- ดึงออเดอร์ Shopee ขอช่อง `fulfillment_flag` เพิ่ม → เก็บที่ `platform_orders.raw.shopee.fulfillment_flag`
  - `fulfilled_by_shopee` = Shopee ส่งจากคลัง Shopee · `fulfilled_by_local_seller` = ร้านส่งเอง
- ยอด "Shopee ส่งให้ 30 วัน" นับจากป้ายนี้ → ออเดอร์ก่อน 17 ธ.ค. 2569 ไม่มีป้าย (ไม่นับ)
- ตรวจแล้ว 17 ธ.ค.: ออเดอร์ 97 ใบแรกมีป้ายครบ (Shopee ส่งเอง 7 ใบ)

## ตัดคลัง Shopee อัตโนมัติ (รอบ 2 · 2026-12-17)
- เปิด/ปิดที่แถบ "ตัดคลัง Shopee อัตโนมัติ" ในแท็บ (สิทธิ์ stock.adjust) · เก็บที่ `erp_playground_warehouses.auto_deduct_from` (ว่าง = ปิด · ค่าเริ่ม)
- ตัดเมื่อ: ป้าย = `fulfilled_by_shopee` + สั่งตั้งแต่วันเริ่มตัด + จ่ายเงินแล้ว (ไม่ใช่ UNPAID) → ลง ledger `out` จาก WH-SHOPEE · reference `platform_wh_sale` + id ออเดอร์
- ยกเลิก (CANCELLED) → คืนเข้า WH-SHOPEE เท่าที่เคยตัด · คืนของ (TO_RETURN) ยังไม่คืนอัตโนมัติ (รอบ 3 เทียบยอดกับไฟล์ Shopee)
- เรียกตอน: ทุกครั้งที่ดึงออเดอร์ Shopee (`app/api/shopee/orders-sync` · ผิดพลาดไม่ทำให้การดึงล้ม) + ตอนเปิด/เปลี่ยนวัน (กวาดย้อน) + ปุ่ม "ตรวจย้อนอีกรอบ"
- คิดแบบ "ควรตัด − ตัดไปแล้ว" ต่อใบต่อ SKU → เรียกซ้ำไม่ตัดซ้ำ · ถ้าสองรอบชนกันจนเกิน รอบถัดไปคืนส่วนเกิน
- ปิด = หยุดตัดใบใหม่ ไม่ย้อนของเก่า · ย้ายวันเริ่มไปข้างหน้า = ใบที่ตัดแล้วไม่ย้อน
- สินค้าที่รหัสร้านจับคู่ SKU ไม่ได้ → ตัดไม่ได้ · แถบโชว์รายการให้ไปแก้ แล้วกดตรวจย้อน
- ยอดตั้งต้น: ติ๊กสินค้า → "ตั้งยอดคลัง Shopee" (ป๊อปปรับสต๊อกกลาง เลือกคลัง WH-SHOPEE ไว้) หรือนำเข้าไฟล์ที่แท็บ ปรับ/นำเข้า คอลัมน์คลัง = WH-SHOPEE
- ไม่แตะ `platform_orders.stock_deducted` (= ตัดคลังออนไลน์จากปุ่มยืนยัน · ใบ Shopee กดยืนยันไม่ได้อยู่แล้ว → ไม่ตัดซ้ำ)
- ส่วน "ร้านส่งเอง → ตัด WH-ONLINE" ยังไม่ทำ (BigSeller/Zort ยังเป็นคนคุมยอดร้าน)

## ไฟล์
- กติกา pure `lib/platform-warehouse.ts` (เทสต์ `lib/__tests__/platform-warehouse.test.ts`) — รายชื่อร้าน `PLATFORM_WAREHOUSES` (Lazada/TikTok ปิดไว้)
- server `lib/platform-warehouse-server.ts` · API `/api/online-stock/platform-wh` (ดู `stock.view` · ทำรายการ `stock.adjust`)
- หน้าตา `components/online-stock/platform-wh-view.tsx` + `platform-wh-shipment-modal.tsx` + `platform-wh-auto-panel.tsx`
- ฐานข้อมูลรอบ 2 `supabase/migrations/202702171600_platform_wh_auto_deduct.sql`
- ใบแพ็ค `lib/platform-warehouse-print.ts` + `app/print/platform-wh-shipment` (ของกลาง ListPrintPanel)
- ฐานข้อมูล `supabase/migrations/202702171500_platform_warehouse_shipments.sql`: คอลัมน์ `erp_playground_warehouses.platform_code/platform_role` · คลัง `WH-SHOPEE` + `WH-SHOPEE-TRANSIT` · ตาราง `platform_wh_shipments` + `platform_wh_shipment_lines` (RLS ปิดเบราว์เซอร์ · ผ่าน API เท่านั้น) · เลขเอกสาร `platform_wh_shipment` = `WHS-{YYYY}{MM}-{0000}`

## เพิ่มร้านใหม่ (Lazada / TikTok)
1. สร้างคลัง 2 แถว (`WH-LAZADA` + `WH-LAZADA-TRANSIT`, platform_code/platform_role)
2. `enabled: true` + `fulfilledFlags` ใน `PLATFORM_WAREHOUSES` · ตัวดึงออเดอร์ร้านนั้นต้องเก็บ `raw.<ร้าน>.fulfillment_flag`
3. แท็บจะโชว์ปุ่มสลับร้านเองเมื่อเปิดมากกว่า 1 ร้าน (ชื่อแท็บตอนนี้เขียนว่า "คลัง Shopee" — เปลี่ยนเป็น "คลังแพลตฟอร์ม" ตอนเปิดร้านที่ 2)

## ข้อจำกัดที่รู้
- คลัง Shopee มีคลังเดียวรวมทุกแบรนด์ (SKU แยกแบรนด์อยู่แล้ว) — ถ้าภายหลังต้องแยกต่อร้าน×แบรนด์ ต้องเพิ่มคลังต่อร้าน
- ยังไม่มี: คืนของ (TO_RETURN) เข้าคลัง Shopee · เทียบยอดกับไฟล์ Shopee + แนะนำจำนวนเติม (รอบ 3)
