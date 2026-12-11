# พอร์ทัลลูกค้า — ส่วน "งานตัวอย่าง" (samples)

ลูกค้าดูงานออกแบบ/ตัวอย่างของแบรนด์ตัวเองที่ยังทำอยู่ (มาจาก Design Dashboard = `design_sheets`) พร้อมใบเสนอราคาและคอมเมนต์ · ตอบกลับ/อนุมัติ/ขอแก้ได้

- หน้า: `app/a/portal/samples.tsx` (รายการ) · `app/a/portal/sample-detail-view.tsx` (รายละเอียด — ใช้ร่วมกับลิงก์แชร์)
- หลังบ้าน: `lib/customer-portal/samples-server.ts` · กติกา: `lib/customer-portal/samples-shared.ts`
- ลิงก์แชร์: `lib/design-sheet-share-server.ts` · หน้า `app/portal/sample/[token]` · API `/api/sample-share` (ลูกค้า) + `/api/design-sheets/[id]/share-links` (พนักงาน)
- เทสต์: `lib/__tests__/customer-portal-samples.test.ts` + `customer-portal-samples-respond.test.ts`
- เจ้าของเลือก 2026-12-03: การ์ดงาน + แตะดูรูป + แถบขั้นตอน 4 ช่อง · ไม่เอาปุ่มกรอง/ดันงานรอคุณตอบขึ้นก่อน
- **เจ้าของเลือก 2026-12-11:** ต่อยอดพอร์ทัลเดิม + โชว์คอมเมนต์ + ใบเสนอราคา · ข้อ 1 ลูกค้าพิมพ์คอมเมนต์ · ข้อ 2 ปุ่มอนุมัติ/ขอแก้ · ข้อ 3 แนบรูป · ข้อ 4 ลิงก์แชร์รายใบไม่ต้องล็อกอิน

## คำสั่ง (op)

| op | ทำอะไร |
|---|---|
| `list` | ใบงานของ `ctx.brandIds` ที่ `is_active` และสถานะยังไม่จบ + รูปปก (`designSheetCoverMap` ของกลาง) · ร้านที่ยังไม่ผูกแบรนด์ = `no_brand: true` |
| `get` `{ id }` | รูป (สูงสุด 40) + คอมเมนต์ + ใบเสนอราคา · เช็กซ้ำว่าเป็นแบรนด์ของร้าน + ยังเปิดอยู่ · `can_comment` = ลูกค้าจริงเท่านั้น · `can_respond` = + สถานะ `sent_customer` |
| `view_quote` `{ id, quote_id }` | HTML ใบเสนอราคา (ตัวสร้างใบพิมพ์กลาง `buildQuotationHtml` หน้าตาค่าตั้งต้น) → ป๊อปดู + พิมพ์/บันทึก PDF |
| `add_comment` `{ id, kind, body, image_count }` | ลง `design_sheet_comments` (`source='customer'` · `portal_partner_id` · `portal_author` · `portal_kind`) + กระดิ่ง `design_sheet.portal_comment` · `approve`/`revise` ได้เฉพาะงาน "รอคุณตอบ" · **ไม่เปลี่ยนสถานะใบงาน** (พนักงานเปลี่ยนเอง) |
| `add_comment_image` `{ comment_id, data, type }` | แนบรูปทีละรูป (JPG/PNG/WEBP ≤1.5MB หลังย่อในเครื่อง · สูงสุด 4 รูป) → R2 `design-sheets/portal/<sheet>/…` + `erp_playground_attachments` entity `design_sheet_comment` |
| `edit_comment` / `delete_comment` / `restore_comment` | เฉพาะคอมเมนต์ที่ร้านนี้พิมพ์เอง · ลบ = ลบแถว (รูปแนบเก็บไว้) + snapshot ในประวัติ → ปุ่มย้อนกลับกู้ได้ภายใน 24 ชม. |

ทุก op แก้ข้อมูลลงประวัติ `portal.samples.*` พร้อม `changes: auditDiff` · โหมดดูแทน (แอดมิน/พนักงาน) = `runPortal` บล็อก op แก้ข้อมูลทั้งหมด

## อนุมัติ / ขอแก้ ในข้อความคอมเมนต์

เก็บคำนำหน้าใน `body` ให้ทุกที่ที่อ่าน body (ใบพิมพ์/สรุป/AI) เห็นชัด: `ลูกค้าอนุมัติตัวอย่าง` · `ลูกค้าขอแก้: …` — พอร์ทัลตัดคำนำหน้าออกแล้วโชว์ป้ายแทน (`portalCommentDisplay`) · หน้าพนักงานโชว์ป้าย "ลูกค้าพิมพ์เอง · ชื่อ" + อนุมัติ/ขอแก้ (`components/design-sheet-detail/portal-comment-badge.tsx`)

## ใบเสนอราคาที่ลูกค้าเห็น

ผูกผ่าน `design_sheet_quotations` · เฉพาะสถานะ `sent` / `accepted` / `converted` (ร่าง/ยกเลิก/ไม่ผ่าน ไม่ส่งออก) · ในพอร์ทัล: ถ้าใบเสนอราคามี `customer_id` ต้องเป็นร้านนี้ · ⚠️ ณ 2026-12-11 ใบที่ผูกกับใบงาน 28 ใบ เป็นร่าง 21 → ลูกค้าเห็นต่อเมื่อพนักงานกด "ส่ง" ใบเสนอราคา

## ลิงก์แชร์รายใบ (ข้อ 4)

- พนักงาน: ใบงานออกแบบ → แท็บ Comment ลูกค้า → "ลิงก์ให้ลูกค้าดูงานนี้" → สร้าง (30 วัน, คัดลอกให้) · ยกเลิก (มีย้อนกลับ) · เปิดใช้อีกครั้ง+ต่ออายุ · `products.edit`
- ลูกค้า: `isgtrading.com/portal/sample/<token>` (ลิงก์จาก `absoluteUrl` ของ `lib/app-url`) · ดูอย่างเดียว · ใบที่ถูกรวมไปใบหลัก = ตามไปใบหลัก
- ตาราง `design_sheet_share_links` (RLS เปิด ไม่มี policy = service role เท่านั้น) · token สุ่ม 24 ไบต์ · ส่งผ่าน POST ไม่ใส่ query string · ทุกการสร้าง/ยกเลิก/เปิดดู ลงประวัติ
- ใครได้ลิงก์ก็ดูได้ → ยกเลิกได้ทุกเมื่อ · ยังไม่มีปุ่มนี้ในหน้ามือถือพนักงาน

## สถานะ → คำที่ลูกค้าเห็น (ไทย / อังกฤษ)

| ในระบบ | ลูกค้าเห็น | ขั้น |
|---|---|---|
| `design` ออกแบบ | กำลังออกแบบ / Designing | 1 |
| `revising` กำลังทำตัวอย่าง/แก้ตาม Comment | กำลังทำตัวอย่าง / แก้ตามที่คุณบอก | 2 |
| `quoted` รอส่งลูกค้า | กำลังเตรียมส่งให้คุณดู (ไม่บอกเรื่องราคา) | 2 |
| `sent_customer` ส่งลูกค้าดู | **รอคุณตอบ** / Waiting for you | 3 |
| `approved` อนุมัติ | คุณอนุมัติแล้ว · เตรียมผลิต | 4 |
| สถานะใหม่ที่ยังไม่รู้จัก | กำลังดำเนินการ / In progress | 2 |

งานที่จบแล้วไม่โชว์ = สถานะที่ตั้ง `is_terminal` ใน `erp_workflow_states` (entity `design_sheet`) · อ่านตารางไม่ได้ = ใช้ `SAMPLE_CLOSED_FALLBACK`
เจ้าของเพิ่ม/เปลี่ยนชื่อสถานะ → เพิ่มคำลูกค้า (ไทย+อังกฤษ) ใน `STAGE` ที่ `samples-shared.ts`

## ไม่ส่งให้ลูกค้าเด็ดขาด

ต้นทุน (`design_sheet_cost_lines`, `cost_extra`, `cost_snapshots`) · การแบ่งกำไร (`profit_splits`) · ร้านผลิต · `note` / `detail` · `waiting_for` · ชื่อพนักงาน (คอมเมนต์ที่พนักงานบันทึก = "บันทึกโดยทีม ISG") · ใบเสนอราคาร่าง
หลังบ้านเลือกคอลัมน์เอง + ผ่าน `assertCustomerSafe` อีกชั้น (ทั้งพอร์ทัลและลิงก์แชร์)

## ข้อจำกัด

- ใบงานที่ไม่ได้ใส่วันส่งงาน → "ยังไม่ได้นัดวัน" · ไม่ได้ตั้งแบรนด์ → ไม่ขึ้นในพอร์ทัลร้านไหนเลย · สูงสุด 300 ใบต่อร้าน
- ใบเสนอราคาในพอร์ทัลใช้หน้าตาค่าตั้งต้น (ไม่ใช้แม่แบบที่พนักงานปรับ)
