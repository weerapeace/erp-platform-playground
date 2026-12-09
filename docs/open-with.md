# เปิดด้วย… (Open with) — เปิดไฟล์จากที่ไหนก็ได้ในแอปของ ERP

> โค้ด: ทะเบียน `lib/open-with.ts` · ปุ่ม `components/open-with` · ตัวเปิดเข้า Vector `lib/vector-editor/open-from.ts` · API `app/api/vector-files/from-source`
> เทสต์: `lib/__tests__/open-with.test.ts` · ทำในเซสชัน 1b ของ Vector Editor (2026-12-09)

## ใช้ทำอะไร

ไฟล์ .ai / .pdf / .eps / .svg / .dxf / .psd ที่อยู่ตรงไหนใน ERP ก็กด **"Vector"** (หรือ "เปิดใน Vector Editor") แล้วเปิดในตัวแก้ไขได้เลย ไม่ต้องดาวน์โหลดแล้วอัปเข้าคลังเอง

กดแล้วเกิดอะไร:
1. เคยเปิดไฟล์นี้แล้ว → ไปงานเดิมในคลังทันที (ไม่สร้างซ้ำ)
2. ยังไม่เคย → **ทำสำเนา**เข้าคลัง Vector เป็น "ต้นฉบับ" (ล็อกอ่านอย่างเดียวใน Drive) + จำว่ามาจากไหน (ชื่อหน้า + ลิงก์กลับ) → เปิดหน้า Editor
3. **ไฟล์ที่ต้นทางไม่ถูกแตะเลย** — แก้ในคลัง Vector = แก้สำเนา

- ไฟล์ใน Google Drive → ทำสำเนาฝั่ง Google (เร็ว ไฟล์ใหญ่ก็ได้ ไม่ผ่านเครื่อง)
- ไฟล์อื่น (ไฟล์แนบเอกสาร · คลังรูป R2) → เบราว์เซอร์โหลดมา (มีแถบ %) ตรวจหัวไฟล์ แล้วอัปเข้าคลัง
- .ai ที่ไม่ได้เซฟแบบ PDF compatible → เก็บเข้าคลังได้ แต่แจ้งวิธีเซฟใหม่จาก Illustrator

## มีปุ่มที่ไหนบ้าง (ฝังในของกลาง ไม่ใส่ทีละหน้า)

| ของกลาง | ได้ปุ่มที่ |
|---|---|
| `DriveFolderFiles` | ทุกที่ที่โชว์ไฟล์ในโฟลเดอร์ Drive: `DriveUploadBox` · ไฟล์ Drive ของสินค้า (Parent/SKU) · ใบงานออกแบบ (Design sheet) · ใบงานแพทเทิร์น · บทเรียน ฯลฯ |
| `RecordFilesField` | ไฟล์แนบของเอกสาร: PO · ใบเสนอราคา · ใบสั่งขาย · คู่ค้า · ผ้า/วัสดุ · หน้าข้อมูลหลัก (MasterCRUD) |
| ป๊อปรายละเอียดคลังรูป (`asset-library/detail-modal`) | คลังรูป/Assets + **ไฟล์ลูกค้าจาก LINE** (กดไฟล์ในอัลบั้มลูกค้า = เปิดป๊อปนี้) |
| ใบสั่งขาย | มีกล่อง Vector ของตัวเองอยู่แล้ว (`components/vector-editor/so-panel`) |

ไม่ได้ปุ่ม: **ไฟล์ในแชต** — แชตเก็บแค่ป้าย "ไฟล์" ไม่ได้เก็บตัวไฟล์ (เปิดได้ในแอปของแพลตฟอร์มเท่านั้น)

## สิทธิ์ / ความปลอดภัย

- ต้องมีสิทธิ์ `vector.edit` (ทำสำเนา = สร้างงานในคลัง) — ไม่มี = ไม่โชว์ปุ่ม
- ไฟล์ใหญ่เกิน 200 MB = ปุ่มจาง + บอกเหตุผล
- **เอกสารลับไม่โชว์ปุ่ม** (`openWithAllowedFor`): ไฟล์แนบที่ entityType มีคำว่า payroll / employee / salary / contract / statement / payment / bank / tax / loan / debt / cashflow — เพราะคลัง Vector พนักงานทุกคนดูได้
- ปิดปุ่มเองได้: `<RecordFilesField openWith={false} />` · `<DriveFolderFiles openWith={false} />`
- ลงประวัติ `vector.open_from` (ใคร เปิดไฟล์ไหน มาจากหน้าไหน)
- แก้ไข / ย้อน / ลบ: งานที่ได้ = งานปกติในคลัง Vector (ลบลงถังขยะ 30 วัน · กู้คืนได้) · ลบลงถังแล้วกดเปิดใหม่ = ได้สำเนาใหม่

## ใช้ในชิ้นใหม่

```tsx
import { OpenWithButtons } from "@/components/open-with";

// ไฟล์ใน Drive
<OpenWithButtons file={{ name: f.name, size: f.size }} source={{ type: "drive", driveFileId: f.id }} />
// ไฟล์ที่มีลิงก์โหลด + กุญแจถาวร (<ชนิด>:<id>) — ลิงก์ชั่วคราวเปลี่ยนได้ แต่กุญแจต้องไม่เปลี่ยน
<OpenWithButtons file={{ name: f.file_name, size: f.size_bytes }} source={{ type: "url", url: f.url, key: `record-file:${f.id}` }}
  origin={{ label: "ไฟล์แนบ PO-001", href: "/purchase/po?id=..." }} variant="button" />
```

- `origin` ไม่ส่ง = หน้าปัจจุบัน (path + ชื่อแท็บ)
- `variant`: `"link"` ตัวเล็กในแถวรายการ (ค่าเริ่ม) · `"button"` ปุ่ม h-9 ในแถบล่างป๊อป

## เพิ่มแอปใหม่ที่เปิดไฟล์ได้

1. เพิ่ม 1 แถวใน `OPEN_WITH_APPS` (`lib/open-with.ts`) — นามสกุล · สิทธิ์ · ขนาดสูงสุด · ไอคอน
2. เพิ่มตัวเปิดใน `components/open-with` (ตาม `app.key`)
3. เพิ่มเทสต์

## ฐานข้อมูล

`erp_vector_files.source_key` (เช่น `drive:<id>` · `record-file:<id>` · `r2:<key>`) + `source_label` + `source_href` · ดัชนีไม่ซ้ำ `uq_vector_files_source_key` (เฉพาะที่ไม่อยู่ในถังขยะ) · migration `202701120100_vector_open_from_source.sql` (เพิ่ม `psd` ในชนิดไฟล์ด้วย)

## PSD

อ่านด้วย ag-psd (MIT · `public/vendor/ag-psd-34.2.0.js` ตัวเดียวกับตัวแยกชิ้น) ใน Web Worker → `lib/vector-editor/import-psd.ts`
- โฟลเดอร์/เลเยอร์ชั้นบนสุด = เลเยอร์ของ Vector Editor · เลเยอร์รูป = รูปฝัง PNG ตำแหน่งเดิม (layer mask ตัดให้แล้ว) · ข้อความ = ข้อความแก้ได้ · shape = เส้น
- แจ้งเป็นภาษาคน: "PSD เป็นภาพพิกเซล ส่วนที่เป็นรูปแก้ได้แบบรูป ไม่ใช่เส้น" + สิ่งที่ยังแสดงไม่ได้ (เอฟเฟกต์เลเยอร์ · โหมดผสมสี · clipping mask)
- ขนาดจริงจาก dpi ในไฟล์ (ไม่มี = 72)

## ข้อจำกัด

- ไฟล์ R2/ไฟล์แนบ ใหญ่มาก ๆ ต้องโหลดผ่านเครื่องก่อนอัป (ช้ากว่า Drive) · ไฟล์ Drive ไม่มีปัญหานี้
- ปุ่มต้นทาง Drive ตรวจสิทธิ์ที่ "ใครเห็นรายการไฟล์" (หน้าต้นทาง) + `vector.edit` — API ไม่ได้ตรวจว่าผู้ใช้มีสิทธิ์ดูเรกคอร์ดต้นทางทุกชนิด
