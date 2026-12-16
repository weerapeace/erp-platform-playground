# AI อ่านรูปสินค้าเติมข้อมูล (product-photo-read) — 2026-12-16

## ใช้ทำอะไร
ให้ AI ดูรูปสินค้า (รูปสินค้า · รูปรายละเอียด · รูปขนาด) แล้วเดาข้อมูลให้: ชื่อ · สี · วัสดุ · จุดเด่น · ขนาด กว้าง×ยาว×สูง · วงใน · น้ำหนัก
คนเห็นเป็นสีฟ้า "AI เดา" ติ๊กเลือกก่อนใส่ แล้วค่อยกดบันทึกเอง — AI ไม่บันทึกอะไรเอง

## ใช้เมื่อไหร่
- ฟอร์มสินค้าใหม่หน้านับสต๊อก (ProductFormModal) — มีรูปแล้วกด "AI อ่านรูป"
- หน้า `/inventory/count/new-items` (สินค้าใหม่รอรูป) — ฝ่ายถ่ายรูปใส่รูป 3 แบบ แล้วกด "กรอกข้อมูล / AI อ่านรูป"
- สินค้าเก่าที่ข้อมูลไม่ครบ — วางปุ่มในหน้าสินค้า ส่งค่าปัจจุบัน (`current`) แล้ว `onApply` ใส่ลงฟอร์ม (ทีละตัว · ดูตัวอย่างก่อนบันทึกเสมอ)

## ห้ามใช้เมื่อไหร่
- แก้หลายสินค้าลงฐานข้อมูลทีเดียวโดยไม่มีหน้าตัวอย่าง — ห้ามรันชุดเอง
- อ่านบิล/ใบเสร็จ (มีตัวอ่านบิลแล้ว) · หาสินค้าจากรูป (ใช้ image-embeddings)

## ชิ้นส่วน
| ไฟล์ | ทำอะไร |
|---|---|
| `components/product-photo-read/index.tsx` | `ProductPhotoReadButton` (ปุ่ม + AiPriceTag + ป๊อปเทียบ) · `aiTone` (ช่องนี้ยังเป็นค่าที่ AI เดาไหม) |
| `lib/product-photo-read.ts` | ของล้วน: แบบรูป 3 แบบ · `guessSlots` เดาแบบรูปจากชื่อไฟล์/ลำดับ · `normalizePhotoRead` กรองคำตอบ AI · คำสั่ง AI |
| `lib/product-photo-read-server.ts` | `readProductPhotos` ดึงรูปจาก R2 → ย่อ 1024px → aiChat (gpt-4.1-mini) |
| `app/api/ai/product-photo-read/route.ts` | POST `{ images:[{key,slot}], colors, type?, name? }` → `{ fields, error }` |

## ตัวอย่าง
```tsx
<ProductPhotoReadButton
  images={[{ key: "stock-count/abc.jpg", slot: "product" }, { key: "stock-count/def.jpg", slot: "size" }]}
  colors={colors.map((c) => c.name)}
  current={{ color: draft.color, size_l: draft.size_l }}
  onApply={(f) => setDraft({ color: f.color ?? draft.color })} />
```

## สิทธิ์ / ราคา / audit
- สิทธิ์ API: `products.edit` หรือ `stock.view`
- ศูนย์ AI key `ai.product_photo_read` (ปิดได้ที่ศูนย์ AI) · ~0.3–0.8 บาท/ครั้ง · ป้ายราคาอยู่ข้างปุ่มเสมอ
- ไม่มี audit ในตัว (ไม่บันทึกเอง) — การบันทึกลง audit ที่ API ของฟอร์มที่เรียกใช้

## ข้อจำกัด
- ขนาดตอบเป็น ซม. · ไม่มีไม้บรรทัด/ตัวเลขในรูป = ไม่เดาขนาด · สีต้องตรงรายการสี ไม่งั้นบอกเป็น "AI เห็นสี …" ให้เลือกเอง
- รูปสูงสุด 6 รูป/ครั้ง

## เกี่ยวข้อง: สินค้าใหม่จากรอบนับ
- หน้านับ: "เพิ่มสินค้าใหม่" = ใส่ชื่อชั่วคราว + จำนวน ได้รหัส NEW-xxxx → ปุ่ม "พิมพ์ป้าย" (`openTempLabelPrint` ใน components/barcode-print/open.ts)
- ค้นจากรูปว่ามีของเดิมไหม: `/api/inventory/count/new-product` op `photo_match` (image-embeddings) → "ใช่ตัวนี้" = รวมจำนวนเข้า SKU เดิม (link_new_item · ย้อนเองไม่ได้ มีหน้ายืนยัน)
- อนุมัติสร้าง SKU: รูปเรียง รูปหลัก → รูปสินค้า → รายละเอียด → ขนาด · ทำลายนิ้วมือรูปหลัก (สแกนจากรูปจำได้) · รอบทดลองนับ = สร้าง SKU จริงไม่ได้

## ส่งฝ่ายถ่ายรูป (งาน /tasks) — เจ้าของตอบข้อ 2.2 (2026-12-16)
- แต่ละชิ้น NEW เลือกได้: **ส่ง · สร้างงานใหม่** / **ส่ง · เพิ่มเข้างานที่มีอยู่** (CreativeTaskPicker · เช่น ทำเป็นชุดเดียวกัน) / **ไม่ส่ง · สต๊อกอย่างเดียว** (ไม่ขาย · สร้าง SKU ได้โดยไม่ต้องมีรูป) / ยังไม่ตัดสิน
- ติ๊กหลายชิ้นในหน้า `/inventory/count/new-items` แล้วส่งทีเดียว (components/select-mode)
- งานใหม่ = ประเภท "สินค้าใหม่" (task_type opt) · ผู้รับผิดชอบว่าง ฝ่ายรูปรับเอง · 1 ชิ้น = 1 งานย่อย (config.source = stock_count_new_item · ลิงก์กลับมาหน้ารอรูป `?id=`)
- ได้รูปสินค้าแล้ว → งานย่อยของชิ้นนั้นเป็น "ผ่าน" เอง → งานหลักเลื่อนตามกฎกลาง (recomputeTaskStatusFromSubtasks) · งานเดิมที่มีของอื่นด้วย = ติ๊กแค่ส่วนของ NEW
- เปลี่ยนใจ/ย้ายงาน = ยกเลิกงานย่อยเดิมแล้วทำใหม่ · ลบชิ้น = ยกเลิกงานย่อย · คืนกลับ = เปิดใหม่ · รวมเข้า SKU เดิม = ยกเลิกงานย่อย · ทุกครั้งลง audit
- สิทธิ์: งานใหม่ = tasks.create · เพิ่มเข้างานเดิม = tasks.edit · ไม่ส่ง = stock.view · รอบทดลองนับส่งไม่ได้
- โค้ด: `lib/stock-count-photo-task-server.ts` · op `photo_send` ใน `/api/inventory/count/new-product` · สถานะเก็บที่ `erp_stock_count_new_items.data.photo` (ไม่เพิ่มคอลัมน์)
- ไม่ใช้งานย่อยชนิด "images" เพราะชนิดนั้นอนุมัติแล้วส่งรูปเข้า SKU แต่ของใหม่ยังไม่มี SKU
