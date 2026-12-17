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
- **ยังไม่ตัดคลัง Shopee อัตโนมัติ** = รอบ 2 (รอดูว่าออเดอร์ใหม่มีป้ายมาจริง)

## ไฟล์
- กติกา pure `lib/platform-warehouse.ts` (เทสต์ `lib/__tests__/platform-warehouse.test.ts`) — รายชื่อร้าน `PLATFORM_WAREHOUSES` (Lazada/TikTok ปิดไว้)
- server `lib/platform-warehouse-server.ts` · API `/api/online-stock/platform-wh` (ดู `stock.view` · ทำรายการ `stock.adjust`)
- หน้าตา `components/online-stock/platform-wh-view.tsx` + `platform-wh-shipment-modal.tsx`
- ใบแพ็ค `lib/platform-warehouse-print.ts` + `app/print/platform-wh-shipment` (ของกลาง ListPrintPanel)
- ฐานข้อมูล `supabase/migrations/202702171500_platform_warehouse_shipments.sql`: คอลัมน์ `erp_playground_warehouses.platform_code/platform_role` · คลัง `WH-SHOPEE` + `WH-SHOPEE-TRANSIT` · ตาราง `platform_wh_shipments` + `platform_wh_shipment_lines` (RLS ปิดเบราว์เซอร์ · ผ่าน API เท่านั้น) · เลขเอกสาร `platform_wh_shipment` = `WHS-{YYYY}{MM}-{0000}`

## เพิ่มร้านใหม่ (Lazada / TikTok)
1. สร้างคลัง 2 แถว (`WH-LAZADA` + `WH-LAZADA-TRANSIT`, platform_code/platform_role)
2. `enabled: true` + `fulfilledFlags` ใน `PLATFORM_WAREHOUSES` · ตัวดึงออเดอร์ร้านนั้นต้องเก็บ `raw.<ร้าน>.fulfillment_flag`
3. แท็บจะโชว์ปุ่มสลับร้านเองเมื่อเปิดมากกว่า 1 ร้าน (ชื่อแท็บตอนนี้เขียนว่า "คลัง Shopee" — เปลี่ยนเป็น "คลังแพลตฟอร์ม" ตอนเปิดร้านที่ 2)

## ข้อจำกัดที่รู้
- คลัง Shopee มีคลังเดียวรวมทุกแบรนด์ (SKU แยกแบรนด์อยู่แล้ว) — ถ้าภายหลังต้องแยกต่อร้าน×แบรนด์ ต้องเพิ่มคลังต่อร้าน
- ยังไม่มี: ตัดคลัง Shopee ตามออเดอร์ / คืนของเข้าคลัง Shopee (รอบ 2) · เทียบยอดกับไฟล์ Shopee + แนะนำจำนวนเติม (รอบ 3)
