# เช็กลิสต์รูปถ่ายต่อหมวดกลาง (Photo shot checklist)

เจ้าของเลือก 2026-11-30 (ตัวอย่างรอบ 2: ข้อ 9, 10, 12, 3, 6, 7, 13 · ใบงานออกแบบแบบ A)

## ใช้ทำอะไร
งานที่ผูก Parent SKU จะขึ้นรายการ "รูปที่ต้องถ่าย" ตาม **หมวดกลางสำหรับลงขาย** ของ Parent (`parent_skus_v2.platform_category_id` → `platform_central_categories`) — ไม่ใช่หมวด Odoo (`category_id`)

| ส่วน | ที่อยู่ |
|---|---|
| กติกา (pure) | `lib/photo-shots.ts` |
| โหลดฝั่ง server | `lib/photo-shots-server.ts` |
| ตั้งค่า | `/tasks/settings?tab=photo_shots` → `app/tasks/photo-shot-settings.tsx` |
| ในลิ้นชักงาน | `app/tasks/task-photo-shots.tsx` (แท็บ "รูปที่ต้องถ่าย" ในแถวแท็บเนื้องาน — 2026-11-30) |
| API | `GET/PATCH /api/creative-tasks/[id]/photo-shots` · `GET /api/photo-shots/missing-category` |
| ความพร้อมสินค้า | **ไม่นับ** (เจ้าของสั่งเอาออก 2026-11-30 · ไม่มีช็อตบังคับแล้ว — ช่อง `required` ในข้อมูลเก่าเก็บไว้แต่ไม่ใช้) |

## เก็บข้อมูลที่ไหน (ไม่มีตารางใหม่)
- รายการช็อต: `ui_config` key `photo_shot_lists` = `{ byCategory: { [central_category_id]: ShotDef[] } }` · แก้ผ่าน `/api/ui-config` (ลงประวัติ setting_change)
- ผลถ่ายต่องาน: เช็กลิสต์กลาง `erp_record_tasks` — `module_key=creative_task_shots` · `record_type=creative_task` · `record_id=<task id>` · `issue_key=shot:<parentId>:<shotId>` · `status open/resolved` · `metadata.image_keys`
- ทุกการติ๊ก/แนบ/ลบรูป ลง audit (`changes: auditDiff`) ที่งานนั้น

## พฤติกรรม
- แนบรูปแรกของช็อต = ติ๊กให้อัตโนมัติ · เอาติ๊กออก / ลบรูป → ปุ่ม "ย้อนกลับ" ในแจ้งผล
- ตั้งค่า: ลากจัดลำดับ (SortableList) · แก้ชื่อ/คำอธิบาย · รูปตัวอย่างหลายรูป (ImageAttachKeys) · ลบ/คัดลอกทับ ย้อนกลับได้
- ช็อตที่ถูกลบออกจากรายการแล้ว: ผลเดิมในงานยังอยู่ในฐานข้อมูลแต่ไม่แสดง/ไม่นับ

## หมวดกลางบังคับตอนสร้าง Parent ใหม่ (`lib/create-required.ts`)
- ตรวจที่ API กลาง `POST /api/master-v2/parent-skus` + `POST /api/design-sheets/[id]/create-skus` (เฉพาะสร้าง Parent ใหม่)
- หน้าจอ: ป๊อปสร้าง Parent (`components/parent-sku-create-modal`) · ฟอร์ม `/master/parent-skus` + ลิ้นชัก master-crud · ตัวช่วยสร้าง SKU ของใบงานออกแบบ
- **ไม่บังคับตอนแก้** — Parent เก่าที่ยังว่างบันทึกได้ตามเดิม · นำเข้าไฟล์ (`/api/master-v2/[entity]/import`) ยังไม่บังคับ
- Parent ที่ยังว่าง: กล่องเหลืองล่างแท็บตั้งค่า → ป๊อปเดิม `BulkCategoryDialog` (ย้อนกลับได้)

## ห้ามใช้เมื่อไหร่
- เช็กลิสต์งานทั่วไป (ไม่ใช่รูปถ่ายตามหมวด) → `components/record-tasks`
- ตรวจรูปสินค้าครบไหม (Parent/SKU มีรูป) → ข้อ `img` ของความพร้อม / ปุ่มตรวจเร็ว

## แถวแท็บเนื้องานในลิ้นชักงาน (เจ้าของสั่ง 2026-11-30)
รายละเอียดงาน · กระดานบรีฟ · รูปที่ต้องถ่าย · โน้ตอ้างอิง · Reference = แถวเดียวใน `task-detail-drawer.tsx`
- ตัวเลขบนแท็บ: กระดาน "ว่าง" · รูปที่ต้องถ่าย ถ่ายแล้ว/ทั้งหมด · โน้ตมีจุด · Reference ดูแล้ว/ทั้งหมด หรือ "ไม่มี" (`useTaskBriefCounts`)
- ไม่ผูก Parent = ไม่มีแท็บรูปที่ต้องถ่าย · มือถือเลื่อนแนวนอน · "เปิดเต็มจอ" ขวาสุดเฉพาะแท็บกระดาน/Reference
- จำแท็บล่าสุดต่อคน (`useUserPref` key `task_drawer_tab`)
- เนื้อหากระดานแบบไม่มีหัว = `TaskBriefPane` (ตัวเต็มมีหัวเอง `TaskBriefBoard` ยังใช้ที่หน้าเต็มจอ)
