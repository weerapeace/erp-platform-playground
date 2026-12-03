# ป้ายสีกลาง 5 สี (ToneChip · lib/tone)

เจ้าของเลือก 2026-12-03 (ปรับ UX แอปช่องทางขาย ข้อ 4): **สีเดียวกัน = ความหมายเดียวกัน ทุกหน้า**

| โทน | สี | ความหมาย |
|---|---|---|
| `danger` | แดง | ด่วน / ผิดพลาด / เลยกำหนด |
| `warning` | เหลือง | รอ / เตือน / ใกล้หมด |
| `success` | เขียว | เสร็จ / ส่งแล้ว / ปกติ |
| `info` | ฟ้า (ชุดล็อก status-blue ไม่ตามธีม) | กำลังทำ / ใหม่ / ข้อมูล |
| `neutral` | เทา | ปิด / เก็บแล้ว / ทั่วไป |

## ใช้ยังไง
```tsx
import { ToneChip, ToneLegend } from "@/components/tone-chip";
import { toneClass } from "@/lib/tone";

<ToneChip tone="danger">เลยกำหนด</ToneChip>
<ToneChip tone="warning" dot>ใกล้หมด</ToneChip>
<div className={`rounded-xl border ${toneClass("success", "card")}`}>ไม่มีงานค้าง</div>
<span className={toneClass("danger", "text")}>12</span>
```
- `toneClass(tone, "chip" | "card" | "text" | "dot")` — ห้ามประกอบชื่อคลาสเอง (Tailwind ต้องเห็นคลาสเต็ม)
- `toneFromLegacy("rose")` → `danger` — ใช้ตอนย้ายหน้าเก่าที่ตั้งชื่อสีเอง
- `TONE_RANK` — เรียงด่วนก่อน

## ใช้เมื่อไหร่ / ห้ามใช้เมื่อไหร่
- ใช้: ป้ายเตือน · ชิปในตาราง · การ์ดงานค้าง ที่ไม่ได้มาจาก "รหัสสถานะเอกสาร"
- ห้าม: ป้ายสถานะเอกสาร (draft/approved/…) → `StatusBadge` + `lib/status-config` (ชุดสีเดียวกัน)

## หน้าที่ยังเขียนสีเอง (ย้ายทีละหน้า · สำรวจ 2026-12-03)
platform-orders (PAY_TONE ×2, status-chip) · pull-status · order-ops/shared TONE_CLASS · gift-panels · online-stock (flag-badges, match-view, sync-view) · reorder · platform-catalog TOOL_TONE — บางหน้าใช้ชมพู (rose) แทนแดง

## ใช้แล้วที่
- ศูนย์ร้านออนไลน์ — การ์ด "งานวันนี้" (components/channel-portal)
