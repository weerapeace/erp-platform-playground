# CanvasSketch — กระดานวาด Excalidraw (ของกลาง)

`components/canvas-sketch/index.tsx` · API: `/api/canvas-sketch` · ตาราง: `erp_canvas_sketches` · ใช้จริง: Design Sheets แท็บ "🖌 กระดาน" · Campaign Canvas · บอร์ดจ่ายงาน มุมมอง "🗂 แคนวาส" · Design Dashboard มุมมอง "แคนวาส" ต่อแบรนด์ (`design_brand_canvas` · 1 กรอบ = 1 สถานะ · ลากข้ามกรอบ = เปลี่ยนสถานะ · ลูกศรผูกการ์ด = ของอ้างอิงโชว์ในใบงาน — `components/design-dashboard/canvas-view.tsx` + `lib/design-brand-canvas.ts`)

## ใช้ทำอะไร

กระดานวาดแบบ miro ผูกกับเอกสาร 1 ใบ: วางรูปจาก clipboard (Ctrl+V) / ลากไฟล์รูป, กล่อง, ลูกศร, ข้อความ, วาดเส้นอิสระ
ตอนบันทึกระบบ **ถ่ายภาพกระดานเป็น PNG เก็บใน R2** อัตโนมัติ → ใบพิมพ์/การ์ดเอาภาพไปแปะได้

## วิธีใช้ (โมดูลไหนก็ได้)

```tsx
import { CanvasSketch } from "@/components/canvas-sketch";

<CanvasSketch entityType="design_sheet" entityId={sheetId} editable={canEdit} height="58vh" />
```

### แทรกการ์ด/โซนจากภายนอก (controlsRef.insert)

ถือ `controlsRef` แล้วเรียก `insert(skeletons)` เพื่อแทรก element ลงกลางจอ (เช่นปุ่ม "เพิ่ม SKU Card / Section") — `skeletons` เป็น Excalidraw skeleton (`{type,x,y,...}`, x/y นับจาก 0 ระบบเลื่อนไปกลางจอให้) แล้วบันทึกอัตโนมัติเอง

```tsx
const ref = useRef<CanvasSketchControls | null>(null);
<CanvasSketch entityType="creative_board" entityId={boardId} controlsRef={ref} />
// ปุ่ม:
ref.current?.insert([
  { type: "rectangle", x: 0, y: 0, width: 250, height: 130, backgroundColor: "#fff", strokeColor: "#7c3aed", roundness: { type: 3 } },
  { type: "text", x: 14, y: 14, text: "📦 SKU-001\nชื่อสินค้า", fontSize: 16, strokeColor: "#1e293b" },
]);
```

ใช้จริง: Campaign Canvas (`app/tasks/campaigns/[id]`) — ปุ่ม Section (Frame) / SKU Card / Task Card

### อ่านกระดาน + รู้ตอนบันทึก (`controlsRef.getElements` / prop `onSaved`)

โมดูลที่ต้อง "เขียนผลการลากกลับเข้าข้อมูลจริง" ใช้คู่กันสองตัวนี้:

- `getElements()` — อ่าน element ดิบบนกระดาน (อ่านอย่างเดียว) เช่นดูว่าการ์ดอยู่ใน frame ไหน (`el.frameId`)
- `patchElements(fn)` — แก้ค่าบน element ที่มีอยู่ (คืน `null` = ไม่แก้ใบนั้น) เช่นจัดการ์ดเข้าช่อง (snap) / เปลี่ยนชื่อกรอบ · ถ้าไม่มีอะไรเปลี่ยนจริงจะไม่บันทึก (กันเซฟวนไม่จบ)
- ดับเบิลคลิกการ์ด (`onCardOpen`) จะ **ข้ามกรอบ (frame)** เสมอ — กรอบครอบทั้งโซน ถ้านับด้วยจะกลืนดับเบิลคลิกของการ์ดข้างใน (เคยทำให้กดการ์ดในบอร์ดจ่ายงานแล้วไม่มีอะไรเกิดขึ้น)
- `insert(skeletons, { fitImages: false })` — ข้ามการวัดสัดส่วนรูปจริง (ใช้กรอบที่ส่งมาเลย) → แทรกการ์ดพร้อมรูปทีละร้อยใบได้ทันที ไม่ต้องรอโหลดรูปทีละใบ
- `onSaved` — เรียกทุกครั้งที่บันทึกกระดานสำเร็จ (บันทึกอัตโนมัติหลังหยุดลาก ~2.5 วิ)

ใช้จริง: บอร์ดจ่ายงาน มุมมอง "🗂 แคนวาส" (`app/master/work-board/canvas-view.tsx`) — 1 frame = 1 โต๊ะ ·
ลากการ์ด "แผน" ข้ามกรอบ → `onSaved` → อ่าน `getElements()` → เทียบกับครั้งก่อน (`lib/work-board-canvas.ts` มีเทสต์) → PATCH แผนจ่ายงาน + จัดการ์ดเข้าช่อง (snap) + เขียนยอดจำนวน/ค่าแรงขึ้นหัวกรอบด้วย `patchElements` ·
การ์ด "ของจริง" ใส่ `locked: true` + สีเทา = เห็นได้ ลาก/แก้ไม่ได้

> กฎกันข้อมูลพัง: การ์ดที่หลุดออกนอกกรอบที่ระบบรู้จัก ให้ถือว่า "ไม่รู้" อย่าเขียนค่าว่างกลับเข้าข้อมูล

- 1 เอกสาร = 1 กระดาน (unique entity_type + entity_id)
- component จัดการโหลด/บันทึกเองทั้งหมด — **บันทึกอัตโนมัติ**: หยุดวาด ~2.5 วิ → save เอง + flush ตอนปิดแท็บ/ปิด modal · มีตัวบอกสถานะ (รอบันทึก/กำลังบันทึก/✓ แล้ว) · บันทึกพลาด (เน็ตสะดุด) → ขึ้น ⚠ + ปุ่มลองใหม่ และจะลองซ้ำเองเมื่อแก้ครั้งถัดไป
- ภาพถ่ายกระดาน: key ตายตัว `canvas-sketch/<type>/<id>.png` — บันทึกใหม่ทับของเก่า **ไม่มีไฟล์ขยะใน R2**
- ดึงภาพไปใช้: GET `/api/canvas-sketch?entity_type=..&entity_id=..` → `preview_url`

## การ์ดโฟลเดอร์ (ของกลาง `components/canvas-sketch/folder-card.tsx`)

- `<FolderCardModal open onClose onPlace={(skeletons) => controls.insert(skeletons)} />` — ป๊อปกรอกชื่อ + path แล้วคืนโครงการ์ดให้ผู้เรียกวางเอง
- `folderCardSkeleton({ path, label })` — โครงการ์ด (customData `kind: "folder"`)
- `openCanvasFolder(path)` — เรียกใน `onCardOpen` เมื่อ `data.kind === "folder"` → เปิด File Explorer ผ่าน `erpfolder:` (ลง `/erp-open-folder.reg` ครั้งเดียวต่อเครื่อง) + คัดลอก path สำรอง · กันเตือน "Leave site?" ให้เอง (suppressUnload)
- ใช้ที่: กระดานแคมเปญ (`/tasks/campaigns/[id]`) · กระดาน flowchart กลาง (`components/flowchart-board` — กล่องโฟลเดอร์ใช้ป๊อป + openCanvasFolder ตัวเดียวกัน)

## ชุดการ์ดจากระบบอื่น (ของกลาง `components/canvas-cards` — `useCardKit`)

- `const kit = useCardKit({ sketchRef, campaign?, sectionPresets?, contextLabel? })` → `kit.items` (ปุ่มเมนู: sku · parent · marketing · task · content · trend · designSheet · section · table · folder · asset · cards) · `kit.onCardOpen` (คืน false = ไม่ใช่การ์ดของชุดนี้ → หน้าจัดการการ์ดของตัวเองต่อ) · `kit.onBoardReady` · `kit.syncAll` · `{kit.ui}` (ป๊อปทั้งหมด)
- `task?: { id, brandId }` (2026-11-22) = กระดานของงาน (กระดานบรีฟ) → คอนเทนต์ที่สร้างจากกระดานผูกงาน + ขึ้นในรายการคอนเทนต์ของลิ้นชัก (event `lib/task-content-events`) · `kit.openContentFrom({ images: r2Keys, caption, sourceIds, onCreated })` = เปิดป๊อปสร้างคอนเทนต์พร้อมรูป/ข้อความจากของที่เลือก (รูปแนบด้วยไฟล์เดิม ไม่อัปซ้ำ) — ใช้ที่ `app/tasks/task-brief-board-canvas.tsx`
- `campaign` = กระดานของแคมเปญ: งาน/คอนเทนต์ที่สร้างจากกระดานผูกแคมเปญนั้น · ใบงานใหม่ใช้แบรนด์แคมเปญ · ไม่ส่ง = ไม่ผูก
- โครงการ์ด `skeletons.ts` · ตัวเลือกหลายตัว `multi-picks.tsx` · แผงข้าง + `ToolMenu` (ไอคอนเป็นข้อความหรือ `<Icon>` ก็ได้) `drawers.tsx`
- ใช้ที่: กระดานแคมเปญ (`/tasks/campaigns/[id]` — ย้ายมาจากหน้านี้ 2026-11-15) · กระดานแผนงานทีม (`components/team-plan/board-view.tsx`)
- `insert(skeletons, { at: { clientX, clientY } })` = วางตรงจุดบนจอ (เช่น ลากของจากถาดมาปล่อย) แทนกลางจอ
- `refreshCards` เขียนผลลง "กระดานตอนนี้" (2026-11-15) — ซิงค์หลายชนิดพร้อมกัน/ผู้ใช้ลากการ์ดระหว่างรอ จะไม่ถูกทับกลับ

## ฝังลิงก์ YouTube / Pinterest / TikTok

- copy ลิงก์แล้วกด Ctrl+V บนกระดาน → ได้กล่องโชว์รูป/วิดีโอ (วางหลายลิงก์ทีเดียว = เรียงเป็นแถว) · คลิกกล่อง 1 ครั้งเพื่อกดเล่น/เลื่อนในกล่อง
- YouTube/Vimeo/Figma/X ฯลฯ = ของ Excalidraw เอง · **Pinterest + TikTok = ของเรา** (`lib/social-embed.ts` + `social-embed-frame.tsx` ผ่าน prop `validateEmbeddable`/`renderEmbeddable`/`onPaste`)
  - Pinterest: ทุกภาษา (www./es./th.) + ลิงก์สั้น `pin.it` · ตัวฝังทางการ `assets.pinterest.com/ext/embed.html` (พินวิดีโอเล่นได้) · ความสูงกล่องตามสัดส่วนรูปพินจริง · ยืด/หดกล่องได้ทุกขนาด — ตัวฝังกว้างได้แค่ 236–600 และสูงตามรูป จึงย่อ/ขยายทั้งการ์ดให้พอดีกล่อง (`pinterestFit`) ไม่ถูกตัด · TikTok ตัวเล่นยืดเต็มกล่องเอง
  - TikTok: `/@user/video/<เลข>` + ลิงก์สั้น `vt./vm.tiktok.com`, `tiktok.com/t/` · ตัวเล่นทางการ `tiktok.com/player/v1` (325×578)
- `/api/social-embed?url=` (ของกลาง) ย่อลิงก์สั้น (ยอมเด้งเฉพาะโดเมน Pinterest/TikTok) + ขนาด/สถานะพิน (พินถูกลบ/ส่วนตัว → กล่องบอก "ถูกลบหรือเป็นส่วนตัว")
- ลิงก์ที่เคยวางไว้เป็น**ข้อความ**ก่อนรองรับ → ปุ่ม "📌 แปลงลิงก์ Pinterest/TikTok เป็นรูป/วิดีโอ (N)" บนแถบกระดาน (โชว์เมื่อมี) ลิงก์ที่อยู่ใกล้กันเรียงเป็นแถวเริ่มที่มุมกลุ่ม แล้วเลื่อนลงไปที่ว่างใต้ของเดิม (กล่องฝังลอยทับทุกอย่าง — กันทับโน้ต) · ลิงก์เดิมเก็บอยู่ในกล่อง · ไม่เป็นขั้น Ctrl+Z (Excalidraw ไม่รับการลบข้อความที่มีแก้ค้างภายใน — ย้อนแล้วได้ครึ่ง ๆ) · วางลิงก์ใหม่ Ctrl+Z ย้อนได้ปกติ
- กล่องฝังเก็บแค่ลิงก์ (ไม่เก็บรูปลงระบบ) → กระดานไม่หนัก · คนที่เปิดกระดานพร้อมกันเห็นเหมือนกัน · แต่ถ้าเจ้าของพิน/คลิปลบ ก็หายตาม · ไม่ติดไปในภาพแคป "ส่ง LINE"

## ข้อจำกัด / ข้อควรรู้

- ขนาดกระดานจำกัด 8MB (รูปที่วางฝังใน scene) — วางรูปใหญ่หลายรูปมากๆ จะเตือน
- ไม่มีตารางสำเร็จรูป (วาดกล่องเรียงแทน)
- ตัวเสริม: `@excalidraw/excalidraw` v0.18 — โหลดเฉพาะหน้าที่ใช้ (dynamic import) ไม่ถ่วงหน้าอื่น
- สิทธิ์ API เลือกตาม entity_type ฝั่ง server (map `PERM` ใน route): `design_sheet`→products.* · `creative_board`→tasks.* · `work_board`→products.* · `storage_plan_flow` (กระดาน flowchart แผนผังการเก็บไฟล์) / `storage_plan` (รุ่นแรก Excalidraw)→ดู assets.view / แก้ assets.manage · อื่นๆ default products.* (เพิ่ม entity ใหม่ก็เติม map — client ระบุสิทธิ์เองไม่ได้ กันสวมสิทธิ์ข้ามโมดูล)
- ลบเอกสารแม่ ไม่ได้ลบกระดานอัตโนมัติ (entity_id เป็น text ไม่มี FK) — ยอมรับได้: กระดานเก่าไม่โผล่ที่ไหน

## เทมเพลตโซนกระดาน (bento) — 2026-11-22

- ตั้งค่า: `/tasks/settings` แท็บ "เทมเพลตโซนกระดาน" → เทมเพลตหลายชุด เลือกได้ว่าใช้กับกระดานบรีฟของงาน / กระดานแคมเปญ · ลากกล่องย้าย ลากมุมขวาล่างปรับขนาด (ห้ามทับกัน) · ชนิดโซน ทั่วไป / งาน / คอนเทนต์
- เก็บที่ `ui_config` key `board_section_templates` · ตรรกะ pure = `lib/board-section-templates.ts` (เทสต์ `lib/__tests__/board-section-templates.test.ts`)
- ใช้บนกระดาน: ส่ง `board: "brief" | "campaign"` ให้ `useCardKit` + ส่ง `onSelectionChange={kit.onSelection}` ให้ `CanvasSketch`
  - ป๊อป Section → "วางเทมเพลตโซน" = วางกรอบ (frame) ทั้งชุด · `customData.sectionKind` / `sectionBatch` (ปุ่มย้อนกลับในแจ้งผลเอาชุดนั้นออก)
  - เลือกกรอบโซนงาน/คอนเทนต์ → แถบลอย ＋ งาน / ＋ คอนเทนต์ → การ์ดใหม่วางในกรอบนั้น (ผูก frameId ให้ ลากกรอบแล้วการ์ดตาม) · คอนเทนต์ผูกงาน/แคมเปญเหมือนปุ่ม Content Card
  - กรอบเก่าที่ไม่มี sectionKind → เดาจากชื่อที่ตรงกับเทมเพลต

## เส้นบนกระดาน — 2026-11-23 (`components/canvas-sketch/line-tools.tsx`)

- เลือกเส้น/ลูกศร → แถบลอย: หักฉาก / ตรง / โค้ง · 7 สี · เส้นประ · ✎ ข้อความบนเส้น · 🗑 ลบ (เข้า history = Ctrl+Z ย้อนได้)
- ชี้การ์ด/กล่อง (rectangle/ellipse/diamond) → จุด 4 ด้าน → ลากไปปล่อยบนการ์ด/กล่องอื่น = ลูกศรหักฉากผูกสองฝั่ง (`startBinding/endBinding` + `fixedPoint`) ย้ายการ์ดเส้นตาม
- เส้นใหม่จากเครื่องมือลูกศรเป็นหักฉากเป็นค่าเริ่ม (`initialData.appState.currentItemArrowType = "elbow"`)
- ปุ่มทุกปุ่มอ่านกระดาน "ตอนกด" (`api.getSceneElements()`) ไม่ใช่ค่าตอน render — กดติดกันเร็ว ๆ แล้วไม่ทับกัน (เคยพลาดตอนทดสอบ)

## โซน pre-production วิดีโอแฟชั่น (เพิ่ม 2026-11-29 · ข้อ 1-4 + 7-8 · ช็อตใหม่เก็บแบบ A)

- ชนิดโซนใหม่ใน `lib/board-section-templates` (ตั้งที่ /tasks/settings แท็บเทมเพลตโซน หรือป๊อป Section บนกระดาน):
  - **pick = เลือกรายการ** 3 แบบ: ชิปกดเลือก (ตัวเลือกตั้งต้นในเทมเพลต + เพิ่ม/แก้/ลบเฉพาะกระดานได้ — ลบ = ซ่อนในกระดานนี้ ย้อนกลับได้) · พิมพ์ข้อความ · โทนสี (สูงสุด 8)
  - **product = สินค้า**: เลือกกรอบ → ปุ่ม ＋ SKU / ＋ Parent SKU (ตั้งว่ารับแบบไหน) → การ์ดสินค้าเดิมเรียงในกรอบเอง
  - **shots = Shot list**: เลือกจากคลัง Video Shot (`ShotPickerModal`) หรือวางลิงก์ IG/TikTok/Pinterest/YouTube → ป๊อปตัดช่วงของคลัง (`ShotEditor`) → เก็บเข้าคลังด้วย (ไม่มีสิทธิ์เขียนคลัง = ใส่แค่กระดาน) · ติ๊กถ่ายแล้ว · ลากสลับ · ลบย้อนได้ · เล่นเฉพาะช่วง (`VideoSegmentPlayer`)
- ค่าบนกระดานเก็บที่ `customData.zoneValue` ของกรอบ (`cleanZoneValue`) + วาดสรุปในกรอบใหม่ทุกครั้ง (ข้อความ / แถบสี · `customData.zoneView` = id กรอบ) → พิมพ์/บันทึกรูปออกด้วย
- แผง: `components/canvas-cards/zone-panel.tsx` (PC = ลอยขวา · มือถือ = แผ่นล่างจอ) · ต่อสายใน `use-card-kit` (`writeZoneValue`, `placeCardsInZone`)
- เทมเพลตสำเร็จรูป `fashionPreProductionTemplate()` 10 โซน — ปุ่ม "＋ สำเร็จรูป: Fashion Video" ในตัวแก้เทมเพลต
