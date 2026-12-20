# 🧭 ผังวางแผนระบบ (System planning map)

หน้า `/tasks/system-map?dept=<แผนก>` — 1 ผังต่อแผนก ไว้วางแผนว่า "ระบบของแผนกนี้ต้องมีอะไร · ของเข้า/ออกทางไหน · อะไรมีแล้ว อะไรยังไม่มี"
คุยกับผู้ช่วยในแชตไหนก็ได้ที่ต่อ ERP (Claude แอป/เว็บ/เสียง · ChatGPT · Codex) → ผู้ช่วยวาดลงผัง → จอที่เปิดผังอยู่เปลี่ยนให้เห็นทันที

เจ้าของเลือก 2026-12-20 (ห้องวางแผนระบบ รอบ 3) แบบ A + ข้อ 1-6

## สีบนผัง
| สี | ความหมาย |
|---|---|
| เขียว (กล่องหน้า / emerald) | มีแล้วในระบบ — กล่องหน้า = ลิงก์ไปหน้าจริง |
| เหลือง (amber) | ยังไม่มี / ไอเดีย → กด "ทำเป็นงาน" ได้ |
| กำลังทำ / เสร็จ | สถานะ `data.status` ของกล่อง (ทำเป็นงานแล้ว = กำลังทำ) |

## ไฟล์
- `lib/system-plan.ts` — กฎ pure: แผนก · สถานะกล่อง (`nodeState`/`setNodeState`) · `applySystemOps` (คำสั่งกระดานเสียง + `add_page` / `set_state`) · ผังตั้งต้น `starterScene` (QC มีทางเข้า/ออกจาก `lib/qc-flow` + `lib/flow-map`)
- `lib/system-plan-server.ts` — อ่าน/เขียนผัง (เช็ก rev ตัวเดียวกับ `/api/canvas-sketch`) · ที่เก็บย้อนกลับ (entity `system_plan_undo/<แผนก>` เก็บ 15 ครั้ง) · ส่งสัญญาณจอเปลี่ยน · ทำเป็นงาน (`createTeamPlanItem` ของกลางใน `lib/team-plan-server`)
- `lib/board-live.ts` — ชื่อสัญญาณ "กระดานเปลี่ยน" (ไฟล์เล็ก — ตัวฟังอยู่ทุกหน้า)
- `lib/mcp/erp-system-plan-tools-server.ts` — เครื่องมือผู้ช่วย 4 ตัว
- `components/system-map/index.tsx` — ของกลาง `SystemMapView` (FlowchartBoard + แท็บแผนก + แผงขวา "ยังไม่มี" / "งานจากผัง" + ป๊อป "ทำเป็นงาน") · ใช้ 2 ที่: หน้า `/tasks/system-map` และแท็บ "ผังวางแผนระบบ" ในแผนงาน `/tasks/plan?view=system` (โหลดเฉพาะตอนเปิดแท็บ · 2026-12-20 แบบ B)
  - แผนกที่เปิด: `?dept=` ในลิงก์ชนะ → แผนกล่าสุดที่คนนี้เปิด (`useUserPref("system_map_dept")` จำร่วมกันทั้งหน้าและแท็บ · ตามไปทุกเครื่อง) → แผนกแรก
- `app/tasks/system-map/page.tsx` — หน้า (ครอบ `SystemMapView` ด้วย StandaloneShell)
- `app/api/system-plan/starter` (ผังตั้งต้น · tasks.view) · `app/api/system-plan/task` (GET งานจากผัง · POST ทำเป็นงาน tasks.create)

## เครื่องมือผู้ช่วย (MCP)
| ชื่อ | ทำอะไร | ระดับ |
|---|---|---|
| `system_map_view` | ไม่ระบุแผนก = ทุกผัง+นับ · ระบุ = กล่อง b1… + สถานะ + ลิงก์ + งาน · เปิดผังบนจอ | อ่าน |
| `find_erp_pages` | ค้นหน้าจริงในเมนู (เช็กก่อนวาดเขียว) | อ่าน |
| `system_map_edit` | วาด/แก้ผัง (ไม่ต้องยืนยัน — กระดานวางแผน) · `undo:true` ย้อน | ร่าง (ChatGPT ใช้ได้) |
| `system_map_make_task` | กล่องเหลือง → งานแผนงานทีม (พรีวิว → confirm) | เขียนจริง |

ทุกการเขียนลง audit (`ai_connect.system_map` / `ai_connect.system_map_task` + via) · `undo_last` ย้อนได้ทั้งสองแบบ

## จอเปลี่ยนสด
เซิร์ฟเวอร์ `broadcastBoardChanged` → ห้อง private `screen:<user>` event `board` → `components/screen-open-listener` → window event `erp:board-changed` → `FlowchartBoard` (ถ้าเปิดกระดานนั้น) โหลดของล่าสุด รวมกับที่กำลังวาด (`mergeFlowScenes`) + ไฮไลต์กล่องที่เปลี่ยน
กระดานอื่นใช้ได้ด้วย: เซิร์ฟเวอร์ส่ง payload `{entity_type, entity_id, rev, changed, by, at}` ห้องเดียวกัน

## แก้ไข · ย้อนกลับ · ลบ
- แก้/ลบกล่องบนหน้าเว็บได้ตามปกติ (Ctrl+Z + ประวัติเวอร์ชันของ FlowchartBoard)
- การแก้จากแชตย้อนได้ (`system_map_edit undo:true` หรือ `undo_last`) — ถ้ามีคนแก้ต่อหลังจากนั้น ย้อนแล้วของที่แก้ทีหลังหายด้วย (ผู้ช่วยบอก)
- งานที่ทำจากกล่อง ลบได้ในหน้าแผนงาน · undo_last ลบงาน + กล่องกลับเป็นเหลือง

## ยังไม่ทำ
- เมนูในแอปงาน (แถว `erp_menu_items`) — ต้องให้เจ้าของอนุญาตก่อน (แก้ข้อมูลจริง)

## การ์ดรายละเอียด "ทำงานยังไง" (2026-12-20 · เจ้าของเลือกข้อ 1-4)
- กดเส้น / ป้ายบนเส้น / กล่อง → การ์ด: มีจริงหรือยัง · ทำงานยังไง · ปุ่มเปิดหน้าจริง · แก้ได้ (คอม = การ์ดขวาบนของผัง · มือถือ = BottomSheet) — `app/tasks/system-map/detail-card.tsx`
- เก็บในกระดาน: เส้น `detail` + `state` (have/planned · planned = เส้นประ) · กล่อง `data.detail` (`lib/flowchart.ts`) · แก้ผ่าน `onDetailApi` ของ FlowchartBoard = บันทึกอัตโนมัติ + ย้อน Ctrl+Z
- เส้นไม่ได้ตั้ง state = ตามกล่อง 2 ข้าง (`lineState`) · กล่องจากผังงานกลางที่ยังไม่มีคำอธิบาย → ดึง `FLOW_EDGES[].detail` (`flowInfoForLabel`)
- ผู้ช่วย: `connect`/`add_node` มี `detail` · `connect` มี `state` · `set_detail` แก้ทีหลัง · `system_map_view` คืน detail + `real` ของเส้น
- ⚠️ เครื่อง dev (StrictMode) BottomSheet จะปิดเองหลังเปิด (useBackClose รัน 2 รอบ) — เว็บจริงไม่เป็น
