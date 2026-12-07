# ตัวเชื่อม Lazada (Open Platform API)

ร้านเชื่อมแบบ OAuth ต่อแบรนด์ (`platform_credentials` แบรนด์ × lazada · token เข้ารหัสด้วย `PLATFORM_SECRET_KEY`)
env บนโฮสต์: `LAZADA_APP_KEY` + `LAZADA_APP_SECRET` · callback `https://erp-platform-playground.vercel.app/api/lazada/callback`

## แผนทั้งหมด (เจ้าของอนุมัติทีละขั้น)

| ขั้น | ทำอะไร | แตะร้านจริงไหม | สถานะ |
|---|---|---|---|
| 0 | เจ้าของกด "เชื่อมต่อ Lazada" ที่ `/admin/platform-accounts` | — | รอเจ้าของ (หมดอายุตั้งแต่ 5 ส.ค. 2026) |
| 1 | ต่ออายุกุญแจอัตโนมัติ + ดึงสินค้าที่ลงไว้บน Lazada เข้า `/master/platform-catalog` | อ่านอย่างเดียว | ✅ ทำแล้ว |
| 2 | ลงสินค้าใหม่ (ส่งรูป → สร้างสินค้า → เก็บรหัส) จากหน้า 📤 ลงสินค้าบนแพลตฟอร์ม | เขียน | ยังไม่ทำ |
| 3 | ส่งสต๊อก/ราคา (ผ่านระบบซิงค์สต๊อก compare → dry_run → live) | เขียน | ยังไม่ทำ · ต้องมียอดตั้งต้นจริงก่อน |
| 4 | ดึงออเดอร์อัตโนมัติ + จอง/ตัดสต๊อก | — | ภายหลัง |

## กุญแจ (ขั้น 1)

- access_token อยู่ได้ ~7 วัน · refresh_token ~30 วัน (ข้อมูลจริงร้าน IG) → ไม่มีใครต่อ = หลุดเงียบ
- `lib/lazada.ts` `lazConnHealth(meta)` → none / connected / expiring (≤ 7 วัน) / expired · มี test
- `app/api/lazada/shared.ts`: `lazTokenOrReason` (ต่ออายุถ้าใกล้หมด · คืนเหตุผลภาษาคนเมื่อใช้ไม่ได้) · `refreshLazConn` · `ensureLazToken` (แบบเดิม คืน null)
- ตัวต่ออายุ `/api/cron/lazada-token` — Vercel Cron วันละครั้ง (`30 0 * * *` = 07:30 ไทย · vercel.json) · ต่ออายุทุกร้านที่ยังไม่หมด · บันทึกผลใน `audit_logs` (entity_type `platform_credentials`) · คนมีสิทธิ์ `products.platforms.edit` เรียกเองได้ (`?dry=1` = ดูอย่างเดียว)
- `/api/lazada/status` คืน `health` + `days_left` · `connected` = ใช้ได้จริงเท่านั้น (เดิมขึ้น "เชื่อมต่อแล้ว" ทั้งที่หมดอายุ)
- ⚠️ **การต่ออายุไม่ยืดอายุ refresh_token** (วัดจริง 2026-11-13: ตัวต่ออายุทำงานทุกเช้า แต่ IG `refresh_expires_at` ค้างที่ 10 ธ.ค. · days_left 29→28→27) → เจ้าของต้องกดเชื่อมใหม่ทุก ~30 วัน (หน้าตั้งค่า/หน้าสินค้าบนแพลตฟอร์มเตือนล่วงหน้า 7 วัน)
- **ด่าน 1 ร้าน = 1 แบรนด์ ตอนเชื่อมต่อ** (2026-11-13 · `lazShopConflict` ใน `lib/lazada.ts` + `/api/lazada/callback`) — เทียบ seller_id (ไม่มี = short_code) กับแถว `stage=connected` ทุกแบรนด์ · บล็อก 2 แบบ ไม่บันทึก token ใด ๆ + จด audit `blocked`:
  - `shop_connected_to_other_brand` — เลือกแบรนด์ A แต่ล็อกอินร้านที่เชื่อมอยู่กับแบรนด์ B (เช่น เลือก Louis Montini แต่ล็อกอินบัญชี IG)
  - `brand_has_other_shop` — แบรนด์นี้เชื่อมร้านอื่นอยู่ แต่ล็อกอินอีกร้าน (เช่น ต่ออายุ IG แต่เผลอล็อกอินร้าน LM) · ตั้งใจเปลี่ยนร้าน = กด ตัดการเชื่อมต่อ ก่อน
  - เชื่อมไม่สำเร็จก็จด audit (`failed`) แล้ว — ดูย้อนหลังได้ว่าเคยลองแล้วติดอะไร (actor `lazada_oauth`)

## แอป Lazada ต่อแบรนด์ (2026-11-13)

เหตุ: แอปกลาง "IG International ERP" เป็น **Seller In-house APP** → Lazada รับเฉพาะร้านที่อยู่ใน whitelist ของแอป (เจอจริง: Louis Montini ล็อกอินถูกบัญชีแล้วได้ "The specified seller short code is invalid. Please add the seller code into your app's whitelist on the App Management -> Auth Management page") → Louis Montini สมัครแอปของตัวเอง

- **เก็บ:** `platform_credentials.app_key` / `app_secret` (migration `202612070100` · secret เข้ารหัส secret-box · ตาราง RLS ไม่มี policy = service role อ่านได้อย่างเดียว) · แยกจาก `meta` เพราะ meta ถูกเขียนทับทั้งก้อนตอนเชื่อม/ต่ออายุ/ตัดการเชื่อมต่อ
- **ว่าง = แอปกลาง (env)** ทำงานแบบเดิมทุกอย่าง (IG ไม่ต้องทำอะไร)
- **ใช้แอปไหน:** `lib/lazada.ts` — `LazApp {key, secret}` · `LazGateway = string | LazTarget` (ฟังก์ชันเรียก Lazada ทุกตัวรับ gateway แบบนี้) · `lazTarget(url, app)` · `LazTarget` เก็บแอปใน private field + `toJSON`/`toString` คืนแค่ URL (กัน secret หลุดทาง JSON) · `lazAuthUrl` / `lazExchangeToken` / `lazRefreshToken` รับ `app`
- **shared:** `loadLazApp` · `loadLazConn` คืน `app` ด้วย · `lazConnTarget(conn)` · `lazTokenOrReason`/`ensureLazToken`/`loadLazListingLive` คืน gateway ที่พกแอปแล้ว → route เดิมไม่ต้องแก้ · ถอดรหัส secret ไม่ได้ = `LAZ_APP_BROKEN` (ไม่แอบใช้แอปกลางแทน)
- **จุดที่ใช้แอปของแบรนด์:** oauth/start (client_id) · callback (แลก token) · ต่ออายุ (cron + ตอนเรียก API) · sync-orders · ทุก route ที่ผ่าน `lazTokenOrReason`
- **ตั้งค่า:** หน้า `/admin/platform-accounts` › Lazada › กล่อง "แอป Lazada ที่ใช้" (`app/admin/platform-accounts/lazada-app-panel.tsx`) → `PUT/DELETE /api/lazada/app` (สิทธิ์ `products.platforms.manage_accounts` · audit `own_app` set/cleared + changes ไม่จดค่า secret) · `/api/lazada/status` คืน `own_app {app_key, secret_ok}` / `default_app_ready` / `app_locked` (ไม่คืน secret)
- **กติกา (pure · test):** `planLazAppSave` / `planLazAppClear` / `lazAppLocked` — เชื่อมร้านอยู่ (stage=connected แม้หมดอายุ) = เปลี่ยน/ล้างแอปไม่ได้ (token ผูกกับแอป) แก้ได้แค่ secret ของแอปเดิม · App Secret ว่าง = ใช้ของเดิม (App Key เดิมเท่านั้น)
- **ขั้นตอนเจ้าของ (แอปของแบรนด์):** open.lazada.com (บัญชีนักพัฒนาของแบรนด์) › Apply หมวด Seller In-house APP → รออนุมัติ → Create App · Callback `https://erp-platform-playground.vercel.app/api/lazada/callback` → คัดลอก App Key + App Secret ใส่ในกล่องด้านบน (ห้ามส่งทางแชท) → กด เชื่อมต่อ Lazada → ล็อกอินบัญชีผู้ขายของแบรนด์

## ดึงสินค้าบนร้าน (ขั้น 1)

- `POST /api/lazada/sync-products {brand_id, offset?, run_started_at?}` (`products.platforms.edit`) — `/products/get` filter=all ทีละ 50
  - **ดึงหลายครั้งต่อกัน** (2026-11-10): Lazada ตอบ ~10 วิต่อหน้า (วัดจริง) → ครั้งหนึ่งไม่เริ่มหน้าใหม่หลัง 30 วิ แล้วคืน `next_offset` · หน้าเว็บเรียกต่อเองจนครบ (`done`) พร้อมแสดงความคืบหน้า
  - Lazada ตอบผิดพลาด → server ลองซ้ำ 1 ครั้ง (ถ้ายังไม่เกิน 20 วิ) · หน้าเว็บลองซ้ำอีก 1 ครั้ง · ยังไม่ได้ = หยุดพร้อม **บอกเหตุผลจาก Lazada** (`stop_reason`) และจำจุดค้าง กดอีกครั้ง = ดึงต่อจากตรงนั้น (ภายใน 25 นาที)
  - 🐛 เดิมเริ่มตัวแรกทุกครั้ง + error หน้า 3 แล้วเงียบ → IG ได้ 100/232 กดซ้ำก็ได้ 100 เดิม
  - ป้าย "ไม่อยู่บนร้านแล้ว": ครั้งสุดท้ายจบครบ + จำนวนที่บันทึกตั้งแต่เริ่มรอบ (`seenSince`) ≥ ยอดที่ Lazada รายงาน → `markMissingSince` (ตัวที่ไม่ถูกบันทึกในรอบนี้) · รอบเก่ากว่า 30 นาที = เริ่มรอบใหม่ (ไม่ติดป้าย)
- แปลงด้วย `lazProductToCatalogItem` (เก็บรหัส/ชื่อ/สถานะ/ราคา/สต๊อกต่อ SKU ใน `raw.lazada` · ไม่เก็บ HTML/รูป)
- บันทึกด้วยของกลาง `lib/platform-catalog-sync.ts` `upsertCatalogListings`: upsert ตาม item_id · จับคู่อัตโนมัติเฉพาะรหัสตรง (SKU ลูก > Parent) · ไม่ทับคู่เดิม · ไม่แตะ "ไม่ต้องจับคู่"
- ที่เหลือให้ตัวเดาคู่ (`lib/platform-match-suggest`) เสนอในหน้า สินค้าบนแพลตฟอร์ม (การ์ด "รอยืนยัน")

## ข้อควรรู้จาก Lazada

- รูปต้องย้ายไปเครื่อง Lazada ก่อนสร้างสินค้า (MigrateImage) · เปลี่ยนราคา ≥ 80% → สินค้ากลับไปรอตรวจ (QC)
- UpdatePriceQuantity ครั้งละ ≤ 50 (แนะนำ 20) · ช่วงแคมเปญใหญ่ (9.9 / 11.11 / 12.12) Lazada มักปิด API ส่งสต๊อก/ราคาชั่วคราว
- หมวดที่จับคู่ไว้ 8 หมวด เป็น leaf ในต้นไม้ API ทั้งหมด (เช็ก 2026-10-28) · 6938 = Fashion Accessories > Accessories > Belts (ใช้ได้ทั้งชาย/หญิง)
- error ของ Lazada → ภาษาคนด้วย `lazErrorText(e)` (lib/lazada · มี test) · `lazApiGet` โยน `LazApiError` (message เดิม + `code`) — ผู้เรียกเก่าอ่าน `.message` ได้เหมือนเดิม

## แก้สินค้าบน Lazada จากลิ้นชักสินค้าบนร้าน (`/master/platform-catalog`)

เจ้าของเลือกจาก widget 2026-11-10: ใช้ลิ้นชักตัวเดียวกับ LINE · เปิดทีละเฟส · เฟสที่แตะร้านจริงทดสอบ 1 สินค้าก่อนเสมอ

| เฟส | ทำอะไร | แตะร้านจริงไหม | สถานะ |
|---|---|---|---|
| 1 | ลิ้นชักโชว์ข้อมูลเต็มจาก Lazada (ชื่อ · แบรนด์ · หมวด · รายละเอียด · จุดเด่น · รูป · ชื่อตัวเลือก · ราคาปกติ/ราคาลด+ช่วงวัน · สต๊อก · สถานะต่อตัวเลือก · กล่อง · เหตุผลที่ถูกปัดตก) + ปุ่ม "ดึงตัวนี้จาก Lazada" | อ่านอย่างเดียว | ✅ 2026-11-10 |
|   | ↳ หมวดโชว์เป็นชื่อภาษาไทยเต็มเส้นทาง (จาก `platform_category_options` · `lazCategoryName` ใน app/api/lazada/shared.ts · ตอบมากับ listing-detail เป็น `category_name`) · ไม่รู้จักหมวด = โชว์รหัสแทน | อ่านอย่างเดียว | ✅ 2026-11-24 |
| 2 | แก้ชื่อ/รายละเอียด/จุดเด่น (`/product/update`) + เปิด/ปิดขาย ทั้งสินค้าหรือทีละตัวเลือก (`/product/deactivate` · เปิดกลับ = update `Status active`) | เขียน | ✅ deploy be5b647b + c1aea79b · **ทดสอบกับร้านจริงผ่าน 2026-11-10** (แก้ชื่อ TWD · ปิด→เปิด LB-01) |
| 3 | ราคา/ราคาลดต่อตัวเลือก (`/product/price_quantity/update` ชุดละ 20 · **ไม่ส่ง Quantity**) · ไม่ยอมส่งราคาที่ขยับ ≥ 80% | เขียน | ✅ deploy 7ca6125a · **ราคาปกติทดสอบกับร้านจริงผ่าน 2026-11-10** (LB-01 36→37 · ราคาลด 19 คงเดิม) · ราคาลด “ไม่มีกำหนด” ผ่าน (LB-01 ลด 19→20) · ราคาลดแบบมีวันยังไม่ทดสอบ |
| 4 | รูปสินค้า/รูปตัวเลือก (`/image/migrate` → update) + น้ำหนัก/ขนาดกล่อง | เขียน | ✅ deploy 1e020eaf · **ทดสอบกับร้านจริงผ่านบางส่วน 2026-11-10** (LB-01 เปลี่ยนปก · น้ำหนัก 0.1→0.11 · เพิ่มรูปจากระบบ · ลบรูป) · รูปตัวเลือก ยังไม่ทดสอบ |
| — | สต๊อก (รอเลิก BigSeller) · เพิ่ม/ลบตัวเลือก · เปลี่ยนหมวด/แบรนด์ | — | ยังไม่ทำ |

**เฟส 1 (ดูอย่างเดียว):**
- `GET /api/lazada/listing-detail?listing_id=` (`products.platforms.view`) → ดึงสด `/product/item/get` (`lazGetItem`) ไม่บันทึกอะไร · `POST {listing_id}` (`products.platforms.edit`) = ปุ่ม "ดึงตัวนี้จาก Lazada" → อัปเดตสำเนาย่อ (`raw.lazada` · ชื่อ · ราคา · สถานะ · ล้างป้าย "ไม่อยู่บนร้านแล้ว" ถ้าเจอ) ด้วยตัวแปลงเดียวกับตอนดึงทั้งร้าน
- กฎแปลง `lib/lazada-listing-edit.ts` (pure + test · ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน — **ห้าม import lib/lazada** เพราะมีโค้ดเซ็นคำขอ): `lazadaListingView` · `lazSkuLabel` (ชื่อตัวเลือกจาก saleProp เช่น "สี: Black") · `lazImageList` (รูปเป็น array หรือข้อความ JSON) · `lazDateText` · `lazStatusBadge`
- ข้อมูลเต็ม (รูป/HTML) **ไม่เก็บในระบบ** → ดึงสดทุกครั้งที่เปิด · สำเนาย่อเพิ่มช่อง `label` ต่อ SKU (ดึงทั้งร้านครั้งถัดไปก็ได้) → ตาราง "ตัวเลือกบนร้าน ↔ SKU" โชว์สี/ไซซ์แทนรหัส
- UI: `components/platform-catalog/lazada-listing-panels.tsx` (แท็บข้อมูล/รูป/ตัวเลือก + ป้ายสถานะหัวลิ้นชัก) · หัว/แท็บจับคู่/ประวัติ ใช้ร่วมกับ LINE ใน `listing-drawer` · HTML รายละเอียดผ่าน `sanitizeRichHtml`

**เฟส 2 (แก้ร้านจริง · ถามก่อนเสมอ · สิทธิ์ `products.platforms.publish`):**
- แท็บข้อมูล: ชื่อ (≤ 255) · จุดเด่น = textarea บรรทัดละข้อ (`highlightsToLines` ↔ `linesToHighlights` → `<ul><li>`) · รายละเอียด = RichTextEditor (รูปต้องเป็นโดเมน Lazada `slatic.net/lazcdn.com/alicdn.com` ไม่งั้นไม่ให้ส่ง) → แถบท้าย "บันทึกขึ้น Lazada" → ป๊อปก่อน → หลัง
- `POST /api/lazada/listing-edit {listing_id, before, edit}`: ดึงสดก่อน → ร้านต่างจาก `before` = **409 ไม่ส่งทับ** (คืนข้อมูลล่าสุดให้ฟอร์มเริ่มใหม่) → `planLazadaEdit` → `lazUpdateProductXml` (SKU ครบตามลำดับเดิม + **สถานะเดิมทุกตัว** · ชื่อ escape · HTML ใน CDATA) → ดึงกลับตรวจชื่อ/สถานะ SKU/Pending QC → สำเนาย่อ → audit `lazada_listing_edit`
- `POST /api/lazada/listing-display {listing_id, open, sku_ids?}`: `planLazadaDisplay` ข้ามตัวที่อยู่สถานะนั้นแล้ว · ปิดทั้งสินค้า = deactivate ระบุแค่ ItemId · ปิดบางตัว = ระบุ SkuId · เปิด = update ตั้ง active เฉพาะตัวที่สั่ง ตัวอื่นคงเดิม → ดึงกลับตรวจ → audit `lazada_listing_display`
- UI: สวิตช์หัวลิ้นชัก = ทั้งสินค้า · ปุ่ม "เปิด/ปิด" ต่อแถวในแท็บตัวเลือก · ปุ่มดึงตัวนี้ปิดไว้ระหว่างมีที่แก้ค้าง · ราคา/รูป ยังดูอย่างเดียว
- `lazApiPost` แบบ SDK ทางการ: พารามิเตอร์ระบบ + sign ใน URL · payload ในเนื้อคำขอ · ลายเซ็นคิดจากทั้งหมด · ไม่มี `code` ในคำตอบ = ถือว่าไม่สำเร็จ
- ✅ ยืนยันกับร้านจริง 2026-11-10 (เจ้าของกดเอง):
  - แก้ชื่อ TWD #5470525337 → XML update ผ่าน · ไม่โดนรอตรวจ · 7 SKU ราคา/สต๊อก/สถานะคงเดิม (ส่ง SkuId+SellerSku+Status ไม่ล้างช่องอื่น)
  - ปิด→เปิด LB-01 #5470445358 → deactivate (ระบุแค่ ItemId) ผ่าน · update Status active ผ่าน (ดึงสดยืนยัน Active · ราคา 36/19 คงเดิม)
  - 🐛 กดปิดแล้วเปิดติดกัน (~5 วิ) → Lazada รับ แต่ดึงกลับไม่ได้ → เดิมโชว์ "ปิดขาย" ค้าง · แก้ c1aea79b: `refetchLazItem` ลองซ้ำ 0.8/2 วิ + log เหตุผล · ไม่ได้ = แสดง/เก็บตามที่สั่ง (`lazViewAfterWrite` / `lazRawAfterStatus`) + เตือนให้กด "ดึงตัวนี้จาก Lazada" · audit `optimistic: true`
- ยังไม่มีใครลอง: แก้รายละเอียด HTML / จุดเด่น · ปิด/เปิดทีละตัวเลือก (deactivate ระบุ SkuId)

**เฟส 3 ราคา (แก้ร้านจริง · ถามก่อนเสมอ):**
- แท็บตัวเลือก & ราคา: MoneyInput ราคาปกติ/ราคาลด + DateInput ช่วงวันต่อแถว (กรอบม่วง = แก้แล้ว) · แถบแก้หลายตัว `applyLazadaBulkPrice` (ราคา · ราคาลด · ลด % · ช่วงวัน · ติ๊กบางตัว/ทุกตัว) · ปุ่ม "บันทึกขึ้น Lazada" เดียวกับข้อมูลสินค้า (ส่งข้อมูลก่อน แล้วราคา · ป๊อปรวมทั้งสองส่วน)
- `POST /api/lazada/listing-prices {listing_id, before, edit}`: ดึงสด → ตัวที่แก้ถ้าราคาบนร้านต่างจาก before = 409 · ตัวที่ไม่ได้แก้ใช้ค่าบนร้าน (ไม่ย้อนของคนอื่น) → `planLazadaPrices` → `lazPriceQuantityXml` ชุดละ 20 → ดึงกลับตรวจ → สำเนาย่อ → audit `lazada_listing_prices` (sent/planned/error) · ชุดพลาดบางชุด = 207
- กฎ: ราคาขยับ ≥ 80% ไม่ส่ง · ≥ 50% เตือน · ราคาลดต้อง < ราคาปกติ · ลดไม่เกิน 80% · ต้องมีช่วงวัน · วันจบยังไม่ผ่าน · ล้างราคาลด = ยังไม่รองรับ (ไม่รู้วิธีที่ Lazada รับ) · ราคาปกติใหม่ต่ำกว่าราคาลดเดิม = ไม่ผ่าน
- รูปแบบส่ง: ส่ง `Price` คู่ `SalePrice` เสมอ (ตัวอย่างทางการ) · วันที่ `YYYY-MM-DD HH:mm` (เริ่ม 00:00 / จบ 23:59 · วันเดิม = เวลาเดิมจาก Lazada) — คู่มือรุ่นเก่า: เวลาปัดทีละ 15 นาที · ไม่มี Quantity เลย
- ✅ 2026-11-10 16:43 เจ้าของแก้ LB-01 ราคาปกติ 36→37: ส่งแค่ Price ผ่าน · ราคาลด 19 คงเดิม · สต๊อก/สถานะไม่เปลี่ยน · ดึงกลับยืนยันทันที
- ✅ 2026-11-10 17:02 ราคาลด “ไม่มีกำหนด” (เจ้าของขอ · ราคาลด LB-01 บนร้านไม่มีวัน): ส่ง SalePrice 20 + แท็กวันว่าง + Price คู่ → ผ่าน ดึงกลับยืนยัน 20 · ช่วงวันไม่บังคับแล้ว (ว่าง = ไม่มีกำหนด · มีแต่วันเริ่ม = ไม่มีวันจบ · มีแต่วันจบ = เริ่มวันนี้) · ปุ่ม “ตั้งเป็นไม่มีกำหนด” + ติ๊กในแถบแก้หลายตัว
- ⚠️ ยังไม่ยืนยัน: ราคาลดแบบมีวัน (`YYYY-MM-DD HH:mm`) · เปลี่ยนราคาลดที่มีวันให้เป็นไม่มีกำหนด (ล้างวันเดิมจริงไหม — ระบบเตือนไว้)

**เฟส 4 รูป + กล่อง (แก้ร้านจริง · ถามก่อนเสมอ):**
- ของกลางใหม่ `components/platform-catalog/listing-images` (ลงทะเบียน listing-images): `ListingImageGrid` (ลากเรียง/ปก/ลบ/เพิ่มจากระบบ) + `ListingImagePicker` + `useSystemImages` — ลิ้นชัก LINE ย้ายมาใช้ตัวเดียวกัน (หน้าตาเดิม)
- แท็บรูป Lazada แก้ได้ ≤ 8 รูป · แท็บตัวเลือก โหมด "รูป · น้ำหนัก · กล่อง": เปลี่ยนรูปแรกของตัวเลือก + น้ำหนัก (กก.) / ยาว·กว้าง·สูง (ซม.)
- กฎ (`planLazadaEdit` images + `planLazadaSkuMedia`): รูป 1–8 · ลิงก์ต้องเป็น Lazada (`slatic.net/lazcdn.com/alicdn.com`) หรือ `r2:` · ลบรูป = เตือน (คู่มือ: แทนได้ ลบไม่ได้) · รูปตัวเลือกต้องครบทุกตัว → ส่งรูปของทุกตัว · กล่อง > 0 และ ≤ 300
- `POST /api/lazada/listing-edit` รับ `sku_before/sku_edit` เพิ่ม · รูป `r2:<key>` → ฝาก `/image/migrate` (ลิงก์ `/api/r2-image?key=…&w=1500&sq=1` = JPG 1500×1500 พื้นขาว · วัดจริง 188KB 1.7 วิ) ทีละรูป · ฝากไม่ผ่าน = หยุด ไม่แก้สินค้า → update (`<Images>` นอก Skus · `<Images>`/`package_*` ใน Sku) → ดึงกลับเทียบจำนวนรูป → audit (`migrated`)
- ✅ 2026-11-10 17:39 เจ้าของทดสอบ LB-01: เปลี่ยนปก (4 รูป เรียงใหม่) ผ่าน · น้ำหนัก 0.1→0.11 (`package_weight` ใน Sku) ผ่าน · ดึงกลับยืนยันทั้งคู่ · หลังจากนี้ route เทียบลำดับรูป + ค่ากล่องที่ส่งด้วย (เดิมนับแค่จำนวนรูป)
- ✅ 2026-11-10 19:09 เพิ่มรูปจากระบบ 1 รูปที่ LB-01: ฝาก `/image/migrate` ผ่าน (migrated 1) → update 4→5 รูป ผ่าน · ดึงกลับครั้งแรกโดน "Api access frequency exceeds the limit (ban 1 วิ)" → `refetchLazItem` ลองซ้ำแล้วได้ → ยืนยัน 5 รูป
- ✅ 2026-11-10 19:16 ลบรูป LB-01 5→4: ส่งชุดที่สั้นลง → ดึงกลับเห็น 4 รูปตรงลำดับ = **Lazada ลบรูปได้** (คู่มือที่ว่า "แทนได้ ลบไม่ได้" ไม่ตรงกับของจริง) → เลิกเตือนก่อนส่ง (route ยังเทียบจำนวน/ลำดับหลังส่ง)
- ⚠️ ยังไม่ยืนยัน: รูปตัวเลือก

**เฟส A (เจ้าของขอ 2026-11-10 · widget 4 เรื่อง → เลือก A ก่อน) — รูปส่งเสริม + รูปตัวเลือกหลายรูป · deploy e3d09ba2 · ยังไม่ทดสอบกับร้านจริง:**
- รูปส่งเสริม = `attributes.promotion_square_image` (1:1 · ≥ 330 แนะนำ 1000 · พื้นขาว/โปร่งใส · array ≤ 1) + `promotion_long_image` (3:4 · ≥ 750×1000) — ไม่ใช่ `promotion_whitebkg_image` (ไม่มีในคู่มือ) · ต้องเป็นลิงก์ Lazada · สัดส่วนผิด = Lazada ทิ้งเงียบ ๆ แต่ update สำเร็จ
  - แท็บรูป: กล่อง "รูปภาพส่งเสริมการขาย" (จัตุรัส: รูปบนร้าน/ระบบ · แนวตั้ง: ระบบเท่านั้น) → ฝากด้วย `/api/r2-image?key=…&w=1000&sq=1` / `&w=750&pad=34` (pad=34 ใหม่ = 3:4 พื้นขาว JPEG) · ล้าง = ยังไม่รองรับ
  - XML: `<promotion_square_image>ลิงก์</promotion_square_image>` ใน Attributes (คู่มือเขียนแบบ JSON array ไม่บอกรูปแบบ XML) → route ดึงกลับเช็ก `view.promoSquare/promoLong` ไม่เห็น = เตือน (ถ้าไม่ติดเลย ให้ลองส่งแบบ JSON payload)
- รูปตัวเลือก ≤ 8 รูป: แท็บตัวเลือก → โหมดรูป → กดรูปในแถว → ป๊อป `ListingImageGrid` + `ListingImagePicker` (showShop) · "ใช้รูปชุดนี้กับทุกตัวเลือกสีเดียวกัน" (`lazApplyImagesToGroup` · ค่าชั้นแรกจาก saleProp = `LazadaSkuView.groupValue`)
  - กฎ: ใส่รูปได้เฉพาะชั้นตัวเลือกแรก (Variation1) ที่ไม่ใช่ไซซ์ (`view.imageVariation.isSize`) · รูปครบทุกตัว · ส่งแล้วเทียบจำนวนรูปต่อตัวเลือก
  - ปุ่ม "ใช้รูปทั้งหมดของ SKU นี้" (2026-11-15) ในป๊อปรูปตัวเลือก: จับคู่รหัส SKU บนร้าน = รหัส SKU ในระบบ (ไม่สนตัวพิมพ์) → แทนด้วยรูปทั้งหมดของ SKU นั้น (≤ 8 · รวมรูปตัวสี) · ข้อมูล `GET /api/product-platforms?parent_sku_id=&with=sku_images` (`useSystemImages(id, { withSkuImages: true })` → `skuImages`)
- ถัดไป (รอเจ้าของ): เฟส B ข้อมูลเฉพาะ (`/category/attributes/get` · ส่ง `en_name` · ช่องจำเป็นขาด = Lazada ไม่ให้แก้สินค้า · brand_id ดูอย่างเดียว) + ประกัน (`warranty_type` / `warranty` / `product_warranty`) + ห่อของขวัญ (`gift_wrapping` Yes/No · Lazada เปิดให้เฉพาะร้านที่อนุญาต) · เฟส C ให้ AI เลือก (ลงทะเบียน `ai.platform_attrs` ในศูนย์ AI)

**เฟส B — แท็บ "ข้อมูลเฉพาะ" + ประกัน + ห่อของขวัญ (เจ้าของสั่ง 2026-11-10) · deploy f9da76a4 · ยังไม่ทดสอบกับร้านจริง:**
- รายการช่อง = `/category/attributes/get` ของหมวดสินค้า (ดึงสดเมื่อเปิดแท็บ · `GET /api/lazada/category-attributes` เดิม) → `lazAttributeFromApi` เพิ่ม `choices{name,en}` / `attribute_type` / `is_key_prop` (`options` เดิมคงไว้ให้ /admin/lazada-categories)
- แสดงเฉพาะช่องระดับสินค้าที่ไม่ใช่ตัวเลือกขาย/ชื่อ/รายละเอียด/ยี่ห้อ/รูป (`lazAttrEditable`) · กลุ่ม: ข้อมูลเฉพาะ / การรับประกัน (`warranty_type` `warranty` `product_warranty`) / ห่อของขวัญ (`gift_wrapping` Yes/No — หมวดไม่ส่งมา = เติมให้ `lazAttrDefsWithExtras`)
- ค่า: ส่ง **en_name** (`lazNormAttr` รับชื่อไทย/อังกฤษ) · โชว์ชื่อไทย (`lazAttrDisplay`) · เลือกนอกรายการ (select) = ไม่ผ่าน · ล้างค่า = ยังไม่รองรับ · ช่องจำเป็นว่าง = เตือน + กรอบแดง (Lazada ไม่ให้แก้สินค้าที่ช่องจำเป็นไม่ครบ) · ยี่ห้อดูอย่างเดียว
- ส่งทาง `POST /api/lazada/listing-edit` (`attrs_before`/`attrs_edit` · เฉพาะช่องที่แก้ · ร้านเปลี่ยน = 409) → `<Attributes><ชื่อช่อง>…` → ดึงกลับเทียบค่า (ไม่ตรง = เตือน เช่น ห่อของขวัญไม่ได้รับอนุญาต)
- ⚠️ ยังไม่ยืนยัน: Lazada รับ en_name ผ่าน XML · multiSelect คั่น "," · gift_wrapping ร้านเราได้รับอนุญาตไหม
- ถัดไป: เฟส C ให้ AI เลือก (ลงทะเบียน `ai.platform_attrs` ในศูนย์ AI · เลือกได้เฉพาะในรายการ · โชว์ เดิม → แนะนำ ให้กดใช้)

**กติกา Lazada ที่ต้องระวังตอนทำเฟส 2–4** (สำรวจจาก JSON ของคู่มือ open.lazada.com 2026-11-10):
- `/product/item/get` ใช้ `item_id` เท่านั้น (seller_sku เลิกรองรับแล้ว)
- `/product/update`: ต้องมี `SkuId` ทุก SKU · ⚠️ คู่มือบอกสถานะ SKU "ค่าเริ่ม = active" → **ต้องส่งสถานะเดิมของทุก SKU ไปด้วยเสมอ** (ไม่งั้นตัวเลือกที่ปิดอยู่อาจเปิดเอง — IG ปิดอยู่ 48 ตัว) · ส่ง SKU ครบตามลำดับเดิม (ส่งสลับ Lazada เรียงตัวเลือกใหม่) · รูปลบไม่ได้ ทำได้แค่แทน · ล้างช่องด้วย `d_description`/`d_short_description` · คำตอบอาจได้ `item_status = Pending QC` (ตรวจภายใน 24 ชม.) · Lazada แนะนำห้ามใช้ตัวนี้แก้ราคา/สต๊อก/ปิดขาย
- `/product/price_quantity/update`: ≤ 50 SKU/ครั้ง (แนะนำ 20) · `Quantity` = สต๊อกรวม → ไม่ส่ง (BigSeller ซิงค์อยู่) · ราคาลดมี `SaleStartDate/SaleEndDate`
- รูป: jpg/png · ≤ 3MB · ด้านละ 330–5000px · ≤ 8 รูป/ชุด · ต้องเป็นลิงก์ของ Lazada (error 4138 = รูปภายนอก) → ฝากด้วย `/images/migrate` (≤ 8 · ได้ `batch_id` → `/image/response/get`) · รูปในระบบอาจเป็น webp ต้องแปลงก่อน · "No White Background" เป็นเหตุผลปัดตก QC
- ช่วงแคมเปญ: ประกาศ 11.11 (2026-10-30) ปิด update/ราคา/รูป **10 พ.ย. 19:30–20:30 และ 23:30–00:30 (เวลาไทย)** · error 998 = ปิดระบบ · 501 `THD_IC_ERR_F_IC_ABILITY_PG_00x` = ตัวเลือกร่วมแคมเปญ แก้ไม่ได้ · 12.12 น่าจะมีประกาศแบบเดียวกัน
- ราคาเปลี่ยน ≥ 80% → QC: อยู่ในคู่มือรุ่นเก่า (lazada-sellercenter.readme.io) ไม่มีในคู่มือปัจจุบัน — ยังถือเป็นกฎไว้ก่อน
- เพดานเรียก: แอป Online 10 ล้านครั้ง/วัน · เกิน = ถูกแบน ~14 ชม. · ApiCallLimit = รอแล้วลองใหม่ (1→2→4→8 วิ)

## สร้างสินค้าใหม่บน Lazada + ลงทุกร้านในครั้งเดียว (เฟส A+B · 2026-11-10)

เจ้าของขอ "เพิ่มสินค้าใหม่ทุกที่ทีเดียว" → เฟส A (ตัวสร้าง Lazada · ดูก่อนส่ง) + B (ตัวช่วยลงหลายร้านพร้อมกัน) · ไม่แตะร้าน · เฟส C = เปิดลงจริง (หลัง Lazada เลิกปิดการสร้างสินค้าช่วงแคมเปญ)

- **รูปแบบคำขอ** (อ่านคู่มือทางการ 2026-11-10: API `/product/create` + "Create a product" + "Custom sales attributes"):
  - payload JSON `{Request:{Product:{PrimaryCategory, Images{Image[]}, variation{variation1..2{name,hasImage,customize,options{option[]}}}, Attributes{name,description,short_description,brand,...}, Skus{Sku[{SellerSku,quantity,price,special_price,package_*,saleProp{...},Images}]}}}}`
  - ชั้นตัวเลือก = ช่อง `is_sale_prop` ของหมวด (color_family / size) หรือกำหนดเอง (`customize:true` ชื่อ ≤ 15) · ≤ 2 ชั้น · ค่า ≤ 20 ตัวอักษร · ≤ 50 ค่า · ซ้ำไม่ได้ (4112) · รูปต่อตัวเลือกเฉพาะชั้น 1 ที่ไม่ใช่ size และต้องครบทุก SKU
  - รูป ≤ 8 ต้องเป็นของ Lazada (4138) · รายละเอียดใส่รูปได้เฉพาะลิงก์ Lazada · พัสดุบังคับ (ทศนิยม ≤ 2 · ≤ 40 กก. · กว้าง+ยาว+สูง ≤ 300) · `brand` (เก่า) / `brand_id` — ร้าน IG ใช้ "No Brand" · ร้าน LM (LazMall) ใช้ "Louis Montini" (ดูหัวข้อ "แบรนด์ที่ส่ง" ด้านล่าง)
  - ตอบกลับ `{item_id, sku_list[{seller_sku, sku_id, shop_sku}], item_status}` · ไม่มีช่องสร้างแบบปิดขาย → สร้างแล้ว `/product/deactivate` (ค่าเริ่ม "ปิดไว้ก่อน")
- **ตัวประกอบข้อมูลตัวเดียว** `lib/lazada-create-plan.ts` (`planLazadaCreate` · pure + เทสต์ `lib/__tests__/lazada-create-plan.test.ts`) — ใช้ทั้งดูก่อนส่งและลงจริง (ห้ามประกอบที่อื่น) · ตัวโหลด `app/api/lazada/create-product/load.ts` (ช่องของหมวดดึงสด `lazGetCategoryAttributes`)
  - ร่าง Lazada: `title/description/category_path` + extra `lazada_images` (ref `r2:<key>`/ลิงก์) · `lazada_highlights` (บรรทัดละจุดเด่น) · `lazada_weight` · `lazada_variation {color|option|code: {name, customize}}` · `lazada_attrs`
  - ราคา = ราคาเต็ม + ราคาลด (ราคาขาย) · ไม่มีราคาเต็ม = ราคาขายเป็นราคาปกติ · ตัวขายไม่มี → ตัวสี · สต๊อก 0
  - **รูปตัวเลือก หลายรูป (เจ้าของขอ 2026-11-15 "lazada ลงได้หลายรูปให้ดึงมาหมดเลย")**: ต่อ SKU ≤ 8 = ปกตัวสี → รูปแกลเลอรีทั้งหมดของ SKU (+ ของตัวสี) จาก `erp_playground_attachments` (`lib/sku-gallery-images` · ⭐ ก่อน → ลำดับที่ลากไว้) · SKU ที่ค่าชั้นแรกเดียวกัน (สีเดียวกันหลายไซซ์) ได้ชุดเดียวกัน · เกิน 8 = 8 รูปแรก + เตือน
    - เลือกเอง: แถวตัวเลือกในหน้าดูก่อนส่งโชว์ "N รูป" (หรือ "8/12 รูป") → กด = ป๊อปลากเรียง/ตั้งปก/เอาออก (เหลือ ≥ 1) + เพิ่มคืนจากรูปที่ยังไม่ส่ง → ร่าง extra `lazada_sku_images {รหัส SKU: [ref]}` (เขียนให้ทุกตัวในกลุ่ม · "กลับไปใช้รูปอัตโนมัติ" = ลบรหัสออก)
    - ข้อมูลจริง 2026-11-15: SKU เปิดใช้ 12,162 · มีรูปแกลเลอรี ≥ 1 = 5,916 · ≥ 2 = 235 · > 8 = 26 · asset_usages (product_sku) ไม่มีรูปที่แกลเลอรีไม่มี
- **API** `GET /api/lazada/create-product?parent_sku_id=` (ดูก่อนส่ง) · `POST {parent_sku_id, display}` **ปิดไว้** (`LAZADA_CREATE_LIVE=false` ใน `lib/platform-create-registry`) — ลำดับเมื่อเปิด: กันซ้ำ → ล็อก 3 นาที → `/image/migrate` พร้อมกันทีละ 3 (`r2:` = `/api/r2-image?…&w=1500&sq=1` · maxDuration 300 เพราะรูปตัวเลือกอาจเป็นร้อยรูป) → `lazCreateProduct` → รหัสในร่าง + รายการบนร้าน (จับคู่) → ปิดขาย → audit `lazada_create`
- **หน้าจอ** `components/platform-listing/lazada-create-preview.tsx` (แท็บ Lazada ในตัวช่วยลงสินค้า) — ใช้ของกลาง `ListingImageGrid/ListingImagePicker` · `LazadaAttrField` (export จาก lazada-listing-panels) + `useLazadaAttrDefs` · `PlatformCategoryPicker`
- **รอบ LY22 (เจ้าของทดสอบ LY22 แล้วเลือก "รายละเอียดแบบ B + ข้อเสนอ 1-5" · 2026-11-20 · ให้เหมือน Shopee ใช้ชิ้นส่วนร่วม):**
  - **ตารางตัวเลือกกลาง** `components/platform-listing/listing-variant-table` (ตัวเดียวกับ Shopee) — โชว์รูปทุกรูปของตัวเลือก ไม่พับ (ชี้ = รูปใหญ่ · กด = ป๊อปจัดรูปเดิม) · แก้ราคาต่อแถว → `extra.lazada_prices {sku_id: บาท}` (ราคาลด = ราคาขายถ้าต่ำกว่า) · ชื่อสีเริ่มจาก `skus_v2.color_platform_th` ("ดำ (01)") เลือก/พิมพ์ใหม่ → `extra.lazada_option_names {sku_id: ชื่อ}` · สต๊อกล็อก 0 · ไม่แก้ระบบ
  - **ช่องของหมวด** = ร่าง → ค่าเริ่มต้นของร้าน/ข้อมูลสินค้า (`lib/listing-attr-defaults` · ui_config `listing_attr_defaults_lazada_<brandId>` · ระบบ: Condition = New · Warranty Type = Warranty by Seller · Warranty Period = จากช่องรับประกัน (แปลอังกฤษ "1 เดือน" → 1 Month) · Warranty Policy = แม่แบบอังกฤษที่แก้ได้ `{warranty_en}`) → ที่เดาไว้ `extra.lazada_attr_guess {at, ai, by, values}`
    - สินค้าไม่มีรับประกัน → Warranty Type / ประเภทการประกัน = ไม่มีประกัน อัตโนมัติ (ทั้ง Shopee/Lazada · ข้อ 3)
    - **AI เดาให้เองตอนเปิดครั้งแรก (ข้อ 2):** AI (`fetchAiAttrHits` ของกลาง attr-suggest-box → POST /api/ai/attr-fill) ก่อน แล้วจับคำฟรีเติมช่องที่เหลือ → บันทึกลงร่างครั้งเดียว (เปิดใหม่ไม่เดาซ้ำ · ไม่เสียซ้ำ) · ส่งพร้อมตอนลง ป้าย "AI เดา · ตรวจก่อน" · "ไม่เอาค่าที่เดา" = ล้าง (ย้อนได้) · ตัวเลือก Lazada เป็นอังกฤษ จับคำจากรายละเอียดไทยแทบไม่เจอ จึงให้ AI ก่อน
    - ตัวแปลงช่อง Lazada ↔ รูปแบบกลาง = `lib/lazada-attr-fields` (ตัวเลือกจับได้ทั้งชื่อโชว์และค่าอังกฤษ)
  - **รายละเอียด** = กล่องกลาง `components/platform-listing/listing-description-box` แบบ B: ปกติโชว์หน้าตาบนร้าน (ขึ้นบรรทัด/บรรทัดว่างตามจริง · ตัดบรรทัดเอง ไม่ล้นขวา) กด "แก้" = ช่องพิมพ์สูงตามข้อความ + นับตัวอักษร
  - **รูปในรายละเอียด (ข้อ 5):** ค่าเริ่ม = รูปสินค้าทั้งหมด (≤ 20) ต่อท้ายข้อความ · เลือก/เรียง/เอาออก/"ไม่ใส่รูป" → `extra.lazada_desc_images [ref]` (`[]` = ไม่ใส่) · payload ใส่ `<img src="r2:…">` แล้ว route ฝากรูป `/image/migrate` แทนลิงก์ในรายละเอียดให้ (`lazCreateImageRefs` / `lazCreateResolveImages` อ่านรูปในรายละเอียดด้วย)
  - บันทึกลงร่างทุกปุ่ม → แจ้งผลมีปุ่ม "ย้อนกลับ" (คืนร่างก่อนหน้า)
  - **🐛 แก้ 2026-11-20 (เจ้าของถาม "ทำไมรายละเอียดไม่ดึงจาก Parent SKU · รูปรายละเอียดยังไม่ดึง"):**
    - Platform Description ในป๊อป Parent SKU = **คำนวณสด** (lib/computed-text) ไม่ได้เขียนกลับคอลัมน์ → คอลัมน์ `platform_description` เป็นค่าเก่าจาก Odoo (LY22: ยังมีข้อความ Larkspur #21) และตัวเตรียมร่างคัดลอกค่าเก่านั้นลงร่าง
    - แก้: ตัวโหลด Shopee/Lazada ดึงค่าสด `loadParentComputedTexts(admin, ids, "platform_description")` (lib/spec-export-server · ตัวเดียวกับส่งออกสเปก/ป๊อป) · เลือกด้วย `pickListingDescription`: ร่างที่แก้เอง → ค่าสด → คอลัมน์เดิม · ร่างที่ตรงกับคอลัมน์เก่า = สำเนาอัตโนมัติ ไม่นับ
    - รูปในรายละเอียดอัตโนมัติ = **รูป Description ของ Parent SKU** (asset_usages module=parent_sku_description เรียงตามที่จัด · `loadDescriptionImageKeys` ใน lib/description-images) · ไม่มี = รูปสินค้าทั้งหมด · ข้อมูลจริง: 45 รุ่นมีรูป Description (252 รูป)
    - ✅ แก้ที่ต้นทางแล้ว 2026-11-21: ระบบเขียน Platform Description ล่าสุดลงคอลัมน์ (ตอนบันทึก Parent SKU + ทุกคืน + เติมย้อนหลัง) → ลง LINE / TikTok · ตัวเตรียมร่าง · เช็กข้ามร้าน · เว็บร้าน ได้ข้อความล่าสุดด้วย — docs/parent-computed-sync.md
- **ทะเบียนตัวสร้าง** `lib/platform-create-registry.ts` — LINE live · Lazada ดูก่อนส่ง · ร้านใหม่ (Shopee/TikTok/Amaze) = เพิ่มแถว + หน้าดูก่อนส่งของร้านนั้น
- **ตัวช่วยลงสินค้า**: ขั้น 1 ร้านลงจริงได้ / ดูก่อนส่งได้ (บอกเหตุผล) / ร้านอื่น · ขั้น 2 แท็บต่อร้าน · ขั้น 3 ลงทุกร้านรอบเดียว (ร้านที่ยังไม่ live = บันทึกร่าง) · ทางเข้าใหม่: แท็บแพลตฟอร์มของ Parent SKU ปุ่ม "ลงทุกร้าน" + ติ๊กหลายรุ่นในหน้า Parent SKU (ติ๊กทุกร้านที่มีตัวสร้างให้)
- **เฟส C — ลงจริงสำเร็จครั้งแรก 2026-12-07:** PK40 (LM) → Lazada #16407434976 ปิดขาย · 2 ตัวเลือก · ฝากรูป 26 รูป · จับคู่สินค้าให้แล้ว · ผ่านตัวเชื่อม Claude (publish_listing) · Material ต้องเป็นตัวเลือกของ Lazada (“PU Leather” ไม่ใช่ “PU”) · แบรนด์ LM ส่ง "Louis Montini" ผ่าน (เดิม No Brand → C025) · **เดิม:** (เปิดแล้ว 2026-12-03 · 936e5441): `LAZADA_CREATE_LIVE = true` (เจ้าของสั่ง "เปิดและทดสอบ" แล้วบอก "ไว้ทีหลัง") → ตัวที่แนะนำทดสอบ: IG `PIN-10` (2 ตัวเลือก) / `PIN9` (3) แบบปิดไว้ก่อน · ⚠️ ยังไม่เคยส่ง `/product/create` จริง — JSON payload / variation block / ปิดขายหลังสร้าง ต้องยืนยันกับร้าน
  - แบรนด์: คู่มือบอก `brand` จะเลิกใช้ ให้ใช้ `brand_id` (GetBrandByPages) — ตอนนี้ยังส่ง `brand` เป็นชื่อ (ดูหัวข้อถัดไป) · ฝากรูป/ดึงกลับใช้ `lazWithRetry` (ตัวสร้างสินค้าไม่ลองซ้ำเอง กันสร้างซ้ำ)
- **แบรนด์ที่ส่ง (2026-12-04 · KCPB018 โดนปัด `E500 brandProp: C025` "แบรนด์ของร้านค้ายังไม่ถูกลงทะเบียนภายใต้แบรนด์ของ LazMall"):**
  - สาเหตุ: เดิมส่ง "No Brand" ทุกร้าน — ร้าน LM เป็น LazMall ต้องใช้แบรนด์ที่ลงทะเบียน ("Louis Montini") · (ชื่อ "Louis Montini(หลุยส์ มอนตินี่)" เป็นของ Shopee ไม่ใช่ Lazada · ชื่อแบรนด์ใน ERP = "Louis Montini")
  - ตอนนี้: ของกลาง `lib/shop-brand-names.ts` (`resolveShopBrand` · เทสต์ `lib/__tests__/shop-brand-names.test.ts`) เลือกชื่อตามลำดับ
    1) ร่าง `extra.lazada_brand` (`"none"` = No Brand · ข้อความอื่น = ชื่อนั้นตรง ๆ) ← ผู้ช่วย Claude `edit_listing_draft shop=lazada brand=…`
    2) ตั้งต่อแบรนด์ ui_config `shop_brand_names` = `{ brands: { <brand_id>: { lazada?, shopee?, tiktok? } } }` — หน้า /master/brands ปุ่ม ⋯ → "ชื่อบนร้าน" (เจ้าของเลือกแบบ A + ข้อ 1,2,3 · `app/master/brands/shop-names-modal.tsx` · API `/api/brands/shop-names` GET `products.platforms.view` / PUT `products.platforms.edit` · ช่องว่างโชว์ค่าอัตโนมัติ + มาจากไหน · บันทึกแล้วย้อนกลับได้ · audit `source: shop_brand_names` + changes)
    3) ชื่อที่สินค้าเดิมของแบรนด์นี้บน Lazada ใช้มากที่สุด (`platform_catalog_listings.raw->lazada->>brand` · 300 รายการล่าสุด) — ข้อมูลจริง: LM "Louis Montini" 1,218 · IG "No Brand" 232 → ร้าน IG ส่ง No Brand เหมือนเดิม
    4) ชื่อแบรนด์ใน ERP ตัดข้อความในวงเล็บ
  - หน้าดูก่อนส่ง (ตัวช่วยลงสินค้า) โชว์ชื่อ + "มาจาก" (`preview.brand.{value, src, from, noBrand}`) + ปุ่ม อัตโนมัติ / No Brand / พิมพ์ชื่อ → ร่าง `extra.lazada_brand` (ย้อนกลับได้ · `BrandEditor` ใน lazada-create-preview) · **แบรนด์ใน ERP ไม่เปลี่ยน** (ใช้บอกว่าส่งร้านบัญชีไหน)
  - `publish_listing` เจอข้อความปัดเรื่องแบรนด์ (`isLazadaBrandRejected` ใน lib/lazada-create-plan) → ตอบ `brand_fix` ให้ AI ถามชื่อที่ลงทะเบียนแล้วตั้งในร่าง
  - TikTok ใช้ชื่อจากของกลางเดียวกัน (ตั้งค่า → ชื่อ ERP ตัดวงเล็บ) ไปค้นแบรนด์ของร้าน · Shopee ยังใช้รหัสแบรนด์จากสินค้าแบบบนร้าน (ต้องมีรหัส ไม่ใช่ชื่อ) — ชื่อ Shopee ที่ตั้งไว้ใช้หาสินค้าแบบที่แบรนด์ตรง (app/api/shopee/create-product/load.ts)

## ค่าธรรมเนียมต่อออเดอร์ (อ่านอย่างเดียว · 2026-11-23)
- `lazGetOrderTransactions` (lib/lazada.ts) เรียก `/finance/transaction/details/get` · `trans_type=-1` · `start_time`/`end_time` = YYYY-MM-DD (วันสั่ง−1 ถึงวันนี้ เวลาไทย) · `trade_order_id` · ไล่หน้า 500 แถว
  - Lazada ไม่รับ `trade_order_id` (คำตอบมีคำว่า param/invalid) → ดึงตามช่วงวันแล้วกรองเลขออเดอร์เอง
- แปลง: `lazIncomeOf` / `lazFinanceRows` / `lazFeeLabel` (lib/lazada-orders.ts · pure + เทสต์) — รับชื่อช่องทั้งแบบใหม่ (`fee_name` `amount` `order_no` `paid_status`) และแบบเอกสารเก่า (`Transaction Type` `Amount` `Order no` `Paid Status`)
- ใช้ที่ `GET /api/platform-orders/income?id=` → จำใน `raw.lazada_income` 6 ชม. (ยังไม่ตัดรอบ = 1 ชม.) · หน้า/แผงรายละเอียดออเดอร์ › การชำระเงิน
- ⚠️ ยังไม่เคยทดสอบกับร้านจริง — ถ้าขึ้น "ดึงค่าธรรมเนียมจาก Lazada ไม่ได้: …" ให้ดูข้อความนั้นก่อน (ชื่อพารามิเตอร์/ช่วงวัน)

## 🔑 สิทธิ์เชื่อมร้านหมดทุก 30 วัน + แจ้งเตือน (2026-12-03)
- **ข้อมูลจริง:** กุญแจใช้งาน (access) 7 วัน → ตัวตั้งเวลา `/api/cron/lazada-token` ต่อให้ทุกวัน 07:30 · แต่ `refresh_expires_at` **ไม่ยืดเมื่อต่ออายุ** = หมดตายตัว 30 วันนับจากวันกดเชื่อม (IG เชื่อม 10 พ.ย. → หมด 10 ธ.ค. 13:23 · LM 13 พ.ย. → 13 ธ.ค. 13:32) → ต้องกด "เชื่อมต่อ Lazada ใหม่" (ล็อกอิน Seller Center) ทุกเดือน
  - แหล่งภายนอก (ยังไม่ยืนยันกับคู่มือทางการ): แอปโหมดทดสอบ = access 7 วัน · แอปเปิดใช้จริง (live) = access 30 วัน / refresh 180 วัน → ถ้าส่งแอปให้ Lazada ตรวจผ่าน จะเชื่อมใหม่แค่ทุก 6 เดือน (เจ้าของต้องเช็กสถานะแอปที่ open.lazada.com)
- **แจ้งเตือน** (เจ้าของเลือก widget ข้อ 1–4): `lib/platform-connection-alerts.ts` (pure + เทสต์) — เหลือ 7 · 3 · 1 · 0 วัน = เตือนครั้งเดียวต่อเกณฑ์ · ต่ออายุไม่สำเร็จ = เตือนทุกวัน · Lazada + Shopee (Shopee ใช้ `refresh_expires_at` = ตัวที่หมดก่อนระหว่างตัวต่ออายุกับสิทธิ์ร้าน ≤ 365 วัน) · TikTok ไม่หมด
  - ส่ง: กระดิ่ง `platform.connection_expiring` (กฎแจ้งเตือน · ไม่ตั้ง = แอดมิน) + LINE กลุ่มหลัก ข้อความเดียว (สวิตช์ `platform_connection_expiring` ในศูนย์ LINE) · ลิงก์ `/admin/platform-accounts` · `?dry=1` ไม่ส่ง

## 🐛 PK40 (2026-12-07): ข้อมูลเฉพาะของหมวดบันทึกแล้วแต่ตัวตรวจยังบอกขาด + Claude บอก "Lazada ยังไม่เปิด"
- **สาเหตุ 1:** ตัวเชื่อม Claude (edit_listing_draft) บันทึกค่าตามชื่อที่ส่งมา (`Material` = ชื่อที่โชว์) แต่ตัวตรวจ/ตัวส่งอ่านด้วยชื่อในระบบ (`material`) → หาไม่เจอ · listing_draft_fields ของ Lazada ไม่บอกชื่อในระบบ/ตัวเลือก
- **สาเหตุ 2:** ค่าในช่องเลือกจากรายการ (singleSelect/multiSelect) ที่ไม่ตรงตัวเลือก ถูกส่งดิบ (lazNormAttr คืนค่าเดิม) → นับว่ากรอกแล้ว แต่ Lazada จะปัดตอนสร้าง
- **สาเหตุ 3:** prepare_listing บอก "พร้อม" จากตัวตรวจพื้นฐานของตัวสร้างร่าง (ไม่รู้ช่องบังคับของหมวด) · คำอธิบาย publish_listing ยังเขียน "Lazada: not open yet" ทั้งที่ประตูส่งอ่าน `LAZADA_CREATE_LIVE` (เปิดแล้ว)
- **แก้:** `lib/lazada-listing-edit` เพิ่ม `lazAttrFindDef` (ชื่อในระบบ/ชื่อที่โชว์ ไม่สนตัวพิมพ์) · `lazAttrValueProblem` (ไม่อยู่ในตัวเลือก → บอกตัวเลือก · ตัวเลข) · `lazAttrRekey` (ย้ายคีย์ชื่อที่โชว์ → ชื่อในระบบ)
  - `planLazadaCreate`: อ่านร่างผ่าน `lazAttrRekey` (PK40 ใช้ได้ทันทีไม่ต้องบันทึกใหม่) · ค่าที่ Lazada ไม่รับ = ไม่ส่ง + ช่องบังคับขึ้นเป็นข้อขาด (บอกตัวเลือก) / ช่องไม่บังคับ = เตือน · `preview.attrs.invalid`
  - ตัวเชื่อม Claude: listing_draft_fields ส่งช่อง Lazada ครบ (name/label/ตัวเลือก/ค่าปัจจุบัน/ปัญหา) · edit_listing_draft ตรวจชื่อ+ค่ากับช่องจริงก่อนบันทึก (แบบ Shopee/TikTok) · prepare_listing ใช้ตัวตรวจเดียวกับตอนส่ง (≤ 10 สินค้าต่อร้าน) · คำอธิบาย publish_listing อัปเดต
