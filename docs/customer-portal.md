# พอร์ทัลลูกค้า (Customer Portal)

หน้าให้ลูกค้าดูงานของร้านตัวเอง — เข้าด้วย LINE (แตะลิงก์ในไลน์ / สแกน QR) ไม่ต้องมีรหัส

- ลิงก์: `https://liff.line.me/2010621559-NELkN0OU?me=portal` (เพิ่ม `&tab=order|images|samples|bills` เพื่อเปิดแท็บนั้น)
- ปุ่มเมนูไลน์ลูกค้า "ร้านของฉัน" (`portal`) — ต้องกด "สร้างเมนูในไลน์" ที่ `/admin/line` ใหม่ถึงจะโผล่
- เจ้าของเลือก 2026-12-03: แบบ A (แถบล่าง 5 ปุ่ม เปิดมาเจอสถานะงาน) + ข้อ 1 ตะกร้า→ใบสั่งรอพนักงานยืนยัน · 2 สั่งซ้ำ · 3 หลายคนต่อร้าน · 4 พนักงานดูแทนลูกค้า

## ส่วนต่าง ๆ

| ส่วน | หน้า | หลังบ้าน | ข้อมูลจาก |
|---|---|---|---|
| สถานะงาน `status` | `app/a/portal/status.tsx` | `lib/customer-portal/status-server.ts` | ใบสั่งขาย + ใบสั่งผลิต (customerOrders) |
| สั่งของ `order` | `app/a/portal/order.tsx` | `lib/customer-portal/order-server.ts` | สินค้าแบรนด์ของร้าน → ใบสั่งรอยืนยัน |
| รูปสินค้า `images` | `app/a/portal/images.tsx` | `lib/customer-portal/images-server.ts` | รูปสินค้าแบรนด์ของร้าน |
| งานตัวอย่าง `samples` | `app/a/portal/samples.tsx` | `lib/customer-portal/samples-server.ts` | Design Dashboard (design_sheets ของแบรนด์) |
| ยอดค้าง `bills` | `app/a/portal/bills.tsx` | `lib/customer-portal/bills-server.ts` | ใบวางบิล (erp_playground_billing_notes) |

แต่ละส่วนแก้แค่ 2 ไฟล์ของตัวเอง — โครง/ความปลอดภัยอยู่ที่ไฟล์กลางด้านล่าง

## ความปลอดภัย (ห้ามข้าม)

1. **ตัวตน** — `lib/customer-portal-server.ts` `portalCtxFromLine`: ตรวจ LINE id_token ใหม่ทุกครั้ง → `line_customer_links` (linked) → ร้าน → แบรนด์ (`brands.default_customer_id(s)` + แบรนด์ลูก) · **ไม่รับรหัสร้าน/แบรนด์จากหน้าเว็บ**
2. **ตัวจัดการส่วน** ได้ `ctx` (partnerId, brandIds) — ต้องกรองด้วย ctx ทุก query
3. **ตัวกันข้อมูลหลุด** `assertCustomerSafe` — คำตอบมีช่องชื่อ cost / margin / profit / internal / supplier / created_by / … = ไม่ส่งออกเลย (error) · ราคาขายของร้าน/ยอดบิลส่งได้ (`unit_price`, `amount`, `grand_total`)
4. **โหมดดูแทน** (แอดมินในไลน์ "ดูแทนร้าน" · พนักงานบน PC) = อ่านอย่างเดียว: คำสั่งที่ไม่ขึ้นต้น `list/get/view/load/search` ถูกปฏิเสธ
5. **ส่วนที่เห็นรายคน** (ข้อ 3) — `line_customer_links.portal_sections` (ว่าง = ทุกส่วน) + `contact_role` ตั้งที่ `/admin/line` แท็บร้านค้า → "บทบาท/ส่วนที่เห็น" (ย้อนกลับได้)
6. **ประวัติ** — เปิดดูลงให้อัตโนมัติ (`portal.<section>.<op>`) · คำสั่งแก้ให้ตัวจัดการเรียก `portalAudit(..., { changes: auditDiff(before, after) })` เอง

## พนักงานดูแทนลูกค้า (ข้อ 4)

`/admin/line` → แท็บร้านค้า → "ดูแบบลูกค้า" = พอร์ทัลจริงของร้านนั้น (อ่านอย่างเดียว) · API `/api/admin/customer-portal` สิทธิ์ `so.view`

## เพิ่มคำสั่งในส่วน

```ts
// lib/customer-portal/<section>-server.ts
export const orderHandler: PortalHandler = async (admin, ctx, op, body) => {
  if (op === "list") return { ready: true, items: [...] };          // อ่าน: ลงประวัติให้เอง
  if (op === "add_line") { /* แก้: เช็ก ctx.partnerId + portalAudit(..., changes) */ }
  throw new PortalUserError("คำสั่งไม่ถูกต้อง");
};
```

หน้าเว็บได้ `data` (ผล list), `call(op, body)`, `reload()`, `readOnly`, `head` (ร้าน/แบรนด์) — ดู `app/a/portal/types.ts`

## สิ่งที่เจ้าของต้องตั้งก่อนใช้จริง

- ตั้ง "ลูกค้าประจำแบรนด์" ที่หน้าแบรนด์ (ไม่ตั้ง = ร้านไม่เห็นสินค้า/รูป/ตัวอย่าง)
- LINE Login channel "ISG ERP Login" ต้อง Published + Linked OA กับ ISG Trading
- ส่งลิงก์/QR รายร้านให้ลูกค้า แล้วยืนยันคำขอผูก

## เข้าด้วยรหัสลูกค้า + หน้าแบบ PC (เจ้าของเลือก 2026-12-03 ข้อ 1, 2, 3, 4, 6)

- เว็บ `isgtrading.com/portal` (app/portal/page.tsx): ปุ่ม "เข้าด้วย LINE" (liff.line.me — บนคอมให้สแกน QR) หรือ รหัสลูกค้า + รหัสผ่าน 6 หลัก
- พนักงานตั้งที่ `/sales/customer-portal` → การ์ด "เข้าด้วยรหัสลูกค้า" (สิทธิ์ so.edit): ครั้งแรกออกรหัสลูกค้า `C#####` · รหัสผ่านสุ่ม เห็นครั้งเดียว · ตั้งใหม่ = เครื่องที่จำไว้หลุด · ปิด/เปิดการเข้าใช้ (ย้อนได้)
- ตาราง `customer_portal_access` (scrypt hash + salt · RLS ไม่มี policy) · ผิด 5 ครั้งล็อก 15 นาที · คุกกี้ `cp_sess` httpOnly (จำ 30 วัน / ไม่จำ 12 ชม.) · token HMAC + `session_ver`
- API: `/api/customer-portal/login` (GET/POST/DELETE) · `/api/admin/customer-portal/access` · `/api/customer-portal` รับคุกกี้แทน id_token ได้ (viewer = customer ทำรายการได้)
- ประวัติ: portal.login / portal.login_failed / portal.locked / portal.logout · ตั้งรหัสลง changes (ไม่เก็บ hash)
- หน้าจอกว้าง ≥1024px = เมนูซ้าย (PortalView layout auto) · หน้าพนักงานกด "ดูแบบ PC" = layout pc
