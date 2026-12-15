# 🧰 ชุดกระดานแก้งาน (board-kit) — ของกลาง

`components/board-kit` + `lib/board-kit.ts` · เพิ่ม 2026-11-26 (เจ้าของขอ "ปุ่มขยายกระดาน + กล่องเครื่องมือใช้สะดวก" · เลือกแบบ A)

> ⚠️ **2026-11-28 เจ้าของสั่ง "เอาระบบล็อกกระดานออกทั้งระบบ"** — ลบ `useBoardLock` / `BoardLockButton` / `BoardLockHint` / คีย์ L / ล็อกเข้มออกแล้ว
> ลูกกลิ้ง: เจ้าของเลือก **"เลื่อนหน้าเว็บ"** — หมุนเฉย ๆ = เลื่อนหน้าเว็บ (กรอบที่ซูมจนล้น = เลื่อนภาพในกรอบ) · **Ctrl/⌘ + ลูกกลิ้ง = ซูม** · ปุ่ม − / + ยังซูมได้ · แก้งานได้ทันทีไม่ต้องปลดอะไร
> ห้ามใส่ระบบล็อกกลับเอง

## ใช้ทำอะไร
| ชิ้น | ทำอะไร |
|---|---|
| `BoardToolbox` | **แถบเครื่องมือแบบ Photoshop (2026-12-14)**: ไอคอนแถวเดียว (ชื่อ+ปุ่มลัดขึ้นตอนชี้) · เครื่องมือ `stack` เดียวกัน = ปุ่มเดียว มีสามเหลี่ยมมุม → คลิกสามเหลี่ยม/คลิกขวา/กดค้าง = เลือกตัวอื่น (จำตัวล่าสุด) · ยาวเกินกระดาน = เลื่อนในแถบ · ปุ่ม **…** = ซ่อน/โชว์/เรียง/แผงลอย/คืนค่าเดิม (จำต่อคน key `<prefKey>_cfg` · ซ่อนแล้วปุ่มลัดยังใช้ได้) · **ลากปุ่มออกนอกแถบ = แผงลอย** ลากย้ายได้ กด × เก็บกลับ · ลากหัวแถบย้าย (float) · มือถือ = แถบล่าง ปุ่มกลุ่มแตะแล้วเลือกตัวในกลุ่ม |
| `BoardShortcuts` | ป๊อปปุ่มลัดทั้งหมด (กด **?** หรือปุ่ม "ปุ่มลัด ?" ในกล่อง) |
| `BoardFullscreenButton` | ปุ่มขยายเต็มจอ ขนาดเท่าปุ่มซูม — ใช้คู่ `useFullscreenStage(key, { phoneAlways: false })` (ของกลางเดิม FullscreenStage · **F = ขยาย** · Esc = ออก) |
| `wheelAction(ctrl)` (lib) | `"zoom"` เมื่อกด Ctrl/⌘ · `"pass"` = ไม่ต้องทำอะไร ปล่อยเบราว์เซอร์เลื่อนเอง |
| `WorkStage` · `useWorkStage` (`components/work-stage` · docs/work-stage.md) | พื้นที่งานล็อกอยู่กับที่ + ซูม (Ctrl+ลูกกลิ้ง / ถ่าง 2 นิ้ว / ปุ่ม) + เลื่อน + แผนที่ย่อ — แทน useCanvasZoom เดิม (ลบแล้ว 2026-12-14) |

## วิธีใช้
```tsx
const fs = useFullscreenStage("my_board_fullscreen", { phoneAlways: false });
const groups: BoardToolGroup[] = [
  { key: "edit", label: "แก้งาน", tools: [
    { key: "select", icon: "i:pointer", label: "เลือก", hotkey: "V", active: tool === "select", onClick: () => setTool("select") },
    { key: "draw", icon: "i:line", label: "วาดเส้น", hotkey: "D", active: tool === "draw", onClick: () => setTool("draw") },
  ] },
  { key: "hist", label: "ประวัติ", tools: [
    { key: "undo", icon: "i:arrow-back-up", label: "ย้อนกลับ", hint: "Ctrl+Z", disabled: !canUndo, onClick: undo },
  ] },
];
<FullscreenStage fs={fs}>
  <div className="relative">   {/* กรอบกระดาน */}
    <MyCanvas onWheel={(e) => { if (wheelAction(e.ctrlKey || e.metaKey) === "pass") return; e.preventDefault(); /* ซูม */ }} />
    <div className="absolute right-2 top-2 flex flex-col gap-1">…ปุ่มซูม… <BoardFullscreenButton on={fs.on} onToggle={fs.toggle} /></div>
    <BoardToolbox prefKey="my_toolbox" groups={groups} />
  </div>
</FullscreenStage>
```
- `stack` = รหัสกลุ่มย่อย (เช่น `"zoom"` ให้ พอดีจอ/ซูมเข้า/ซูมออก) — ใส่ให้เครื่องมือที่ใช้นาน ๆ ครั้งรวมกัน แถบจะสั้นลง · `defaultFold` เลิกใช้แล้ว (ส่งมาได้ ไม่มีผล) · ตัวช่วยล้วน `toolboxSlots` / `moveToolSlot` / `parseToolboxCfg` อยู่ `lib/board-kit.ts` (เทสต์ `lib/__tests__/board-kit-toolbox.test.ts`)
- `hotkey` = ตัวอักษรเดียว ชุดกลางผูกให้ (ใช้ตำแหน่งปุ่ม → แป้นไทยกดได้ · ไม่ทำงานตอนพิมพ์ในช่อง) — **หน้าห้ามผูกปุ่มเดียวกันซ้ำ** (เคยหมุน 2 รอบ) · **ห้ามใช้ F** (F = เต็มจอของ FullscreenStage) · `hint` = ปุ่มลัดที่หน้าผูกเอง แค่โชว์ (เช่น Ctrl+Z)
- `layout`: `float` (ค่าเดิม กล่องลอยลากได้) · `rail` (แถบไอคอนผอมชิดซ้าย ชื่อ+ปุ่มลัดขึ้นตอนชี้ ไม่ลาก) · `bar` (แถบแนวนอนวางปกติ ไม่ลอย — วางใต้กระดานบนมือถือ) · `phone="hide"` = มือถือไม่โชว์ในกระดาน (คู่กับแถบ `bar` ที่หน้าวางเอง · ใส่ `hotkeys={false}` ให้ตัวที่ 2 กันปุ่มลัดซ้ำ) — ใช้ที่หน้าไฟล์ปัก (2026-12-05)
- ล้อเมาส์ต้องผูก `passive: false` และ **ห้าม preventDefault ตอน "pass"** (ไม่งั้นหน้าเว็บเลื่อนไม่ได้)

## ห้ามใช้เมื่อไหร่
- กระดานวาด Excalidraw (`CanvasSketch`) / ผัง `FlowchartBoard` — มีแถบเครื่องมือของตัวเอง
- ดูรูปซูมเฉย ๆ ไม่มีเครื่องมือ → `ZoomBox`

## สิทธิ์ / ประวัติ
- เก็บแค่ค่าตั้งส่วนตัว (ตำแหน่งกล่อง · เต็มจอ ใน user_ui_prefs) ไม่ใช่ข้อมูลธุรกิจ — ไม่ต้องลง audit log
- ย้อนกลับ/ทำซ้ำเป็นของหน้าที่ใช้ (ส่งเป็นเครื่องมือในกลุ่ม "ประวัติ")

## ใช้อยู่ที่
- ไฟล์ปัก `/master/embroidery/<id>` (`components/embroidery/editor.tsx` + `stitch-preview.tsx` prop `controls`/children) — `embroidery_toolbox` · `embroidery_board_fullscreen`
- บล็อกพิมพ์ `/master/block-print/<id>` — หน้าเลือกชิ้น `grouper.tsx` (`block_print_group_toolbox`) · หน้าจัดวาง `layout-editor.tsx` (`block_print_layout_toolbox`) · เต็มจอ `block_print_board_fullscreen`
- วางแบบบนผ้าลาย `/master/fabric-lay/plans/<id>` — `fabric_lay_toolbox` (หมุน R · พลิก M · เอาออก · ย้อน/ทำซ้ำ) · มือถือ: ไม่ได้เลือกชิ้น = นิ้วเลื่อนหน้าเว็บ · เลือกชิ้นแล้ว = นิ้วลากชิ้น
- คลัง 3D `/inventory/layout` — `warehouse3d_toolbox` (เลือก/ย้าย V · มือ H · หมุนมุมมอง O · ปรับขนาด S · วัดระยะ M · วาดผนัง W · หมุน R · ทำสำเนา · ย้อน/ทำซ้ำ) · เต็มจอ `warehouse3d_fullscreen` · **ยกเว้นลูกกลิ้ง: ซูมทันที** (เจ้าของเลือก 2026-12-02 เพราะภาพ 3D เต็มกรอบอยู่แล้ว) · Space ค้าง = มือชั่วคราว (ใน Warehouse3D)
- หน้าต่างวาดชิ้น `ShapeEditor` — ใช้แค่ `wheelAction` (ลูกกลิ้ง = เลื่อนหน้าเว็บ · Ctrl = ซูม) · แถบเครื่องมือ/เต็มจอ/ย้อนกลับ ของตัวเอง (lib/pattern-tools)

## ไม่ใส่ (เจ้าของตัดสินแล้ว)
- ป๊อปแกะจากรูป (`pattern-studio/photo-modal`) — คงแบบเดิม: ลูกกลิ้งซูมทันที (เจ้าของสั่ง 2026-11-27 "คงแบบเดิม")

## ข้อจำกัด
- กล่องเครื่องมือจำตำแหน่งเป็น px จากมุมซ้ายบนของกระดาน — กระดานเล็กลงจะถูกดันกลับเข้าในกรอบเอง
- ค่า `*_board_lock` ที่เคยจำไว้ใน user_ui_prefs ยังค้างอยู่ (ไม่มีใครอ่านแล้ว ไม่กระทบ)

## แคนวาสวางแผน Workflow — แถบบน + ชั้นวาด (2026-12-15)

หน้า `/tasks/workflow` (WorkflowCanvas โหมด `stage`) มีแถบเครื่องมือด้านบน (`BoardToolbox layout="bar"`) ตามกระดานวาด:
สั่งด้วยเสียง · นำเข้า md · กล่อง · ข้อความ · เริ่ม/จบ · คำถาม · ที่เก็บ · ไฟล์ · โฟลเดอร์ · หน้าใน ERP · โน้ต · รายการงาน · บุลเล็ต · ไอคอน · ไอคอนแอป · อัตโนมัติ · กรอบโซน · รูปทรง · สไตล์ · วาง · ลูกศร (ตรง/โค้ง/หักมุม) · ปากกา · ย้อน/ทำซ้ำ + ช่องค้นหาบนแคนวาส + ปุ่มเต็มจอ

- ข้อมูลชั้นวาดเก็บใน `WfLayout.flow` (FlowScene รูปแบบเดียวกับกระดานวาด) + `WfLayout.ink` (เส้นปากกา) → ใช้ตัวกลาง `applyBoardOps` / `BoardVoicePanel` / `BoardMdImportPanel` / `ShapePalette` / `AppIconModal` / `StoragePlaceModal` ได้ตรง ๆ ไม่ได้เขียนใหม่
- ลูกศรต่อกับกล่องสถานะ/โน้ต/การ์ดหน้าได้ ผ่านปลาย `sys:<key>` · `sys:note:<id>` · `sys:page:<id>` (`lib/workflow-canvas-draw.ts`)
- ตัวช่วยล้วน (ล้างข้อมูล · ลูกศร · ค้นหา · คัดลอก/วาง) = `lib/workflow-canvas-draw.ts` · ชิ้นแสดงผล = `components/workflow-canvas/flow-layer.tsx`
- ปุ่มลัด: B กล่อง · T ข้อความ · S เริ่ม/จบ · Q คำถาม · R ลูกศร · D ปากกา · Del ลบ · Ctrl+C/V/D · Ctrl+Z · ลากไฟล์ .md มาวาง = นำเข้า md (F ยังเป็น "พอดีจอ" — เต็มจอใช้ปุ่มเท่านั้น)

### รอบ 2 — ทำงานแบบแผนงาน (2026-12-15)
- แถบบน = คน (เพิ่มคน · ผูกคน · วางทีมอัตโนมัติ) · แสดงผล · เสียง/md · ย้อน/ทำซ้ำ · ค้นหา · เต็มจอ
- แถบซ้าย = เครื่องมือวาด (`BoardToolbox wrap`) — ยาวเกินกระดานแล้วกางเป็นคอลัมน์ที่ 2, 3 แทนการเลื่อนในแถบ
- ดับเบิลคลิกชิ้นวาด = พิมพ์ในกล่องเลย (`FlowInlineEdit`) · รายการ: บรรทัดแรกหัวข้อ ถัดไปเป็นข้อ · ดับเบิลคลิกลูกศร = ใส่ข้อความบนเส้น
- ลากที่ว่าง = ลากคลุมเลือกหลายชิ้น (Shift = เพิ่ม) → ลากย้ายทั้งกลุ่ม · Del ลบ · Ctrl+A เลือกทั้งหมด · เลื่อนจอ = Space ค้าง / ปุ่มกลาง / ล้อเมาส์ / มือจับ · จอสัมผัสลากนิ้ว = เลื่อนจอ
- คลิกขวา (มือถือกดค้าง) = เมนูของชิ้นนั้น ผ่านของกลาง `useContextMenu` · ปุ่ม "สไตล์" ทางซ้ายทำได้เหมือนกัน (ไม่ต้องคลิกขวา)
- แอนิเมชันรายชิ้น `WfLayout.fx` (เต้น · เด้ง · เรืองแสง · สั่น) ใช้กับกล่องสถานะ ชิ้นวาด โน้ต การ์ดหน้า · ลูกศร: อัตโนมัติ = วิ่งเมื่อขั้นปลายทางมีงาน / วิ่งตลอด / ไม่วิ่ง · ปิดทั้งหมดด้วยปุ่ม "ภาพเคลื่อนไหว"
