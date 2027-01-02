# เมนูคลิกขวา (ContextMenu) — ของกลาง

`components/context-menu` · สูตรล้วน `lib/context-menu.ts` · ตัวอย่าง `/_demos/context-menu-preview`

## ใช้ทำอะไร
คลิกขวาบนการ์ด/แถว/ช่องวัน แล้วเมนูคำสั่งของ "ชิ้นนั้น" ขึ้นตรงจุดที่คลิก — ไม่ต้องเปิดป๊อปก่อน

| อุปกรณ์ | วิธีเปิด | หน้าตา |
|---|---|---|
| คอม | คลิกขวา | เมนูลอยตรงเมาส์ ชิดขอบจอแล้วพลิกเอง |
| มือถือ/แท็บเล็ต | กดค้าง ~0.45 วิ | แผ่นเลื่อนจากล่าง (BottomSheet กลาง) แถวใหญ่กดง่าย |

- **Shift + คลิกขวา** = เมนูปกติของเบราว์เซอร์ (คัดลอกรูป ฯลฯ)
- Esc / คลิกที่อื่น / เลื่อนจอ = ปิด
- คำสั่ง `danger: true` ย้ายไปท้ายเมนูเอง มีเส้นคั่น สีแดง
- เมนูย่อย (`type: "submenu"`) — คอมชี้แล้วเปิดข้าง ๆ · มือถือกดแล้วเข้าไปข้างใน มีปุ่ม "‹ กลับ"
- รายการ `check` / `toggle` เปิดเมนูค้างไว้ให้ติ๊กต่อได้ เครื่องหมายสลับให้เอง (`onSelect` ต้องอ่านค่าล่าสุดเอง ค่า `checked` ในเมนูเป็นของตอนเปิด)
- ปุ่มลัด: ใส่ `shortcut: "S"` → โชว์ท้ายรายการ + กดปุ่มนั้นตอนเมนูเปิด = เลือกเลย (ใช้ `shortcutKey` รองรับแป้นไทย · ตอนพิมพ์ในช่องกรอกไม่ดัก)

## ใช้ยังไง
```tsx
import { useContextMenu, type ContextMenuItem } from "@/components/context-menu";

const ctx = useContextMenu();
const itemsFor = (row): ContextMenuItem[] => [
  { key: "open", icon: "external-link", label: "เปิด", shortcut: "Enter", onSelect: () => open(row) },
  { key: "status", type: "submenu", icon: "arrows-exchange", label: "เปลี่ยนสถานะ", items: [...] },
  { key: "trash", icon: "trash", label: "ย้ายไปถังขยะ", danger: true, onSelect: () => trash(row) },
];

<div {...ctx.bind(() => itemsFor(row), { title: row.code })}>…</div>
{ctx.element}
```
- `bind(getItems, opts)` — ใส่ที่กล่อง · คืน `[]`/`null` = ไม่เปิด (ปล่อยเมนูเบราว์เซอร์) · `longPress: false` = หน้ามีกดค้างของตัวเองแล้ว
- `open(event | null, items, opts)` — เปิดเองจากที่อื่น (null = แผ่นล่าง)
- รายการ = ชนิดเดียวกับ `MenuBar` (`MenuItem`) วาดด้วย `MenuPanel` ตัวเดียวกัน

## ห้ามใช้เมื่อ
- เป็นทางเดียวที่จะกดคำสั่งนั้น — คนส่วนใหญ่ไม่รู้ว่ามีคลิกขวา ต้องมีปุ่มปกติด้วยเสมอ
- แถบเมนูที่มองเห็นตลอด → `MenuBar` · เมนูเปิดจากปุ่ม → `Popover`/`MenuBar`

## สิทธิ์ / ประวัติ
เมนูไม่บันทึกอะไรเอง คำสั่งจริงเป็นของหน้าเจ้าของ:
- ซ่อนคำสั่งที่ไม่มีสิทธิ์ (เช็กแบบเดียวกับปุ่มเดิม)
- คำสั่งที่เปลี่ยนข้อมูล → toast "ย้อนกลับ" + audit log (ผ่าน API เดิมที่ลงประวัติอยู่แล้ว)

## ข้อจำกัด
- ปุ่มลัดทำงานเฉพาะตอนเมนูเปิด (ไม่ใช่คีย์ลัดทั้งหน้า)
- iOS Safari ไม่ส่ง contextmenu → ใช้กดค้างของตัวนี้แทน (bind ใส่ให้แล้ว)

## ที่ใช้แล้ว
- Design Dashboard: การ์ดงาน (เลือกหลายใบแล้วคลิกขวา = ทำทั้งชุด) · ช่องวันในปฏิทิน · แบรนด์ในแถบซ้าย
- ImageManager `itemMenu` (รูปแต่ละใบ: คลิกขวา · กดค้าง · ปุ่มในหน้าดูรูปใหญ่ — ไม่มี ⋯ บนรูปย่อ) + `itemBadge` (ป้ายมุมรูป) — ใบงานออกแบบ: สลับรูปงาน ⇄ รูปใน Comment ลูกค้า (`components/design-sheet-detail/image-swap.tsx` · API `/api/design-sheets/[id]/images/move`)
