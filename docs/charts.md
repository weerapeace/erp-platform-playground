# กราฟกลาง (`components/charts`)

กราฟชุดเดียวกันทั้งระบบ — SVG/HTML ล้วน ไม่ต้องลง library · หน้าตาเดียวกับ `SimpleBarChart` เดิม
สร้าง 2026-12-05 สำหรับแดชบอร์ดช่องทางขาย (สเปกช่องทางขาย ข้อ 1.3) และหน้าสินค้าที่ขายได้ (ข้อ 2.5)

## มีตัวไหนบ้าง

| ตัว | ใช้กับ | ตัวอย่าง |
|---|---|---|
| `LineCompareChart` | เส้นเทียบหลายช่วงบนแกนเดียว | ยอดรายวันเดือนนี้ซ้อนเดือนก่อน |
| `StackedBarChart` | แท่งตั้งซ้อนแยกกลุ่ม | ยอดรายวัน/สัปดาห์แยกช่องทาง |
| `HBarChart` | แท่งนอนจัดอันดับ + รูป | ขายดี 10 อันดับ |
| `DonutChart` | สัดส่วน + ป้ายจำนวน/% กดได้ | สถานะออเดอร์ |
| `BarLineChart` | แท่ง 1 ชุด + เส้นหลายเส้น | ยอดรายชั่วโมงเทียบเฉลี่ย 7/30 วัน |
| `ChartLegend` | คำอธิบายสี | ใช้คู่กับกราฟที่ไม่มีคำอธิบายในตัว |

แท่งตั้งชุดเดียวเฉย ๆ → `SimpleBarChart` (`components/bar-chart`)

## ทำอะไรให้เองทุกตัว
- กว้างตามกล่องจริง (ResizeObserver) — ตัวหนังสือไม่เล็กลงบนมือถือ · ป้ายแกนล่างเว้นระยะเอง
- ชี้ (PC) / แตะ (มือถือ) = กล่องบอกค่ามุมขวาบน
- แอนิเมชันตอนแสดงครั้งแรก (แท่งยืด · เส้นวาด · โดนัทเต็มวง) — ปิดเองเมื่อเครื่องตั้ง "ลดการเคลื่อนไหว"
- ไม่มีข้อมูล = ข้อความ `emptyText`

## ตัวอย่าง
```tsx
import { LineCompareChart, StackedBarChart, HBarChart, DonutChart, BarLineChart } from "@/components/charts";

<LineCompareChart format={bahtShort} series={[
  { label: "ธ.ค.", color: "#7c3aed", points: [{ x: "1", y: 9800, hint: "12 ออเดอร์" }] },
  { label: "พ.ย.", color: "#94a3b8", dashed: true, points: [...] },
]} />

<StackedBarChart categories={[{ key: "2026-12-01", label: "1 ธ.ค." }]}
  series={[{ key: "shopee", label: "Shopee", color: "#ee4d2d", values: [6000] }]} onBarClick={(k) => …} />

<HBarChart rows={[{ key, label: "เข็มขัด", sub: "KR45-01", value: 8200, hint: "39 ชิ้น", image, href }]} format={baht} />

<DonutChart slices={[{ key: "shipped", label: "ส่งแล้ว", value: 40, color: "#10b981", href: "/master/platform-orders?card=shipped" }]} centerLabel="ออเดอร์" />

<BarLineChart labels={hours} bars={{ label: "วันนี้", color: "#8b5cf6", values: cur }}
  lines={[{ label: "เฉลี่ย 7 วัน", color: "#f59e0b", values: avg7 }]} format={bahtShort} />
```

## ห้ามใช้เมื่อ
- ชุดข้อมูลคนละหน่วยบนกราฟเดียว (บาท กับ ชิ้น) — แกนเดียว ให้แยกกราฟหรือทำปุ่มสลับ
- โดนัท/แท่งซ้อนเกิน ~7-8 สี → รวมเป็น "อื่น ๆ" ก่อน
- ห้ามเขียนกราฟ SVG เองในหน้า · ห้ามลง npm chart library เพิ่มโดยไม่ถามเจ้าของ

## สิทธิ์ / audit
กราฟแสดงอย่างเดียว ไม่บันทึกอะไร — ตัดข้อมูลตามสิทธิ์ที่ API ก่อนส่งมา (เช่น ต้นทุน) · ไม่มี audit

## ข้อจำกัด
- ไม่มีซูม/เลื่อนช่วง · ไม่ส่งออกรูป (ใช้ SaveImageButton ครอบการ์ดถ้าต้องการ)
- `LineCompareChart` ใช้ป้ายแกน x ของชุดที่ยาวที่สุด (ชุดต้องเรียงตำแหน่งตรงกัน)

## ใช้อยู่ที่
แดชบอร์ดช่องทางขาย `app/master/platform-dashboard/charts.tsx` (v2: รวมเป็นการ์ดเดียวแท็บสลับเอง ด้วย `AutoRotateTabs` — docs/auto-rotate-tabs.md · ไม่มีสิทธิ์ดูยอดเงิน = API ส่งเป็นจำนวนออเดอร์แทน) (ข้อมูลจาก `lib/platform-dashboard-charts.ts`) · หน้าสินค้าที่ขายได้ (ข้อ 2.5 · กำลังทำ)
