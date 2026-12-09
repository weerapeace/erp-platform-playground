# รูปพรีวิวไฟล์งาน (PDF / AI / EPS / PSD) — ของกลาง

> เริ่ม 2026-12-09 (SAMPLE Images รอบ 4) · ใช้ร่วมกับห้องใบเสนอราคา/ใบสั่งขาย (ไฟล์จากลูกค้า)

## ใช้ทำอะไร
ไฟล์งานเปิดในเว็บตรง ๆ ไม่ได้ → ทำ **รูป JPEG ด้านยาวไม่เกิน 2400px** ไว้โชว์แทน การ์ด/ตัวดูรูป/ส่งเข้าใบงานจึงใช้ได้เหมือนรูปธรรมดา ส่วนไฟล์ต้นฉบับเก็บไว้ที่ Google Drive

| ชิ้น | ที่อยู่ | งาน |
|---|---|---|
| `makeFilePreview(file)` | `lib/file-preview.ts` | ทำรูปพรีวิวในเครื่องผู้ใช้ คืน `{ jpeg, via, width, height }` ไม่ throw |
| `makePlaceholderJpeg(name)` | `lib/file-preview.ts` | รูปแทนชั่วคราว (ป้ายชนิดไฟล์ + ชื่อ) เมื่อทำพรีวิวไม่ได้ |
| `previewKindOf` / `fitWithin` | `lib/file-preview-kind.ts` | กติกาล้วน ใช้ฝั่งเซิร์ฟเวอร์/เทสต์ได้ (ไม่ดึงตัวแปลงเข้ามา) |
| `FilePreviewBadge` / `FilePreviewThumb` / `AttachPreviewButton` | `components/file-preview` | ป้ายมุมรูป · การ์ด + แถบ "สร้างรูปพรีวิวไม่ได้" · ปุ่มแนบรูปพรีวิว |

## ลำดับการทำพรีวิว (via)
1. `embedded` — ภาพที่ฝังในไฟล์: PDF/AI = หน้าแรก (pdf.js) · PSD = ภาพรวมที่ Photoshop เก็บไว้ (ag-psd)
2. `render` — แปลงไฟล์: EPS / AI รุ่นเก่า (PostScript) → Ghostscript → PDF → pdf.js · PSD ที่ไม่มีภาพรวม = รวมเลเยอร์เอง
3. `render2` — ตัวแปลงสำรอง MuPDF (PDF → SVG → รูป)
4. `none` — ไม่ได้จริง ๆ → ใช้รูปแทนชั่วคราว + หน้าจอขึ้นปุ่ม **แนบรูปพรีวิว** (บันทึกเป็น `manual`) · ปุ่ม "ทำพรีวิวให้ไฟล์เก่า" ใช้ภาพที่ Google Drive ทำให้ (`drive`)

ค่าที่ได้เก็บใน `assets.preview_via`

## ห้ามใช้เมื่อ
- รูปธรรมดา → `prepareResizedImage` (components/image-attach)
- อยากแยกเวกเตอร์/เลเยอร์ออกเป็นหลายไฟล์ → vector-splitter / psd-splitter

## ข้อจำกัด
- ตัวแปลงโหลดตอนใช้ครั้งแรก (Ghostscript ~16MB) — ครั้งแรกช้า
- ไฟล์ AI ที่บันทึกโดยไม่ติ๊ก "Create PDF Compatible File" อาจไม่มีภาพ → ตกไปที่ปุ่มแนบรูปพรีวิว
- PSD ที่ใหญ่มาก (หลายร้อย MB) อาจทำให้มือถือหน่วยความจำไม่พอ
