# ชุดสี แม่สี → เฉดย่อย (ColorFamilyPicker)

**ใช้ทำอะไร:** ตัวเลือกสีที่กดแม่สีก่อน (เช่น ทอง เงิน น้ำตาล แดง) แล้วกางเฉดย่อยให้เลือก · มีปุ่ม "เลือกเอง" (จานสีเดิม — บันทึกตอนปล่อยเมาส์)

**ใช้เมื่อไหร่:** เลือกสีจากชุดสีที่ตั้งไว้ — ตอนนี้ใช้ที่แผนวางผ้า (สีอะไหล่ · สีเพ้นท์ขอบ ผ่าน `HardwareEditor`)

**ห้ามใช้เมื่อไหร่:** เลือกชื่อสีของ SKU จากพจนานุกรมสี → `OptionPicker` · จานสีอิสระล้วน → `ColorInput`

## ใช้งาน
```tsx
<ColorFamilyPicker set="edge" value={bag.edge ?? null} onChange={(v) => …} nameOf={(hex) => ({ th, en })} />
```
- `set`: `hardware` (โทนโลหะ) · `edge` (เพ้นท์ขอบ) · `general` — เพิ่มชุดใหม่ที่ `COLOR_FAMILY_SETS` + `DEFAULT_COLOR_FAMILIES` ใน `lib/color-families.ts`
- `extra` = แม่สีเพิ่มเฉพาะจุด วางก่อนชุดกลาง (เช่น สีแบรนด์)
- `value`/`onChange`: `{ color, th, en }` · กดเฉดที่เลือกอยู่ซ้ำ = ยกเลิก (`allowClear`)
- เปิดโทนของสีปัจจุบันให้เอง (`familyOfColor`)

## ตั้งค่าชุดสี
- หน้า `/admin/color-families` (เมนูตั้งค่า) — เพิ่ม/แก้/ลบ/เรียง แม่สีและเฉด · ดูตัวอย่างทันที · บันทึกแล้วย้อนกลับได้ 10 วิ · กลับไปค่าเริ่มต้นได้ (ยืนยันก่อน)
- เก็บใน `china_app_settings` skey `color_families` = `{ [set]: ColorFamily[] }` · ชุดที่ไม่เคยแก้ = ค่าเริ่มต้นในโค้ด
- API `/api/color-families` GET (products.view หรือ fabric_lay.view) · PUT (app.settings · audit `color_families.update` พร้อม changes)

## ข้อจำกัด
- ชื่ออังกฤษของเฉดถูกส่งให้ AI ในคำสั่ง (แผนวางผ้า) — ตั้งให้ถูก
- สีที่บันทึกไว้ในแผนเก่าไม่เปลี่ยนตามเมื่อแก้ชุดสี (เก็บสีจริงไว้ในแผน)
