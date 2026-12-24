# นับสต๊อกแยกช่อง + เตรียมข้อมูลขาย (S0 — ฐานข้อมูล)

สเปกเจ้าของ: นับสต๊อกจบในหน้าเดียว (สแกน · นับ · ถ่ายรูป · ข้อมูลขาย · ช่องเก็บ · พิมพ์ฉลาก) แบ่งงาน 6 เซสชัน
S0 ฐานข้อมูล (เอกสารนี้) → S1 หน้านับ · S2 เชื่อมผัง 3D · S3 พิมพ์ฉลาก → S4 สินค้าใหม่ → SKU · S5 ตรวจผลต่าง/ปรับยอด

## คำตัดสินของเจ้าของ (2026-12-07)
- บาร์โค้ดฉลาก = **Code128** (รหัส SKU มี `#` `/` เว้นวรรค — Code 39 ใส่ `#` ไม่ได้)
- ช่องเก็บ = รหัสช่องจากผังคลัง 3D (`holderBinCode` เช่น `A-2F-A-03-2-1`) · ยอมให้นับแบบ "ยังไม่มีบนผัง" (`location_code = null`)
- ของในช่องบนผัง 3D อัปเดตตาม **ตอนหัวหน้าอนุมัติ** (S5) — ระหว่างนับไม่แตะ
- ลิงก์ใช้เว็บ ERP ปัจจุบัน · ข้อเสนอที่เอา: สแกนซ้ำ = +1 · ย่อรูปก่อนอัปโหลด · ระบายสีความคืบหน้าบนผัง 3D (S2)

## ตาราง
| ตาราง | ใช้ทำอะไร |
| --- | --- |
| `erp_stock_counts` | รอบนับ (เดิม) · สถานะ `counting` → `applied` / `cancelled` |
| `erp_stock_count_lines` | ผลนับ **1 บรรทัด = รอบ × สินค้า × ช่อง** (unique `uq_scl_item_location`) · เพิ่ม `location_code` `new_item_id` `note` `counted_by` `counted_at` `updated_at` |
| `erp_stock_count_new_items` | สินค้าใหม่ที่ยังไม่มี SKU · รหัสชั่วคราว `NEW-0001` · `data` (ข้อมูลขาย jsonb) · `images` (`[{key, primary}]`) · `status` pending/linked/cancelled · ลบแบบเก็บไว้ `deleted_at` |
| `erp_stock_count_ops` | กันส่งซ้ำ — `client_key` ที่ใช้แล้วต่อรอบ |

- `system_qty` = ยอดในระบบระดับ **SKU × คลัง** (ถ่ายไว้ตอนเปิดรอบ) — ทุกบรรทัดของ SKU เดียวกันมีค่าเดียวกัน · ผลต่าง = **ผลรวมทุกช่อง − system_qty**
- บรรทัดตั้งต้นตอนเปิดรอบ (ไม่มีช่อง · ยังไม่นับ) ถูก "จอง" เข้าช่องแรกที่นับ → ไม่มีบรรทัดซ้ำ

## ฟังก์ชันฐานข้อมูล (service role เท่านั้น — เรียกผ่าน API)
- `erp_stock_count_put_line(count, product | new_item, location, qty, mode 'set'|'add', client_key, actor, note)` — ตัวเดียวที่ใช้บันทึกผลนับ
- `erp_stock_count_scan(count, code, location?, client_key?, actor?)` — สแกน = put_line mode add +1
- `erp_stock_count_link_new_item(new_item, sku)` — ย้ายผลนับทุกช่องไป SKU จริง (ช่องที่ SKU นับไว้แล้ว = รวมยอด) · กดซ้ำได้ผลเดิม
- `erp_stock_count_apply(count)` — **รวมยอดทุกช่องต่อ SKU ก่อน** แล้ว adjust ผ่าน `erp_stock_post_internal` · สินค้าใหม่ที่ยังไม่เชื่อม SKU ถูกข้าม

## API `/api/inventory/count` (POST action)
| action | body | หมายเหตุ |
| --- | --- | --- |
| `put_line` | `count_id, product_id \| new_item_id, location_code?, qty, mode?, client_key?, note?` | หน้าเว็บสร้าง `client_key` ใหม่ทุกครั้งที่ผู้ใช้กดบันทึก แล้วส่ง key เดิมตอนลองใหม่ |
| `scan` | `count_id, code, location_code?, client_key?` | เดิม + ช่อง/กันซ้ำ |
| `save_new_item` | `count_id, item {id?, name?, data?, images?}, client_key?` | ไม่มี id = สร้าง (ได้ `temp_code`) · มี id = แก้ (audit changes) |
| `delete_new_item` / `restore_new_item` | `id` | ลบแบบเก็บไว้ · ผลนับเก็บใน audit แล้วคืนกลับได้ |
| `link_new_item` | `id, sku_id` | ใช้หลังสร้าง SKU จริง (S4) |
| GET `?id=` | | คืน `lines` (มี `location_code`) + `new_items` |

`add_line` รับ `location_code` เพิ่ม · `import_lines` (ยอดจากไฟล์) จับคู่เฉพาะบรรทัดที่ไม่มีช่อง ไม่ทับยอดที่นับแยกช่อง

## S2 ผังคลัง 3D (เสร็จ 2026-12-07)
- จากผัง: เลือกช่อง → **นับช่องนี้** → `/inventory/count?count=<id>&loc=<รหัสช่อง>` · ไม่มีรอบเปิดของโซน → `?wh=<warehouse_id>&loc=<รหัส>` (หน้านับควรชวนเปิดรอบโซนนั้น)
- จากบรรทัดนับ: `layoutBinHref(line.location_code, count.id)` (lib/warehouse-layout) → เปิดผังที่ช่องนั้น + ระบายสีรอบนั้น
- สีความคืบหน้าบนผังอ่านจาก `GET ?id=` · รายละเอียด docs/warehouse-layout-3d.md

## ยังไม่ทำ (เซสชันต่อไป)
- ข้อมูลขายของ **SKU เดิม** บันทึกที่ไหน → S1 ใช้ทางบันทึกสินค้าเดิมของ ERP (ไม่ทำตารางใหม่)
- ยอดอ้างอิงรายช่อง (จากของในช่องบนผัง 3D) · รายการรับ/จ่ายระหว่างนับ → S5

## S1 — หน้านับหน้าเดียว (`/inventory/count` · 2026-12-07)
เจ้าของเลือก: แบบตัวอย่าง + ข้อเสนอ 1 (บันทึกแล้วล้างแค่สินค้า ช่องค้าง) · 2 (มือถือพับข้อมูลขาย) · 3 (เสียง/สั่นตอนสแกน) · 4 (เตือนเมื่อนับไว้ช่องอื่นแล้ว)

- ไฟล์: `app/inventory/count/page.tsx` (รายการรอบ · หัวรอบ · สรุปต่อ SKU + ยืนยันปรับ) · `count-station.tsx` (หน้านับ) · `count-helpers.ts` (กติกา pure + เทสต์ `__tests__/count-helpers.test.ts`)
- ลิงก์เข้า: `?count=<id>&loc=<รหัสช่อง>` (หรือ `?id=`) · `?wh=<คลัง>&loc=` (จากผัง S2 เมื่อยังไม่มีรอบ) = เปิดรอบที่กำลังนับของคลังนั้น หรือชวนเปิดรอบ · ปุ่ม "ดูบนผัง" = `layoutBinHref` · ปุ่ม "พิมพ์ฉลาก" = `openBarcodePrint` (S3 · จำนวนดวง = จำนวนที่นับ) · `loc=` ว่าง = "ยังไม่มีบนผัง" · ไม่ส่ง loc = ใช้ช่องล่าสุดที่จำในเครื่อง (localStorage `stock_count_bin_<count>`)
- สแกน: หารหัสตรงตัวผ่าน `POST /api/pickers/skus {codes}` (รหัส/บาร์โค้ด) · ตัวเดิมซ้ำ = +1 ในฟอร์ม · ตัวใหม่ = ยอดเดิมของช่องนี้ +1 · `NEW-xxxx` = เปิดสินค้าใหม่ · **ยังไม่บันทึกจนกดปุ่ม** (ไม่ใช้ action `scan` แล้ว)
- ปุ่มเดียวบันทึกตามลำดับ: (0) สินค้าใหม่ → `save_new_item` (client_key) → (1) ผลนับ `put_line mode=set` (client_key ใหม่ต่อการกด · ใช้ตัวเดิมตอนลองใหม่) → (2) รูป → (3) ข้อมูลขาย · แจ้งผลแยก 3 ส่วน · ส่วนที่สำเร็จแล้วไม่ส่งซ้ำตอนลองใหม่
- ข้อมูลขาย SKU เดิม = `PATCH /api/master-v2/skus/[id]` (name_th · color(+color_th ถ้าเท่าเดิม) · hardware = สีอะไหล่ · uom_id · list_price · description) · ขนาด = `PATCH /api/master-v2/parent-skus/[id]` (size_length/height/thickness_cm — ใช้ร่วมทุกสี) · ต้องมีสิทธิ์ `products.edit` (ไม่มี = ส่งผลนับได้อย่างเดียว)
- รูป SKU เดิม = `POST /api/attachments` (entity `skus_v2`, image_gallery) + `PATCH /api/attachments/[id]` ตั้งรูปหลัก · รูปสินค้าใหม่ = `uploadPreparedImage` folder `stock-count` → `images[{key,primary}]` · ย่อ ≤1600px ก่อนส่ง (`prepareResizedImage`)
- สินค้าใหม่ `data` = `{color, hardware, size_l, size_h, size_t, uom_id, price, description, scanned_code}` ← S4 ใช้ค่าพวกนี้ตอนสร้าง SKU จริง
- API เพิ่ม: GET `?id=&with_sku=1` คืน `skus` (สรุป SKU ของบรรทัดที่นับแล้ว) · `put_line` ลง audit `count_line_set/update` (changes จาก→เป็น) · `delete_line` ลง audit + คืนบรรทัดเดิม (หน้าเว็บกดย้อนกลับ = put_line ค่าเดิม)
- ยังไม่ทำ (S4/S5): สร้าง SKU จริงจากสินค้าใหม่ + `link_new_item` · หน้าตรวจผลต่างเต็ม/รายการเคลื่อนไหวระหว่างนับ (ตอนนี้มีตารางสรุปต่อ SKU + ปุ่มยืนยันปรับเดิม) · ลบรูปที่บันทึกแล้วทำที่หน้าสินค้า

## ช่องค้น SKU แบบของกลาง + แก้ขนาดชั้นจากการ์ดช่อง (2026-12-18 · เจ้าของเลือก ข้อเสนอ 1 2 3)

- ช่องสแกน/ค้น (`count-scan-box.tsx`): แถวผลค้นใช้ `SkuPickerRow` (แถวเดียวกับ SkuPicker · components/pickers) · "ดูเพิ่มเติม (เหลืออีก N)" + "แสดง x จาก y" · ค้นไม่เจอ / ลิงก์ท้ายรายการ = **ดูสินค้าทั้งหมด** เปิด `SkuMultiPickerModal` (กรอง/จัดกลุ่ม · ติ๊กหลายตัว = ใช้ตัวแรก) · ยิงบาร์โค้ด/Enter เหมือนเดิม
- การ์ดช่องเก็บ (`count-bin-card.tsx`): ปุ่ม "แก้ขนาด <รหัส>" (สิทธิ์ `stock.layout_edit` · คนอื่นเห็นข้อความให้แจ้งหัวหน้า) → `HolderSizeModal` (`count-holder-size.tsx`) → POST `/api/inventory/layout` `set_size {kind,id,levels,bins}`
  - ลดได้เฉพาะเมื่อช่องที่จะหายไม่มีของ/กล่อง (409 บอกช่อง) · ราวตะขอ/ชั้นเลื่อนหลายตู้ = แก้ที่หน้าจัดผัง · ลง audit (`via: count_bin_card`) · ย้อนได้จาก toast.undo (ส่งขนาดเดิมกลับ)
  - ช่องใหม่นับในรอบเดิมได้ทันที (การ์ดโหลดผังใหม่ · ช่องของรอบคิดจากผังสด) · ป้ายช่องพิมพ์ใหม่ที่ผังคลัง

## ลบยอดนับ · กู้คืน · เพิ่มสินค้าใหม่จากรหัสที่พิมพ์ (2026-12-24)
เจ้าของเลือก: แบบ A (ถามก่อนลบ) + ลบหลายแถว · แท็บ "ที่ลบไป" · ปุ่มลบในตารางผลต่าง

- หน้าจอ: `app/inventory/count/count-delete.tsx` — `useCountDelete` (ถาม → ลบ → ย้อนกลับ) ใช้ 3 ที่: ตารางบันทึกในรอบนี้ · ผลต่างยอดนับ · ป๊อปแก้ไข · `DeletedCounts` = แท็บที่ลบไป
- API: `/api/inventory/count/deleted` GET `?count_id=` · POST `delete {count_id, line_ids[]}` / `restore {count_id, audit_ids[]}` (สิทธิ์ `stock.view` · เฉพาะรอบที่ยังนับอยู่) · กติกา `lib/stock-count-delete.ts`
- ของที่ลบเก็บทั้งบรรทัดใน `audit_logs` (`count_line_delete`) · กู้แล้ว = `count_line_restore` · กู้ครบทั้งของดี/เสีย/ตัวอย่าง/โน้ต · ช่องที่นับใหม่แล้วไม่ทับ
- SKU ที่ไม่เหลือยอดนับ → กลับเป็น "ยังไม่นับ" (บรรทัดว่าง) และยอดระบบถ่ายใหม่ตอนนับครั้งหน้า · ยอดนับซ้ำ/คำตัดสินของ SKU นั้นถูกล้าง (เก็บใน audit)
- ⚠️ หน้าจอใหม่ห้ามใช้ `delete_line` เดิม (ย้อนแล้วของเสีย/ตัวอย่างไม่กลับ) → ใช้ `useCountDelete`
- เพิ่มสินค้าใหม่: ข้อความในช่องสแกน → `newItemSeed()` (ไทย/คำเว้นวรรคไม่มีตัวเลข = ชื่อ · นอกนั้น = รหัส SKU) · เช็กรหัสซ้ำก่อน มีอยู่แล้ว = ใช้ตัวเดิม · สแกนรหัสของสินค้าใหม่ซ้ำ = +1
