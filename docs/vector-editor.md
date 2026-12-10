# Vector Editor — คลังไฟล์งานลูกค้า + ตัวแก้ไข (เซสชัน 0)

> หน้า: `/design/vector` (คลัง) · `/design/vector/[id]` (ตัวแก้ไข) · `/design/vector/trash` (ถังขยะ) · กล่อง "ไฟล์ Vector" ในใบสั่งขาย
> แผนทั้งหมด: `docs/vector-editor/HANDOFF.md`

## หลักการ

- **แปลงไฟล์ในเบราว์เซอร์ทั้งหมด** (ฟรี ไม่มีเซิร์ฟเวอร์แปลงไฟล์) — งานหนักทำใน Web Worker + แถบงานเบื้องหลัง (`runBgJob` + `BgJobsDock`)
- **ไฟล์ทั้งหมดอยู่ Google Drive** — ERP เก็บแค่รายการ + ลิงก์
  - `<โฟลเดอร์แบรนด์>/Vector Editor/<SO-xxxx ลูกค้า>/ต้นฉบับ | เวอร์ชัน | ส่งออก` · ไม่ผูกออเดอร์ = โฟลเดอร์ "ไม่ผูกออเดอร์"
- **ต้นฉบับห้ามทับ** — ไฟล์ที่อัปครั้งแรกล็อกอ่านอย่างเดียวใน Drive (contentRestrictions) · แก้แล้วเก็บเป็นเวอร์ชันใหม่เสมอ · API ไม่ยอมให้อัปต้นฉบับซ้ำในงานเดิม

## ข้อมูล

| ตาราง | เก็บอะไร |
|---|---|
| `erp_vector_files` | 1 แถว = 1 งาน · ชื่อ ชนิด แท็ก โน้ต · ผูก แบรนด์ / ใบสั่งขาย (`so_orders`) / ลูกค้า / Design sheet / SKU · ถังขยะ (`deleted_at`) |
| `erp_vector_file_versions` | ต้นฉบับ / เวอร์ชัน / ส่งออก ของแต่ละงาน · รหัสไฟล์ Drive · ขนาด · sha256 · ล็อกไหม |

เปิด RLS ไม่มี policy → อ่าน/เขียนผ่าน `/api/vector-files/*` เท่านั้น

## สิทธิ์

| สิทธิ์ | ทำอะไรได้ | ใครได้ (ค่าเริ่ม) |
|---|---|---|
| `vector.view` | ดูคลัง เปิดไฟล์ | แอดมิน ผู้จัดการ ฝ่ายออกแบบ พนักงาน |
| `vector.edit` | อัป แก้ข้อมูล ย้ายไปถังขยะ กู้คืน | แอดมิน ผู้จัดการ ฝ่ายออกแบบ |
| `vector.export` | เปิดไฟล์/โฟลเดอร์ใน Drive | แอดมิน ผู้จัดการ ฝ่ายออกแบบ |
| `vector.manage` | ลบถาวรตอนนี้ (พิมพ์ชื่อไฟล์ยืนยัน) | แอดมิน ผู้จัดการ |

## ประวัติ (audit)

`vector.upload` · `vector.version` · `vector.open` · `vector.update` (มี `changes`) · `vector.delete` · `vector.restore` · `vector.purge` (by manual / cron)

## ข้อจำกัดไฟล์

SVG · PDF · AI · EPS · DXF · PNG · JPG · ไม่เกิน 200 MB ต่อไฟล์ · ครั้งละไม่เกิน 20 ไฟล์ — ตรวจทั้งนามสกุลและเนื้อไฟล์ (หัวไฟล์) ใน Web Worker ก่อนอัป · ไฟล์ซ้ำ (sha256 หรือ ชื่อ+ขนาด) ถามก่อน

## ถังขยะ

- ลบ = ย้ายไปถังขยะ (ไฟล์ Drive ยังอยู่) · มีปุ่ม "ย้อนกลับ" ในแจ้งผล
- ครบ 30 วัน → cron `/api/cron/vector-trash-purge` (ทุกวัน 10:35 เวลาไทย) ปลดล็อก → ย้ายไฟล์ Drive ไปถังขยะ Drive → ลบรายการ
- ลบถาวรตอนนี้ = `vector.manage` เท่านั้น

## ของกลางที่ใช้

`DriveUploadBox` (ค่าเสริม accept / multiple / prepareFiles / onFileUploaded) · `DataTable` · `ERPModal` · `ConfirmDialog requireTyped` · `askConfirm` · `useToast().undo` · `SoOrderPicker` (ใหม่ใน `components/pickers/master.tsx`) · `CustomerPicker` · `SkuPicker` · `DesignSheetPickerModal` · `BrandSelect` · `runBgJob` + `BgJobsDock`

## ชิ้นส่วนของโมดูล

- `components/vector-editor/upload-box.tsx` — `VectorUploadBox` กล่องอัป (ตรวจไฟล์ + ลงรายการ) ใช้ 3 ที่: คลัง · ใบสั่งขาย · ตัวแก้ไข (อัปเวอร์ชันใหม่)
- `components/vector-editor/edit-modal.tsx` — ป๊อปแก้ข้อมูลไฟล์ (มีย้อนกลับ)
- `components/vector-editor/so-panel.tsx` — กล่องในใบสั่งขาย + ปุ่ม "เปิดใน Vector Editor"
- `components/vector-editor/vector-nav.tsx` — `VectorNav` / `VectorPageLayout` เมนูซ้ายเดียวของทุกหน้า Vector Editor (prop `active`) · PC = แถบไอคอนแคบ 48px (ชี้ = ชื่อ) กางเป็นแผงเต็มได้ จำต่อคน · ตัวกรองของหน้าให้อยู่แถวชิป ไม่ใช่ในเมนู (extra ทำให้เมนูกางค้าง) · มือถือ = แถบล่าง (คลังไฟล์ · ล่าสุด · ฟอนต์ · ถังขยะ · เพิ่มเติม) แทนเมนูล่างของแอปเฉพาะหน้า Vector (`usePhoneBottomBarOverride` ใน playground-shell) · กลับเมนูแอป = เพิ่มเติม → เมนูแอป ERP หรือ ☰ มุมซ้ายบน
- `lib/vector-editor/shared.ts` (ค่าคงที่ + ตัวตรวจไฟล์ pure) · `server.ts` (โฟลเดอร์ Drive + ลบถาวร) · `client.ts` (เรียก API + ตรวจไฟล์) · `file-check.worker.ts`

## เปิดไฟล์ในเบราว์เซอร์ (เซสชัน 1)

ไฟล์ทุกชนิดเปิดในเครื่องผู้ใช้ ไม่ส่งไปเซิร์ฟเวอร์แปลง (D1)

1. โหลดจาก Drive ทีละชิ้น ≤ 3.5 MB: `/api/vector-files/[id]/file?as=raw&v=&range=a-b` (Vercel ตอบได้ ~4.5 MB ต่อครั้ง) — `lib/vector-editor/open.ts`
2. แปลงใน Web Worker `lib/vector-editor/import.worker.ts` + แถบคืบหน้า · Worker/ตัวแปลงโหลดไม่ได้ → แปลงในหน้าแทน
3. ตัวแปลงตามชนิด — `lib/vector-editor/import.ts` `importVectorBytes()`

| ชนิด | ทาง | หมายเหตุ |
|---|---|---|
| SVG | `import-svg.ts` ตรง | กลุ่มชั้นบนสุดที่มีชื่อ = เลเยอร์ · ไม่มี = "เลเยอร์ 1" |
| PDF / AI (PDF-compatible) | `lib/pdf-to-svg.ts` `pdfToSvgPages()` (MuPDF · เปิดครั้งเดียววนทุกหน้า ≤ 30 หน้า) | อ่านชื่อสี spot + ชื่อเลเยอร์ + ฟอนต์ ด้วย `mupdf.Device` · .ai แจ้ง "เลเยอร์มาครบ แต่กลุ่ม/ชื่อชิ้นจะถูกจัดใหม่" |
| EPS / AI รุ่นเก่า | `lib/eps-convert.ts` (Ghostscript → PDF) แล้วเหมือน PDF | ใน Worker ใช้ `importScripts` · .ai ที่ไม่ใช่ PDF แปลงไม่ได้ → ข้อความ `AI_NOT_PDF_MESSAGE` |
| DXF | `lib/pattern-dxf-import.ts` `parseDxfDrawing()` + `dxfDrawingToSvg()` (ตัวอ่านเดิม ต่อยอด) | เส้น/โค้ง/วงกลม/spline/bulge/วงรี/ข้อความ/block · ไม่บอกหน่วย = ถาม · นับเส้นไม่เชื่อม (ค่าเริ่ม 0.1 มม.) + เส้นซ้ำ · DXF ไบนารียังไม่รองรับ |
| PNG / JPG | รูปอ้างอิง 1 ชิ้น | แปลงเป็นเส้น = เซสชัน Trace |

ความปลอดภัย (SVG ลูกค้า): ตัด `<script>` · `foreignObject` · แอนิเมชัน · `on*=` · `javascript:` · ลิงก์ภายนอก · CSS `@import`/`url(http…)` — ตัดแล้วแจ้งเป็นข้อมูล (ไม่ใช่ข้อผิดพลาด)

### รูปแบบข้อมูลหลังเปิดไฟล์ (ให้เซสชัน 2 ใช้ต่อ)

`VectorImportDoc` = `{ kind, pages[], pageCount, images[], fonts[], spots[], layers[], missingLinks[], issues[], dxf?, ms }`

- `pages[i].svg` — SVG ที่กรองแล้ว · **ทุกชิ้นมี `data-vid="v<หน้า>-<n>"`** (ไม่ซ้ำ) · เลเยอร์ = `<g data-layer="ชื่อ">` · ชื่อชิ้น = `data-name` · สี spot = `data-spot` · รูปฝัง = `href="vector-img:<id>"` (แทนด้วย blob URL ตอนแสดง `resolveImageRefs`)
- `pages[i].tree` — `VTreeNode` หน้า > เลเยอร์ > กลุ่ม > ชิ้น (`vid` ตรงกับ `data-vid`) · `named` = ชื่อมาจากไฟล์ · `spot` / `font` / `text` / `imageId` / `missingLink` / `nodes`
- `pages[i].width/height` หน่วย SVG · `mmPerUnit` = มม. ต่อหน่วย (DXF = 1 มม.)
- `images[]` — `{ id, mime, bytes, width, height, page, name }` (bytes จริง ไม่ใช่ base64 — SVG เบาลงมาก)
- `issues[]` — `{ code, level: info|warn|error, title, detail?, items? }` ภาษาคน พร้อมโชว์
- เซสชัน 2 (ทำแล้ว 2026-12-09): ฉาก `lib/vector-editor/scene.ts` อ่าน `page.svg` (DOM = ข้อมูลจริง) + `page.tree` · วาดด้วย Canvas2D (`components/vector-editor/vector-canvas.tsx`) · อ้างชิ้นด้วย `data-vid` · Paper.js ยังไม่ใส่ (ใส่ตอนคำนวณรูปทรง) — รายละเอียด HANDOFF หัวข้อเซสชัน 2

### ฟอนต์

- คลังฟอนต์ = **คลังกลางเดียวกับ Creative Studio** (`gift_card_fonts` · ไฟล์ R2) — เจ้าของเลือกแบบ A (2026-12-07) · หน้า `/design/vector/fonts`
- หมวด `uses`: `engrave` สลัก · `embroider` ปัก · `print` พิมพ์ (`FONT_USES` ใน `lib/creative-studio-type.ts`) · กรองในคลัง + ติ๊กในป๊อปแก้ฟอนต์
- ป้าย "ฟอนต์ไทยเก่า วรรณยุกต์อาจลอย" = `thai_no_gpos` ตรวจตอนอัป (`lib/font-tables.ts` — ไทย + ไม่มีตาราง GPOS · .woff2 ตรวจไม่ได้ = null)
- ฟอนต์ในไฟล์ที่ไม่มีในคลัง (`missingFonts`) → ป๊อปเลือก: ฟอนต์แทน / อัปฟอนต์นั้น / เก็บเป็นเส้น → `erp_vector_files.font_map` (PATCH · audit · ย้อนกลับได้)
- จัดเรียงข้อความไทยตอนแก้ข้อความ = harfbuzzjs (เซสชัน 3b) ไม่ใช้ opentype.js
- สิทธิ์ API ฟอนต์: `studio.*` หรือ `vector.*` (`guardFontAccess` ใน `lib/brand-fonts-server.ts`)

### รูปฝัง

ดาวน์โหลด (ทีละรูป/ทั้งหมด) · บันทึกลงโฟลเดอร์ "ส่งออก" ของงาน (`uploadVectorBlob` + `kind:"export"` — ไม่นับเป็นเวอร์ชัน · audit `vector.export`)

### ชิ้นส่วนเซสชัน 1

- `lib/vector-editor/svg-xml.ts` (อ่าน/เขียน XML ไม่ต้องใช้ DOM — ใช้ได้ใน Worker/Node) · `import-svg.ts` · `import.ts` · `import.worker.ts` · `open.ts`
- `components/vector-editor/use-vector-open.ts` · `structure-tree.tsx` (แผงเลเยอร์ · แก้ได้ตั้งแต่เซสชัน 2) · `vector-canvas.tsx` (ผ้าใบ) · `editor-dock.tsx` (แผงขวา 6 แผง) · `vector-preview.tsx` (เลิกใช้แล้ว ยังไม่ลบ) · `import-panels.tsx` (แจ้งเตือน · สรุปไฟล์ · รูปฝัง) · `missing-font-modal.tsx` · `dxf-unit-modal.tsx`
- ทดสอบ: `lib/__tests__/vector-import.test.ts` (ไฟล์ใน `docs/vector-editor/test-files/`)

## คลังฟอนต์แบบใหม่ (R-D · 2026-12-09)

หน้า `/design/vector/fonts` → `components/vector-editor/fonts/font-library-view.tsx` (PC + มือถือ) · แบบ `docs/vector-editor/design/RedesignFonts.dc.html`

- **ข้อมูล**: ยังเป็นตาราง `gift_card_fonts` เดิม (ใช้ร่วม Creative Studio + การ์ดของขวัญ) — 1 แถว = 1 ไฟล์ = 1 น้ำหนัก · migration `202701240310_font_families.sql` เพิ่ม `family` · `weight` · `italic` · `font_type` (head/modern/hand/script/serif/display) · `covers_thai` + ตาราง `erp_font_favorites` (ฟอนต์โปรดต่อคน)
  - แถวที่ `family` เหมือนกัน (ไม่สนตัวพิมพ์) = ตระกูลเดียวกัน → `groupFontFamilies()` ใน `lib/font-family.ts`
  - ชื่อแถว (`name`) ยังเป็นแบบเดิม เช่น "Kanit Bold" → Studio/การ์ดเห็นเหมือนเดิม ไม่ต้องแก้
- **API**: `GET /api/studio/fonts?meta=1` (+ฟอนต์โปรด + ใช้ในกี่ไฟล์) · `POST /api/studio/fonts` (รับ family/weight/italic/font_type/license เพิ่ม) · `PATCH|DELETE /api/studio/fonts/family` (แก้/ลบ/กู้ทั้งตระกูล · audit ทีละแถว) · `POST /api/studio/fonts/favorites`
- **บันทึกฟอนต์เข้าคลังจากหน้าอื่น** (เช่น สร้างฟอนต์เอง R-E):
  - เบราว์เซอร์: `uploadFontToLibrary(file, { family, weight, italic, fontType, uses, license, from })` ใน `lib/font-library-client.ts`
  - เซิร์ฟเวอร์: `saveBrandFontBytes(admin, bytes, name, byName, { family, weight, italic, font_type, ... })` ใน `lib/brand-fonts-server.ts` (ผู้เรียกเขียน audit เอง)
  - ส่ง `family` ตรงกับตระกูลที่มีอยู่ = เพิ่มน้ำหนักเข้าตระกูลนั้น · ไม่ส่ง = อ่านจากหัวไฟล์ฟอนต์ (`fontNameInfo` ใน `lib/font-tables.ts`) → เดาจากชื่อไฟล์
- **ใช้ในไฟล์ที่เปิดอยู่**: หน้าคลังส่ง `BroadcastChannel("vector-editor")` ข้อความ `{ type: "use-font", font: "upload:<id>", family, weight, fonts: [{ font, weight, italic }] }` — หน้า Editor ต้องรับแล้วตอบ `{ type: "use-font-ack" }` (ยังไม่ตอบ = หน้าคลังบอกให้เปิดไฟล์ก่อน)
- **ใช้ในกี่ไฟล์**: นับจาก `erp_vector_files.font_map` ที่อ้าง `upload:<id>` (ฟอนต์ที่ใส่ในไฟล์ผ่าน Editor ยังไม่นับ จนกว่า Editor จะจดลง font_map หรือคอลัมน์ใหม่)
- ลบ = ลบแบบเก็บไว้ (deleted_at) ทั้งตระกูล + ปุ่มย้อนกลับ · อัปแล้วย้อนกลับ = ย้ายไฟล์ที่เพิ่งอัปลงถังขยะ · แก้ข้อมูลแล้วย้อนกลับได้
- เมนูซ้าย = `VectorNav` กลาง (R-A) · ตัวกรองประเภท/ใช้กับงาน ใส่ในช่อง `extra`
## ผ้าใบ + ปุ่มลัด + Undo (เซสชัน 2)

- `lib/vector-editor/scene.ts` ฉาก · `geometry.ts` เมทริกซ์/กล่อง · `command-history.ts` แกน Undo/Redo เดียว (ทุกการแก้ต้องผ่าน) · `shortcuts.ts` ทะเบียนปุ่มลัด (เพิ่มปุ่มลัดที่นี่ที่เดียว · ป๊อปปุ่มลัดอ่านจากที่นี่) · `bench-gen.ts` ไฟล์ทดสอบความลื่น
- หน้า `/design/vector/bench` วัดความลื่น (ไม่แตะข้อมูลจริง · สิทธิ์ vector.view)
- ตั้งค่าที่จำต่อคน: `vector_editor_layout` · `vector_editor_bg` · `vector_editor_wheel` (useUserPref)
- การแก้ยังไม่บันทึกกลับ Drive (เซสชัน 5) — หน้าขึ้น "ยังไม่บันทึก" + เตือนก่อนปิด

## ส่งออก + คัดลอก (เซสชัน 4 · 2026-12-09)

- **ใช้ทำอะไร:** ส่งงานออกเป็น PNG (พื้นใสได้) · SVG (เวกเตอร์แก้ต่อได้) · PDF (เวกเตอร์ หรือ แบบภาพตรงจอ) — ทั้งหน้า หรือเฉพาะชิ้นที่เลือก · คัดลอกไปวางใน Photoshop (ภาพ) / Affinity · Illustrator (เวกเตอร์) · บันทึกลงโฟลเดอร์ "ส่งออก" ใน Drive ของงาน
- **ทางลัด 3 คลิก:** คลิกชิ้นงาน → "ส่งออก" → "คัดลอก PNG ชิ้นที่เลือก" (300 dpi พื้นใส)
- **ของกลางที่ใช้:** `ERPModal` · `ERPInput` · `toast` · `UploadProgress` · `lib/image-clipboard` (`canCopyImage` / `downloadBlob`) · pdf-lib ใน public/vendor ผ่าน `loadPdfLib` (lib/pdf-merge-engine) · `uploadVectorBlob` (kind export)
- **สิทธิ์:** ปุ่มส่งออกโชว์เมื่อมี `vector.export` · บันทึกลง Drive ต้องมี `vector.edit` (ด่านเดิมของ upload) · ประวัติ `vector.export` ทุกครั้ง (ดาวน์โหลด/คัดลอก = /api/vector-files/[id]/export-log · Drive = upload route)
- **ห้ามใช้เมื่อ:** ต้องการไฟล์ตัดเครื่อง (EPS/DXF/PLT) → เซสชัน 9 · ต้องการข้อความเป็นเส้นใน PDF เวกเตอร์ → ยังไม่ได้ (เลือก PDF แบบภาพ)
- **ข้อจำกัด:** ไล่เฉดสีใน PDF เวกเตอร์ = สีแรก · มาสก์/ฟิลเตอร์ข้าม · ภาพใหญ่เกิน 10000 px/ด้าน หรือ 60 ล้านพิกเซล ลด dpi ให้อัตโนมัติ (บอกในหน้าจอ) · ส่งออกทุกหน้าเป็น PDF ไฟล์เดียวได้ (PNG/SVG ทีละหน้า) · PDF เวกเตอร์แปลงข้อความเป็นเส้นให้ (ฟอนต์ต้องอยู่ในคลังฟอนต์บริษัท · ไม่เจอ = แบบภาพ)
- ไฟล์: `lib/vector-editor/export.ts` (pure) · `lib/vector-editor/export-run.ts` · `components/vector-editor/export-dialog.tsx` · รายละเอียด docs/vector-editor/HANDOFF.md
