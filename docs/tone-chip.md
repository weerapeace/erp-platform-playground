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

## ย้ายแล้ว (2026-12-03 รอบ 5 — เปลี่ยนแค่สี ไม่แตะตรรกะ)
ศูนย์ร้านออนไลน์ (การ์ดงานวันนี้) · ป้ายเลขบนเมนู (playground-shell) · ศูนย์ออเดอร์ PAY_TONE ×2 + StatusChip (accent ม่วงคงเดิม) · สถานะดึงออเดอร์ · order-ops Pill (shared.tsx) + gift-panels · สต็อกออนไลน์ flag-badges / match-view / sync-view · แนะนำสั่งซื้อ
- ผลที่เห็น: ป้าย "ด่วน" เดิมบางหน้าเป็นชมพู (rose) → แดงเหมือนกันหมด · ป้ายฟ้าเดิม sky → ฟ้าชุดล็อกสถานะ

## ยังไม่ย้าย
- platform-catalog TOOL_TONE = สีไอคอนเมนู (ตกแต่ง ไม่ใช่ความหมาย) — ไม่ต้องย้าย
- หน้าอื่นนอกแอปช่องทางขาย ค่อย ๆ ย้ายเมื่อแตะหน้านั้น
