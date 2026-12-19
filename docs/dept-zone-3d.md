# DeptZone3D — การ์ดผัง 3D เฉพาะโซนแผนก

ใช้ทำอะไร: ให้หน้าของแต่ละแผนก (เริ่มที่ "โกดัง QC") เห็นเฉพาะพื้นที่ของแผนกตัวเองในคลัง 3D กลาง

## โซนแผนกมาจากไหน
- ใช้ **โซนสีปูพื้นเดิม** (`erp_wh_floor_zones` kind `paint`) ในหน้า `/inventory/layout` — ไม่มีระบบโซนใหม่
- เลือกโซนสี → แผงขวา "เป็นโซนของแผนก" → เลือกแผนก (บันทึก `department_id` ทุกชิ้นที่ชื่อ+สีเดียวกัน · ย้อนกลับได้ด้วย Ctrl+Z ของผัง)
- โซนเดียวลากหลายชิ้น / หลายชั้น ได้ — การ์ดมีปุ่มสลับชั้น

## ใช้ยังไง
```tsx
const DeptZone3D = dynamic(() => import("@/components/dept-zone-3d").then((m) => m.DeptZone3D), { ssr: false });
<DeptZone3D dept="QC" holders={[{ id: rackId, label: "QC แล้ว", count: 12, capacity: 20 }]}
  activeHolder={rackId} onPickHolder={(id) => filterBy(id)} />
```
- `dept` = รหัสแผนก (`departments.code`) หรือ id
- `holders` = ชั้นวางในผังที่ผูกกับ "ชั้น" ของแผนก → สีความแน่น `fillTone` (<60% เขียว · <90% ส้ม · ≥90% แดง · ไม่มีความจุ = ไม่ระบาย)
- แตะชั้นวาง = `onPickHolder(id)` แตะซ้ำ = `null`

## สถานะ
โหลด · โหลดไม่ได้ (ปุ่มลองใหม่ · 403 = ไม่มีสิทธิ์ stock.view) · ไม่พบแผนก · ยังไม่ตั้งโซน (ปุ่ม "ไปตั้งโซน")

## โกดัง QC (ตัวแรกที่ใช้)
- ชั้น QC (`qc_shelves`) มีช่อง `wh_holder_id` (ชั้นวางในผัง) + `capacity` — ตั้งในป๊อป "แก้ชั้น" (เลือกจากผัง 3D ด้วย WarehouseBinPickerModal)
- แก้/เพิ่ม/ลบชั้นลง audit log (`qc_shelves`)

## ข้อจำกัด
- ภาพดูอย่างเดียว · ตัดภาพตาม "จุดกลาง" ของชิ้น (ชิ้นที่คร่อมขอบโซนอาจหาย/โผล่)
- โหลดผังทั้งคลัง (จำไว้ 1 นาที ร่วมกับป๊อปเลือกช่อง) — โหลดเฉพาะตอนการ์ดเปิด


## แถบมุมมอง 3D (ของกลาง · 2026-12-19)

`components/warehouse-3d/view-bar.tsx` — `Wh3dViewBar` + `useWh3dView()`

- ความสูงผนัง 4 ระดับ · ซ่อน/โชว์ชื่อชั้น · ปุ่มเต็มจอ (ส่ง `fs` จาก `useFullscreenStage`)
- จำค่าต่อคน (`wh3d_wall_mode` · `wh3d_hide_labels`) ใช้ค่าเดียวกันทุกหน้า 3D
- ใส่ `view.modelFlags` เข้า `floorModel(...)` แล้ววาง `<Wh3dViewBar view={view} />` ใน prop `corner` ของ `Warehouse3D`
- ปุ่มจัดมุมกล้องใหม่/ซูม/หมุน/2D-3D มีอยู่ใน Warehouse3D แล้ว ไม่ต้องทำเพิ่ม
- ใช้ที่: คลัง 3D · DeptZone3D (โกดัง QC) · ป๊อปเลือกช่อง · ป๊อปเลือกขอบเขตรอบนับ
