# ศูนย์โปรโมชันทุกร้าน (`/master/promotions`)

เจ้าของเลือก 2026-12-01 (แทน BigSeller ข้อ F): แบบ A = ปฏิทินบน + รายการล่าง + ข้อ 1, 2, 3, 5, 6

## รอบ 1 (อ่านอย่างเดียว) — ทำแล้ว
- ดึงโปรทุกร้านมารวมที่เดียว (ตัวตั้งเวลาเดิม `/api/cron/marketing-promos` ทุกเช้า 08:50 + ปุ่ม "ดึงโปรตอนนี้")
  - Shopee (LM): คูปอง · ลดราคาสินค้า · Flash Sale ของร้าน · Bundle Deal · Add-on Deal + ราคาโปรรายสินค้า (โปรลดราคา/Flash Sale ที่ยังไม่จบ)
  - Lazada (IG + LM): คูปองเก็บได้ · โค้ดส่วนลด · Flexi Combo · Flash Sale ของร้าน (+ ราคา Flash Sale รายตัวเลือก)
  - TikTok (LM): ทุกชนิดที่อ่านได้ — **ต้องเปิดสิทธิ์ "Promotion Information" ในแอปก่อน** (ดูหัวข้อ "สิ่งที่เจ้าของต้องทำ")
  - LINE SHOPPING: ไม่มี API โปร → ส่วนลดทันทีรายสินค้าใช้หน้าราคาเดิม
- ปฏิทินรวม (ของกลาง `PeriodTimeline` — `components/period-timeline`) แถวละร้าน + แถว "ชุดปกโปร" จาก `/master/promo-covers` (ไม่สร้างปฏิทินตัวที่ 2)
- ปุ่ม "ทำชุดปกให้โปรนี้" ในลิ้นชักโปร = สร้างชุดเปลี่ยนปกโปร (ร่าง) ชื่อ/เวลา/ร้านตามโปร · ผูกด้วย `promo_cover_campaigns.note` = `promo:<platform|kind|id>` (ไม่เพิ่มคอลัมน์) · ย้อนกลับได้ (ลงถังขยะ)
- เตือน **โปรทับกัน** = สินค้าตัวเลือกเดียวกันอยู่ใน 2 โปรตั้งราคา (ลดราคาสินค้า/Flash Sale) ที่เวลาซ้อนกัน ร้านเดียวกัน
- เตือน **ราคาโปรต่ำกว่าทุน** (+ กำไรบาง < 15%) — เห็นเฉพาะสิทธิ์ `products.cost.view` · ทุน = `loadSkuCosts` (ตัวเดียวกับหน้ากำไร-ขาดทุน) · ยังไม่หักค่าธรรมเนียมร้าน · SKU ที่ไม่มีทุน = "ยังไม่มีทุน"
- แจ้งเตือนกระดิ่ง `promo.reminder`: โปรจะเริ่มใน 24 ชม. · โปร (ยาว > 1 วัน) จะจบใน 24 ชม. · คูปองใช้ไป ≥ 90% · ไม่ตั้งกฎ = ส่งแอดมิน · กันซ้ำด้วย `marketing_promotions.notified`

## ที่เก็บ
- `marketing_promotions` (เดิม) + ชนิดใหม่ `bundle` / `add_on` / `shipping` + ช่อง `sub_type`, `detail`, `notified`, `items_synced_at`
- `marketing_promotion_items` = สินค้าในโปร (platform, kind, promo_id, item_id, model_id) + ราคาตั้ง/ราคาโปร/% ลด
- ผลดึงรอบล่าสุดรายร้าน = `ui_config.promo_center_sync`

## ไฟล์
- กติกา pure + เทสต์: `lib/promo-center.ts` · `lib/__tests__/promo-center.test.ts`
- ตัวอ่าน Shopee: `lib/shopee-promos.ts` · ตัวดึงทุกร้าน/ตัวโหลด: `lib/marketing-promos-server.ts` + `lib/promo-center-server.ts`
- API: `GET/POST /api/promotions` · `GET /api/promotions/items?key=`
- หน้า: `app/master/promotions/page.tsx` → `components/promo-center/*`

## 🐛 แก้ระหว่างทำ
- Shopee Flash Sale เดิมดึง `type=0` แล้วหยุดที่ 1,000 แถว → ได้แต่ของเก่า (0 รอบที่กำลังจะมา) → ตอนนี้ดึง กำลังจะมา + กำลังใช้ ครบ + จบแล้วย้อน 90 วัน

## สิ่งที่เจ้าของต้องทำ
- TikTok: Partner Center › App & Service › แอปของเรา › จัดการ API → เปิด **Promotion Information** (และ **Promotion Modify** ถ้าจะสร้างโปรในรอบ 2) → "เผยแพร่การเปลี่ยนแปลง" → ในระบบกดตัดการเชื่อมต่อร้าน TikTok แล้วเชื่อมต่อใหม่
- Lazada: ถ้าหน้า "สถานะการดึง" ขึ้นว่าไม่มีสิทธิ์ API โปรโมชัน → ต้องขอสิทธิ์ Promotion ในแอป Lazada Open Platform

## รอบ 2 (ยังไม่ทำ — ต้องมีหน้ายืนยันทุกครั้ง เจ้าของกดครั้งแรกเอง)
- ข้อ 5 กรอกโปรครั้งเดียวส่งหลายร้าน (แปลงเป็นชนิดที่ร้านนั้นมี · คูปอง TikTok ทำไม่ได้)
- ข้อ 6 สำเนาโปรเก่า (เช่น 12.12 ปีก่อน) แล้วแก้วันที่
- API เขียน: Shopee `add_voucher/add_discount/create_shop_flash_sale/add_bundle_deal/add_add_on_deal` (+ update/end) · Lazada `/promotion/voucher/create` · `/promotion/flexicombo/create` · Store Flash Sale · TikTok `POST /promotion/202309/activities` (scope `seller.promotion.write`)
