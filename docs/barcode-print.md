# พิมพ์บาร์โค้ด / QR (ของกลาง)

ระบบพิมพ์ฉลากบาร์โค้ด/QR ตัวเดียวของ ERP — ใช้ทั้งพิมพ์ A4 และม้วนสติกเกอร์ (เครื่องพิมพ์ความร้อน)

| ไฟล์ | ใช้ทำอะไร |
| --- | --- |
| `components/barcode-print/labels.ts` | ค่ากลาง: แบบ A4 (`LABEL_PRESETS`) · แบบม้วน (`ROLL_PRESETS`) · ค่าหน้านับ (`countLabelOpts`) |
| `components/barcode-print/modal.tsx` | ป๊อปตั้งค่าพิมพ์ (`BarcodePrintModal`) — หน้า SKU ที่เลือกหลายตัว |
| `components/barcode-print/open.ts` | เปิดหน้าพิมพ์จากที่อื่นด้วยปุ่มเดียว (`openBarcodePrint`) |
| `app/print/barcode-labels/page.tsx` | หน้าพิมพ์ — ตัวอย่าง · แก้จำนวน · ตั้งค่า · พิมพ์ทดสอบ 1 แถว |
| `app/api/skus/for-print/route.ts` | ดึงรหัส/บาร์โค้ด/ชื่อ/ราคาของ SKU ที่จะพิมพ์ (สิทธิ์ `products.view`) |

## เปิดหน้าพิมพ์จากหน้าอื่น (เช่น หน้านับสต๊อก)

```ts
import { openBarcodePrint, barcodePrintStatus, PENDING_CODE_LABEL } from "@/components/barcode-print/open";

// ในปุ่ม onClick (ต้องเรียกตรงจากการกด ไม่งั้นเบราว์เซอร์บล็อกแท็บใหม่)
const r = openBarcodePrint(rows.map((x) => ({ skuId: x.product_id, qty: x.labelQty })));
if (r.skipped) toast.info(`ข้าม ${r.skipped} รายการที่ยัง${PENDING_CODE_LABEL}`);

// ป้ายในรายการ
barcodePrintStatus(row.product_id) === "pending" ? PENDING_CODE_LABEL : "พร้อมพิมพ์";
```

- `skuId` ว่าง (สินค้าใหม่ยังไม่มี SKU) = **รอรหัส** → ข้าม ไม่ error · SKU เดียวกันหลายช่อง = รวมจำนวน
- ลิงก์ที่ได้: `/print/barcode-labels?skus=<id>:<จำนวน>,…&roll=roll3-40x25` (หน้าพิมพ์ดึงข้อมูลเอง)
- ค่าเริ่มต้น = ม้วน 3 ดวง 40×25 มม. · Code128 · บาร์โค้ด + รหัส + ชื่อ · ไม่มี QR · ไม่มีเส้นตัด
- ถ้าผู้ใช้ตั้งแม่แบบ ⭐ ไว้ในหน้าพิมพ์ → ใช้แม่แบบนั้นแทน (จำในเบราว์เซอร์เครื่องนั้น)

## แบบม้วน 3 ดวง (ทดลอง)
- 40 × 25 มม. · ช่องห่าง 2 มม. ทั้งแนวนอน/ตั้ง · ขอบ 0 · กว้างม้วน 124 มม. · พิมพ์แยกทีละแถว (1 แถว = 1 หน้า)
- ไดรเวอร์เครื่องพิมพ์ตั้งกระดาษ USER = **124 × 27 มม.** (หน้าพิมพ์บอกค่านี้ในแผงตั้งค่า)
- แถวสุดท้ายไม่เต็ม → วางชิดช่องซ้าย ตรงตำแหน่งดวงจริง ไม่ล้นขอบ
- เป็น **ค่าทดลอง** — ต้องเทียบกับม้วนจริง ถ้าเลื่อนให้จูน 🎯 เลื่อน X/Y แล้วบันทึกเป็นแม่แบบ ⭐

## ห้ามใช้เมื่อไหร่
- ใบปะหน้าขนส่ง → `docs/shipping-label.md` · พิมพ์เอกสาร/ตาราง → แผงพิมพ์ (`components/report`)

## ข้อจำกัด
- แม่แบบเก็บใน localStorage (ต่อเครื่อง) ยังไม่แชร์ทั้งทีม
- ไม่มีบันทึกประวัติการพิมพ์ฉลาก (ไม่แตะข้อมูล)
- รหัส SKU ยาวมาก → แท่งบาร์โค้ดถูกย่อให้พอดีดวง 40 มม. อาจสแกนยาก ให้ลองยิงจริงก่อน


## อัปเดต 2026-12-19 — พิมพ์จากหน้านับ/ของใหม่ + หน้าพิมพ์บาร์โค้ด

- **openLabelPrint(items, roll?)** (`open.ts`) — รายการ `{ skuId?, code?, name?, qty, loc?, date? }` · SKU จริงกับรหัสชั่วคราว (NEW-xxxx) ปนกันได้ · รวมตัวซ้ำ · ใช้แม่แบบ ⭐ (defaultPrintOpts)
- **จำนวนดวง 3 แบบ** — `useLabelQtyMode()` + `<LabelQtyModePicker>` (`qty-mode.tsx`): ตามจำนวนนับ/ยอดคงเหลือ · 1 ดวง · ใส่เอง (จำในเครื่อง)
- **ช่องบนฉลากเพิ่ม** — ช่องเก็บ (showLoc) · วันที่นับ (showDate) · ข้อความเพิ่ม (extraText)
- **แม่แบบเก็บในระบบ** — `useLabelTemplates()` (`use-templates.ts`) ↔ `/api/barcode-templates` (china_app_settings `barcode_label_templates` · ⭐ ต่อคน `barcode_tpl_default:<uid>`) · ลบ = เก็บไว้ก่อน + ปุ่มย้อนกลับ · ทุกการแก้ลง audit · แม่แบบเก่าในเครื่องย้ายขึ้นระบบเองครั้งแรก · กติกา pure `lib/barcode-templates.ts` (เทสต์ `lib/__tests__/barcode-templates.test.ts`)
- **ประวัติการพิมพ์** — หน้าพิมพ์เรียก `usePrintLog("barcode_label")` · `<BarcodePrintHistoryButton>` (`print-history.tsx`) แสดงชุดที่พิมพ์ + พิมพ์ซ้ำ · อ่าน `GET /api/print-logs?doc_type=barcode_label&recent=1`
- **จัดหน้าเอง (ลากวาง)** — `<FreeLayoutEditor>` (`free-layout-editor.tsx`) เก็บใน `opts.free` (มม.) · แสดงด้วย `FreeLabel` (`label-view.tsx`) ตัวเดียวกับตอนพิมพ์ · ย้อนกลับ/ทำซ้ำ/เริ่มใหม่/เลิกใช้
- **หน้าพิมพ์บาร์โค้ด** `/inventory/barcode` — ยิง/พิมพ์รหัส หรือเลือกจาก SkuMultiPickerModal ใส่ตะกร้า → พิมพ์ทีละตัว/ทั้งหมด (สิทธิ์ stock.view หรือ products.view)
- **ปุ่มลัดบนหัว + แผงตั้งค่าใหม่ (2026-12-19 รอบ 2)** — `settings-panel.tsx`: `<LabelKindSwitch>` QR / บาร์โค้ด / ทั้งคู่ (จำต่อคน `useUserPref("barcode_label_kind")` ทับแม่แบบตอนเปิด) · `<LabelSettingsPanel>` = แม่แบบ · 1 กระดาษ/ม้วน · 2 ขนาด S–XL (M = ค่าที่จูนไว้กับม้วน · `SIZE_STEPS`) · 3 ข้อความบนฉลาก · 4 จัดหน้าเอง · ขั้นสูง · PC = `Drawer backdrop="none"` (ตัวอย่างทางซ้ายยังเห็น/กดได้) · มือถือ = `BottomSheet` · ค่าเริ่มต้นฉลากใหม่ = QR (`countLabelOpts`)
  - ⚠️ บนเครื่อง dev (React StrictMode) แผ่นล่างบนมือถือปิดเองทันที (useBackClose ยิงซ้ำ) — เว็บจริงไม่เป็น
- **ขนาดตั้งเอง + จัดหน้า (2026-12-19 รอบ 3)** — กระดาษ "ตั้งเอง…" (ม้วน/A4 · กว้าง/สูงดวง · ต่อแถว · ช่องไฟ · กว้างม้วน) · ขนาด S–XL + "ตั้งเอง" (ใส่ตัวเลข mm/pt) · กลุ่ม "3 · จัดหน้า": ขอบ บน/ล่าง/ซ้าย/ขวา + ปุ่มเลื่อนทั้งหน้า 0.5 มม. (Shift = 2) · A4 สำเร็จรูปถูกแปลงเป็นตั้งเองค่าเท่าเดิมตอนเริ่มปรับ (`presetToCustom`)
  - ค่าจัดหน้าจำใน localStorage ของเครื่องนี้ แยกตามขนาดกระดาษ (`barcode_align:<paperKeyOf>`) — เว็บอ่านชื่อเครื่องพิมพ์ไม่ได้ จึงจำตามเครื่องคอม+ขนาดกระดาษ · เปิดแผงตั้งค่า = โชว์เส้นประขอบกระดาษ + กรอบพื้นที่พิมพ์ (จอเท่านั้น ไม่ออกตอนพิมพ์)
- **ปุ่ม "แม่แบบ" บนหัว + แก้ไอคอนหาย (2026-12-19 รอบ 4)** — `TemplateQuickPicker` (ของกลาง Popover) ข้างปุ่มรายการ: เลือกแม่แบบทันที (⭐ ขึ้นก่อน) · ปุ่มโชว์ชื่อแม่แบบเมื่อค่าตรงทุกช่อง · บันทึกเป็นแม่แบบ / จัดการ (เปิดแผงตั้งค่า)
  - ⚠️ `<Icon name>` ที่ไม่มีใน `lib/erp-icons.ts` จะว่างเปล่า (เคยพลาด arrow-right/up/down · layout-columns · hand-move) — เช็กชื่อในไฟล์นั้นก่อนใช้
- **ประเภทบาร์โค้ด 11 แบบ (2026-12-19 รอบ 5)** — `BarcodeFormatSelect` (แผงตั้งค่า + ป๊อปพิมพ์บาร์โค้ดเดิม): Code 128/93/39 · Codabar · EAN-13/8 · UPC-A/E · ITF-14 · ITF · MSI (ตัววาด JsBarcode เดิม ไม่เพิ่ม library)
  - `encodeForFormat` ตรวจรหัส + เติมหลักตรวจสอบ GS1 ให้ (EAN/UPC/ITF-14 ขาดหลักสุดท้าย) · `resolveBarcode` = ใช้ไม่ได้ → Code 128 แทน (`opts.barcodeFallback` ค่าเริ่มต้นเปิด · ปิด = ดวงนั้นไม่มีบาร์โค้ด) · แผงเตือน "x จาก y รายการ ใช้ไม่ได้"
  - แบบ 2 มิติ (Data Matrix/PDF417/Aztec) ยังไม่ทำ — ต้องเพิ่มตัววาดใหม่ (bwip-js)
