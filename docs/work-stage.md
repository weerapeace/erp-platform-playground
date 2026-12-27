# พื้นที่งาน (WorkStage) — ล็อกอยู่กับที่ · ซูม · เลื่อน

ของกลางสำหรับทุกหน้าที่ "แต่งงานบนภาพ" แล้วมีแผงเครื่องมือข้าง ๆ
(เจ้าของขอ 2026-12-14: "แผงขวาเลื่อน พื้นที่งานต้องล็อกไว้ · ต้องซูม + เลื่อนได้ · ทุกหน้าที่ทำงานแบบนี้ต้องมี" — เลือกแบบ A + ข้อเสนอ 1-5)

- โค้ด: `components/work-stage/index.tsx` (หน้าจอ) · `lib/work-stage.ts` (ส่วนคำนวณ + เทสต์ `lib/__tests__/work-stage.test.ts`)
- ทะเบียน key `work-stage`

## ผู้ใช้ทำอะไรได้

| ทำอะไร | วิธี |
|---|---|
| การ์ด/งานอยู่กับที่ | ทั้งชุดสูงพอดีจอ · แผงขวาเลื่อนในตัวเอง (มือถือ: งานครึ่งบน แผงครึ่งล่าง) |
| ซูมตรงจุดที่ชี้ | Ctrl (⌘) + หมุนลูกกลิ้ง · ทัชแพดถ่างนิ้ว · มือถือถ่าง 2 นิ้ว · ตั้ง `wheel: "zoom"` = หมุนลูกกลิ้งเฉย ๆ ก็ซูม (ตัวแต่งรูปกลาง · หน้าอื่นค่าเริ่ม `"ctrl"` เหมือนเดิม) |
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
- `useFillHeight` หักแถบที่ลอยติดล่างจอ (แถบบันทึก sticky · เมนูล่างมือถือ) ให้เอง · ของข้างบนสูง/เตี้ยลง (ปิดกล่องโน้ต) ก็คำนวณใหม่เอง
- เรียก `useWorkStage` ได้แม้พื้นที่งานยังไม่โผล่ (หน้ากำลังโหลด · ป๊อปที่เปิดทีหลัง · กด "สร้างบล็อกแรก") — กล่องโผล่เมื่อไหร่ก็ผูกซูม/วัดขนาดเอง
- เปิดครั้งแรก (คนนี้ยังไม่เคยซูม) อยากเริ่มใหญ่กว่าพอดีจอ → `startScale` (เลข หรือฟังก์ชันจากขนาดจอ/งาน) · `startReady` = รอวัดงานเสร็จ · `startTop` = เริ่มที่ขอบบน (ผังองค์กรใช้: พอดีความกว้าง ไม่ต่ำกว่า 65%)

## ห้ามใช้เมื่อ

- ดูรูปซูมเฉย ๆ ไม่มีเครื่องมือ → `ZoomBox`
- กระดานวาดอิสระ → `CanvasSketch`
- ดูรูปเต็มจอเลื่อนรูปถัดไป → `ImageLightbox`

## ใช้ที่ไหนแล้ว

- ตัวออกแบบการ์ด `components/card-designer` (หน้าแม่แบบการ์ด · หน้าแก้การ์ดของออเดอร์ · ป๊อปออกแบบในใบสั่งงาน · Creative Studio)
- บล็อกพิมพ์ `components/block-print/grouper.tsx` (เลือกชิ้น) · `layout-editor.tsx` (จัดวาง) — 1:1 = มม. จริง
- วางแบบบนผ้า `components/fabric-lay/plan-editor.tsx` (+ หน้าลูกค้า /lay) · `piece-scale-view.tsx` (ดูขนาดจริง ซม.) · `import-modal.tsx` (นำเข้าไฟล์)
- ไฟล์ปัก `components/embroidery/select-step.tsx` (เลือกชิ้นที่จะปัก)
- แปลงรูปเป็นเส้น `app/design/vector/trace` (เทียบต้นฉบับ/เส้น · 1:1 = พิกเซลจริง)
- ผังองค์กร `components/payroll/org-board/board-stage.tsx` (/payroll/board) — ผังวาดขนาดจริงแล้วย่อด้วย CSS · ซูมต่ำกว่า 60% ยุบเป็นโหมดสรุปเหมือนเดิม

## ไม่ย้าย (ตั้งใจ)

- ภาพจำลองฝีเข็ม `components/embroidery/stitch-preview.tsx` — วาดด้วย canvas ซูมได้ถึง 40 เท่า (WorkStage ขยายกล่องงานจริง → canvas ใหญ่เกินหน่วยความจำ) · มีซูม/1:1/แผนที่ย่อ/ปุ่มกลางเลื่อนของตัวเองอยู่แล้ว
- `components/block-print/use-zoom.ts` (useCanvasZoom) — ลบแล้ว 2026-12-14 (เจ้าของอนุญาต) หลังทุกหน้าย้ายมาใช้ WorkStage

## สิทธิ์ / audit

ไม่มี — เป็นแค่การแสดงผล (ไม่บันทึกข้อมูลงาน) · ค่าซูมจำต่อคนผ่าน `useUserPref`

## ข้อจำกัด

- ซูม 25% – 800% ของพอดีจอ
- นิ้วเดียวบนชิ้นงาน (มือถือ) = ลากชิ้น · นิ้วเดียวบนพื้นหลัง = เลื่อนแบบปกติของเครื่อง
