# สถานะแผนก ("เช็คสถานะ…") — ของกลาง

**ใช้ทำอะไร:** หน้าเดียวสรุปทุกหน้าในเมนูของแผนก (`/status/<แผนก>`) + ให้ Claude/Codex เปิดหน้านี้บนจอผู้ใช้ และตอบตัวเลขเดียวกันในแชต

| ส่วน | ไฟล์ |
|---|---|
| รายชื่อแผนก · รูปข้อมูล · ตัวช่วยคำนวณ (pure) | `lib/dept-status.ts` |
| ประกอบสรุปจากเมนูจริง (`erp_menu_items` ตาม app_keys) | `lib/dept-status-server.ts` |
| ตัวอ่านตัวเลขของแต่ละหน้า | `lib/dept-status-sources-server.ts` |
| API หน้าเว็บ | `GET /api/dept-status/[dept]` |
| หน้าจอ | `components/dept-status` · `app/status/[dept]` · `app/status` |
| เครื่องมือ MCP | `lib/mcp/erp-status-tools-server.ts` (`open_dashboard`, `department_summary`) |
| เปิดหน้าบนจอ | `lib/screen-open(-server).ts` · `components/screen-open-listener.tsx` (ใน app/layout) |

## เพิ่มตัวเลขให้หน้าในเมนู
เพิ่ม 1 รายการใน `STATUS_SOURCES` (key = path ของหน้า ไม่มี ?query) คืน `counts` + `rows`
(แถวละ คนทำ · สถานะ · กำหนด · เลยกี่วัน · คืบหน้า · ลิงก์) — หน้าจอ/เครื่องมือ Claude ได้ตัวเลขเองโดยไม่ต้องแก้
ตอนนี้มี: ดูตารางข้างล่าง · หน้าอื่นเป็นการ์ดลิงก์
ทีวีโรงงาน (`docs/tv-kiosk.md`) อ่านสรุปชุดนี้ด้วย — เพิ่มตัวอ่านที่นี่ ทีวีเห็นเองไม่ต้องแก้ทีวี

### หน้าที่มีตัวเลขแล้ว
| หน้า | อ่านจาก | คนทำ | กำหนด | ตั้งกำหนดส่งหลายใบ |
|---|---|---|---|---|
| /master/design-dashboard | design_sheets + workflow design_sheet | ผู้สร้าง (ยังไม่มีช่องคนทำ) | deadline | PATCH /api/design-sheets/{id} (products.edit) |
| /master/manufacturing-orders | manufacturing_orders (draft/confirmed) | ผู้รับงานจากใบจ่ายงานที่เปิดอยู่ | internal_due_date → due_date | POST /api/mo/set-due-date (internal_due_date, cascade:false) |
| /master/work-board | mo_work_orders (dispatched) | assignee_name / แผนก | due_date | PATCH /api/mo/work-orders/{id} (work_board.dispatch) |
| /master/qc-warehouse | mo_work_orders (received−qc_pulled>0) + qc_warehouse_items (defect/repairing) | ช่าง / คนซ่อม | due_date ของใบจ่ายงาน | — |
| /master/material-readiness | lib/mo-material-readiness-server (ตัวเดียวกับหน้านั้น) · แถว = ใบที่ยังไม่พร้อม | — | due_date ของ MO | — (inTotals:false ไม่นับซ้ำกับ MO) |
| /purchasing/orders | purchase_requests_v2 status=waiting | ผู้ขอซื้อ | — (อายุในชื่อ) | — |
| /purchasing/po-list | purchase_orders_v2 ร่าง/สั่งแล้ว/รับบางส่วน + % รับจากบรรทัด | ผู้ขอซื้อ | expected_date | — |
| /purchasing/receive | PO สั่งแล้ว/รับบางส่วน (inTotals:false) | ผู้ขอซื้อ | expected_date | — |
| /purchasing/line-orders | purchase_order_captures pending (สิทธิ์ po.view) | — | — | — |
| /inventory | erp_playground_stock_balances ติดลบ / จองเกินของที่มี (สิทธิ์ stock.view) · แบรนด์ = คลัง | — | — | — |
| /inventory/count | erp_stock_counts status=counting | ผู้เปิดรอบ | — (อายุในชื่อ) | — |
| /tasks | erp_creative_tasks (รอคิว…ติดปัญหา, สิทธิ์ tasks.view) | ผู้รับงาน (taskAssigneesMap) | due_date | — |
| /tasks/content-calendar | erp_creative_content ร่าง/พร้อม/ตั้งเวลา | ผู้รับผิดชอบ (ไม่มี = ผู้สร้าง) | scheduled_at | — |
| /sales/orders | so_orders ร่าง/ยืนยัน/ผลิต/พร้อมส่ง/ส่งแล้ว (ไม่นับใบที่ถูกรวม) | พนักงานขาย | due_date (ตั้งหลายใบได้ ผ่าน /api/so-orders/due) | บริษัทที่ออกบิล |
| /quotations | erp_playground_quotations ร่าง/ส่งแล้ว | พนักงานขาย | valid_until (วันหมดอายุราคา) | — |
| /master/platform-orders | platform_orders ที่ needsAction (กติกาเดียวกับศูนย์ร้านออนไลน์) | — | ship_by_at → วันที่ไทย | แบรนด์ |
| /order-ops/instructions | order_instructions ยังไม่ทำ (ไม่นับลบ/ทดลอง) | คนบันทึก | — | — |
| /billing-notes | erp_playground_billing_notes ยังไม่วางบิล/วางบิลแล้ว | — | due_date (วันครบชำระ) | — |
| /loan-installments | loan_installments ยังไม่ตัดจ่าย ในตารางผ่อนที่ active (ครบใน 30 วัน + เลยกำหนด) — กติกาเดียวกับกระดานเงินสด | ผู้รับผิดชอบสัญญา | due_date | ผู้ให้กู้ |
| /debt-cards | debt_cards ยอดใบแจ้งยอด − จ่ายแล้ว > 0 | — | due_date | ธนาคาร |
| /app/china-pay | china_bills ที่ยังไม่โอน (ไม่นับยกเลิก) | — | transfer_date (วันที่ตั้งใจโอน) | — |
| /design/pattern-tickets | pattern_tickets (new/doing/fix/review) | assignee_name | due_date | — (เมนูปิดอยู่ ยังไม่โชว์) |

แผนกที่ไม่มีแอปของตัวเอง (DeptDef.page เช่น production-wip → /tasks) = การ์ดเดียวของหน้านั้น ถ้าคนนี้เห็นเมนู

ไม่ทำ: MRP (/master/material-requirements ตารางว่าง) · งานเหมา (= ใบจ่ายงานชุดเดียวกับบอร์ดจ่ายงาน) · การ์ด inTotals:false = ไม่นับในตัวเลขรวมแผนก

bulkDue รองรับ method / idInBody / extra / perm — ค่าเดิมสำหรับย้อนกลับใช้ `row.editDue` ถ้าช่องที่แก้ต่างจากวันที่โชว์

## เปิดหน้าบนจอ (เจ้าของเลือกแบบ A · 2026-12-06)
เซิร์ฟเวอร์ยิง Supabase Realtime Broadcast ห้อง private `screen:<user id>` (RLS `screen_owner_read` — ฟังได้เฉพาะเจ้าของบัญชี)
แท็บ ERP ที่ใช้ล่าสุดเปลี่ยนหน้าเอง · ถ้ามีป๊อปเปิด/กำลังพิมพ์ → ขึ้นปุ่ม "เปิด" แทน · รับเฉพาะ path ภายใน ERP
ไม่มีแท็บเปิด = ไม่มีอะไรเกิด → เครื่องมือคืนลิงก์ให้ผู้ใช้กดเองเสมอ · ไม่ผูกกับ Claude (ผู้ช่วยตัวไหนเรียก /api/mcp ก็ได้)

## สิทธิ์ / ประวัติ
เห็นเฉพาะเมนูที่ตัวเองเห็นได้ + สิทธิ์ของตัวอ่านแต่ละตัว (ใบงานออกแบบ = products.view)
ตั้งกำหนดส่งหลายใบ = ใช้ PATCH ใบงานเดิม (ลง audit เอง · ต้อง products.edit) + ปุ่มย้อนกลับ 15 วินาที
เครื่องมือ MCP ลง audit `ai_connect.tool` ทุกครั้ง (อ่านอย่างเดียว)

## ข้อจำกัด
- ใบงานออกแบบยังไม่มีช่องคนทำ → คอลัมน์ "คน" = ผู้สร้าง
- ความคืบหน้า = ขั้นสถานะ (ขั้นแรก 15% … ขั้นท้าย 85% · จบ 100%)
- `production-wip` เปิดหน้า /tasks เดิมไปก่อน (Part F)

## เครื่องมือ AI อ่านรายการ (2026-12-06)
- `list_page_items` = รายการเต็มของหน้าเดียวที่มีตัวอ่าน (STATUS_SOURCES) + ตัวกรอง คน/สถานะ/เลยกำหนด/ไม่มีกำหนด — แทน list_* แยกทีละหน้าตามสเปก Part C (เพิ่มหน้า = เพิ่ม source + aliases ตัวเดียว ได้ทั้งหน้าจอและเครื่องมือ)
- เลือกหน้าจากคำ: ตรงทั้งคำก่อน → คำที่อยู่ในชื่อ เลือกคำที่ยาวสุด
- `list_material_shortages` = อันดับวัตถุดิบที่ขาด (lib/mo-material-readiness-server)
