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

## 🧑 คนบนผัง (เจ้าของเลือก 2026-12-20 แบบ ข + ข้อ 1-6)
- กล่อง `person` (`lib/flowchart.ts` · `data.eid` = employees.id และ/หรือ `data.uid` = user_profiles.id · `label` = ชื่อที่โชว์) — ผังเก็บแค่ id + ชื่อ ไม่แตะประวัติพนักงาน / `avatar_config`
- เส้นจากคน → กล่อง = คนดูแล `role` main (ส้มทึบ "หลัก") / backup (ส้มประ "สำรอง") · ลากจุดข้างตัวละคร = หลัก · กดเส้นสลับบทบาท
- หน้าจอ: ปุ่ม "เพิ่มคน" (พนักงานจริง = RealEmployeePicker เป็นค่าเริ่ม เพราะพนักงานส่วนใหญ่ไม่มีบัญชีล็อกอิน · หรือ UserPicker) · กดตัวละคร = การ์ดโปรไฟล์ + กล่องที่ดูแล (`app/tasks/system-map/people.tsx` PersonCard) · การ์ดกล่องมี "คนดูแล" + ผูกคน (ทางเลือกของการลากเส้น · มือถือ)
- ตัวละคร = `PersonFigure` (components/seat-map) · ข้อมูลจาก `/api/system-plan/people` → `resolvePersonChibi` (ยังไม่แต่ง = ชุดแผนก · ช่วงเทศกาล = ชุดเทศกาล)
- ป้าย "ยังไม่มีคนดูแล" บนกล่องหน้า/กล่อง/รายการงาน (ไม่ขึ้นบนโซน/ข้อความ/โน้ต) — ขึ้นเมื่อผังมีคนอย่างน้อย 1 คน · แผงขวามีรายการกล่องที่ยังไม่มีคนดูแล
- คนใหม่เด้งขึ้น (`fc-person-pop` · ลดการเคลื่อนไหว = ไม่เด้ง) · ทุกอย่างแก้ผ่านกระดาน = ย้อน Ctrl+Z ได้
- ผู้ช่วย: `add_person {ref, name, near?}` (เซิร์ฟเวอร์หาพนักงานจริง `findPlanPerson` · ชื่อตรงหลายคน = ไม่แก้อะไร บอกตัวเลือก) · `assign {person, node, role?}` · `unassign` · `remove_person` · `system_map_view` คืน `people` + `unowned_boxes` · กติกา `lib/system-plan-people.ts`

## 🔔 แจ้งเตือนบนเส้น (เจ้าของเลือก 2026-12-20 แบบ A + ข้อ 1-5)

- **กฎชุดเดียว** กับหน้า "Canvas วางแผน Workflow" (`/tasks/workflow`) — เก็บที่ `/api/flow-map/steps` (FlowStepsScene.rules) · กฎจำเส้นของตัวเองที่ `FlowRule.map = { dept, edge }` (ไม่มีตารางใหม่ · ไม่มีระบบกฎที่ 2)
- ป้ายกระดิ่งบนเส้น (`FlowchartBoard` prop `edgeBadge`) = ชื่อกฎ + ไอคอนช่องทาง + สถานะ: **ส่งจริง** (เปิด + จับเหตุการณ์เอกสารจริง · ตัวตั้งเวลา `/api/cron/automation` ส่งทุก 5 นาทีผ่าน `lib/doc-events-server`) · **แผน · ยังไม่ส่ง** · **ปิดอยู่**
- กดป้าย = ตัวแก้เดิม `AlertRulePopup` (เมื่อไร · ช่องทาง Discord/LINE/อีเมล/ในระบบ/ทีวี · ใครรับ · ข้อความ · เปิด/ปิด · ลบลงถังขยะ) · หลายกฎบนเส้นเดียว = การ์ดเส้น
- ปุ่ม "แจ้งเตือน" บนหัวผัง = โหมดแจ้งเตือน: เส้นที่ยังไม่มีกฎขึ้นป้ายเทา "ยังไม่มีแจ้งเตือน +" → กฎใหม่เดาเอกสาร/เหตุการณ์จากกล่อง 2 ข้าง (`guessLineEvent` · หน้าในกล่องตรงกับหน้าเอกสาร · ป้ายกล่องตรงกับชื่อสถานะ)
- การ์ดเส้น (กดเส้น) มีแถวกฎ `FlowRuleRows` + สวิตช์เปิด/ปิด (`useRuleToggles`) · ทุกการบันทึกมีปุ่มย้อนกลับ
- ทุกแผนก: เอกสารที่มีขั้นในเส้นทางงาน → ขั้นนั้น · ไม่มี (เช่น ใบลา lv · ใบสั่งซื้อ po) → ขั้น `map` ("จากผังระบบ")
- สิทธิ์แก้กฎ = `admin.users` (เท่าหน้า Workflow) · คนอื่นเห็นป้ายและการ์ดแบบดูอย่างเดียว
- ผู้ช่วย: `system_map_alert {department, op: add|edit|toggle|remove, from, to | alert_id, doc, event, to_status, channels, people, related, line_group, emails, discord_channel, message, on}` · `undo=true` / `undo_last` ย้อน (audit `ai_connect.system_map_alert` เก็บกฎก่อนแก้) · `system_map_view` คืน `alerts` ต่อเส้น
- โค้ด: `lib/system-map-alerts.ts` (pure · เทสต์ `lib/__tests__/system-map-alerts.test.ts`) · `lib/system-map-alerts-server.ts` · `components/system-map/alerts.tsx`
