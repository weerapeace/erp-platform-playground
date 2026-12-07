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
- `lib/vector-editor/shared.ts` (ค่าคงที่ + ตัวตรวจไฟล์ pure) · `server.ts` (โฟลเดอร์ Drive + ลบถาวร) · `client.ts` (เรียก API + ตรวจไฟล์) · `file-check.worker.ts`
