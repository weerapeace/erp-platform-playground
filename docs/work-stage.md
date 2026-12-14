# พื้นที่งาน (WorkStage) — ล็อกอยู่กับที่ · ซูม · เลื่อน

ของกลางสำหรับทุกหน้าที่ "แต่งงานบนภาพ" แล้วมีแผงเครื่องมือข้าง ๆ
(เจ้าของขอ 2026-12-14: "แผงขวาเลื่อน พื้นที่งานต้องล็อกไว้ · ต้องซูม + เลื่อนได้ · ทุกหน้าที่ทำงานแบบนี้ต้องมี" — เลือกแบบ A + ข้อเสนอ 1-5)

- โค้ด: `components/work-stage/index.tsx` (หน้าจอ) · `lib/work-stage.ts` (ส่วนคำนวณ + เทสต์ `lib/__tests__/work-stage.test.ts`)
- ทะเบียน key `work-stage`

## ผู้ใช้ทำอะไรได้

| ทำอะไร | วิธี |
|---|---|
| การ์ด/งานอยู่กับที่ | ทั้งชุดสูงพอดีจอ · แผงขวาเลื่อนในตัวเอง (มือถือ: งานครึ่งบน แผงครึ่งล่าง) |
| ซูมตรงจุดที่ชี้ | Ctrl (⌘) + หมุนลูกกลิ้ง · ทัชแพดถ่างนิ้ว · มือถือถ่าง 2 นิ้ว |
| ปุ่มซูม | มุมซ้ายล่าง: − / % / + · พอดี · 1:1 (ขนาดจริง) · ✋ มือจับ |
| ปุ่มลัด | Ctrl+0 พอดีจอ · Ctrl+1 ขนาดจริง · Ctrl + / Ctrl − (ทำงานเมื่อชี้อยู่บนพื้นที่งาน หรือโฟกัสอยู่ในตัวแก้งาน · ไม่ทำตอนพิมพ์ในช่อง) |
| เลื่อนภาพ | Space ค้าง + ลาก · ลากด้วยปุ่มกลางเมาส์ · ปุ่ม ✋ แล้วลาก · ลากพื้นหลังรอบงาน · หมุนลูกกลิ้งเฉย ๆ ตอนงานล้นจอ · มือถือ 2 นิ้ว |
| แผนที่ย่อ | โผล่มุมขวาล่างเมื่อซูมจนงานล้นจอ · กรอบฟ้า = ส่วนที่เห็น · กด/ลากเพื่อไปส่วนอื่น |
| จำค่าต่อคน | ระดับซูม (`work-stage:<prefKey>`) · ความกว้างแผงขวา (SplitHandle) |

% ที่โชว์ = เทียบกับ "พอดีจอ" (100% = พอดีจอ) เหมือนตัวซูมเดิมทุกตัว · ขนาดจริง (1:1) มีเมื่อส่ง `realScale`

## ใช้ยังไง

```tsx
const rootRef = useRef<HTMLDivElement>(null);
const ws = useWorkStage({ prefKey: "card-designer", content: { w: doc.w, h: doc.h }, realScale: 96 / 25.4, scopeRef: rootRef });
const k = ws.scale;                    // px บนจอต่อ 1 หน่วยของงาน (รวมซูมแล้ว) — วาดงานด้วยค่านี้
const fillH = useFillHeight(rootRef, { min: 520 });   // แบบ A: ทั้งชุดสูงพอดีจอ
const split = useSplitWidth("card-designer-panel", { min: 260, max: 520, reserve: 420 });

<div ref={rootRef} className="flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_14px_var(--pv-w)]" style={{ ...split.style("300px"), height: fillH ?? undefined }}>
  <div className="flex min-h-0 flex-col">
    <WorkStage ws={ws} className="flex-1" viewportProps={{ onPointerDown: () => setSel(null) }} minimap={<CardPreview doc={doc} />}>
      <div style={{ width: doc.w * k, height: doc.h * k }}>…งาน…</div>
    </WorkStage>
  </div>
  <SplitHandle split={split} />
  <div className="flex min-h-0 flex-col"><div className="min-h-0 flex-1 overflow-y-auto">…แผงเครื่องมือ…</div></div>
</div>
```

- ตำแหน่งเมาส์บนงาน: `(clientX - rect.left) / ws.scale` (rect = getBoundingClientRect ของกล่องงาน) — ใช้ได้ทุกระดับซูม
- `viewportProps` = ส่งต่อให้กล่องเลื่อน (คลิกพื้นหลังยกเลิกเลือก · ลากไฟล์มาวาง)
- `minimap` = ภาพย่อของงาน (ไม่ส่ง = ไม่มีแผนที่ย่อ) — ใช้ `useDeferredValue` กันหน่วงตอนลาก
- `useFillHeight` หักแถบที่ลอยติดล่างจอ (แถบบันทึก sticky · เมนูล่างมือถือ) ให้เอง

## ห้ามใช้เมื่อ

- ดูรูปซูมเฉย ๆ ไม่มีเครื่องมือ → `ZoomBox`
- กระดานวาดอิสระ → `CanvasSketch`
- ดูรูปเต็มจอเลื่อนรูปถัดไป → `ImageLightbox`

## ใช้ที่ไหนแล้ว

- ตัวออกแบบการ์ด `components/card-designer` (หน้าแม่แบบการ์ด · หน้าแก้การ์ดของออเดอร์ · ป๊อปออกแบบในใบสั่งงาน · Creative Studio)

## ทยอยย้ายมา (เจ้าของเลือกข้อ 3)

หน้าแต่งงานที่ยังใช้ `useCanvasZoom` (components/block-print/use-zoom.ts): บล็อกพิมพ์ (หน้าเลือกชิ้น · จัดวาง) · ไฟล์ปัก · วางแบบบนผ้า · ผังองค์กร — ย้ายทีละหน้า หน้าตาเดิมต้องไม่พัง

## สิทธิ์ / audit

ไม่มี — เป็นแค่การแสดงผล (ไม่บันทึกข้อมูลงาน) · ค่าซูมจำต่อคนผ่าน `useUserPref`

## ข้อจำกัด

- ซูม 25% – 800% ของพอดีจอ
- นิ้วเดียวบนชิ้นงาน (มือถือ) = ลากชิ้น · นิ้วเดียวบนพื้นหลัง = เลื่อนแบบปกติของเครื่อง
