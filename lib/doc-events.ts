/**
 * 🔔 ทะเบียนเหตุการณ์เอกสาร (ของกลาง · pure · เจ้าของเลือก 2026-12-13 "ป๊อปตั้งค่าแจ้งเตือน" ข้อ 1-7)
 *   ทุกแผนก → ชนิดเอกสาร (ตารางจริง) → เหตุการณ์: สร้าง · แก้ไข (ช่องไหน) · เปลี่ยนสถานะ (จาก→เป็น) · ลบ/ยกเลิก · เกินกำหนด · แนบไฟล์ · มีความเห็น
 *   ตัวจด = trigger ในฐานข้อมูล → ตาราง erp_status_events (ช่อง kind) · สร้าง/แก้/ลบ/แนบ/ความเห็น จดเฉพาะชนิดที่มีกฎใช้ (ตาราง erp_event_watch)
 *   ใช้กับกฎในป๊อปเส้นทางงาน (FlowRule.ev · auto.when.key = "doc_event") · ตัวทำงาน lib/doc-events-server
 *   เพิ่มชนิดเอกสาร = เพิ่มใน EV_DOCS + trigger ใน migration (เทสต์ lib/__tests__/doc-events.test.ts เช็กชื่อตาราง/ช่องซ้ำ)
 *   สถานะ = ทะเบียนเดียวกับ lib/automation-chain (6 ชนิดแรก) + ค่าที่มีในฐานข้อมูลจริง (สำรวจ 2026-12-13)
 */
import { isMsgFont, timeToken, mentionToken } from "@/lib/msg-format";

export type EvDept = "design" | "sales" | "production" | "purchasing" | "warehouse" | "qc" | "accounting" | "hr";
export const EV_DEPTS: Record<EvDept, { th: string; en: string; icon: string }> = {
  design: { th: "ออกแบบ", en: "Design", icon: "i:palette" },
  sales: { th: "ขาย", en: "Sales", icon: "i:file-text" },
  production: { th: "ผลิต", en: "Production", icon: "i:building-factory" },
  purchasing: { th: "จัดซื้อ", en: "Purchasing", icon: "i:shopping-cart" },
  warehouse: { th: "คลัง", en: "Warehouse", icon: "i:package" },
  qc: { th: "QC", en: "QC", icon: "i:shield-check" },
  accounting: { th: "บัญชี", en: "Accounting", icon: "i:cash" },
  hr: { th: "บุคคล", en: "HR", icon: "i:users" },
};

export type EvFieldType = "text" | "num" | "money" | "date" | "bool" | "status" | "user";
/** msg = ชื่อตัวแปรในข้อความแทนค่าดิบ (ค่าดิบใช้ในเงื่อนไขเท่านั้น · ไม่โชว์ใน "ค่าจากเอกสาร") · ref = ตารางที่ใช้แปลงรหัส → ชื่อ (ตัวส่งอ่านเอง)
 *  labels = ป้ายของค่าคงที่ (เช่น ความด่วน high → ด่วน) */
export type EvFieldRef = { table: string; key: string; th: string; en?: string };
export type EvField = { th: string; en: string; type: EvFieldType; msg?: { th: string; en: string }; ref?: EvFieldRef; labels?: Record<string, { th: string; en: string }> };
const F = (th: string, en: string, type: EvFieldType = "text", more: Partial<Pick<EvField, "msg" | "ref" | "labels">> = {}): EvField => ({ th, en, type, ...more });
const PRIORITY_LABELS = { urgent: { th: "ด่วนมาก", en: "Urgent" }, high: { th: "ด่วน", en: "High" }, normal: { th: "ปกติ", en: "Normal" }, low: { th: "ไม่ด่วน", en: "Low" } };
/** ชื่อตัวแปรในข้อความของช่องนี้ (msg ถ้ามี) */
export const evVarName = (f: EvField): { th: string; en: string } => f.msg ?? { th: f.th, en: f.en };

/** ป้ายสถานะ (ไทย/อังกฤษ) — ใช้ร่วมทุกชนิดเอกสาร */
export const EV_STATUS: Record<string, { th: string; en: string }> = {
  draft: { th: "ร่าง", en: "Draft" }, sent: { th: "ส่งแล้ว", en: "Sent" }, accepted: { th: "ตอบรับแล้ว", en: "Accepted" },
  converted: { th: "แปลงแล้ว", en: "Converted" }, rejected: { th: "ไม่อนุมัติ / ปฏิเสธ", en: "Rejected" }, expired: { th: "หมดอายุ", en: "Expired" },
  cancelled: { th: "ยกเลิก", en: "Cancelled" }, confirmed: { th: "ยืนยันแล้ว", en: "Confirmed" }, shipped: { th: "จัดส่งแล้ว", en: "Shipped" },
  in_production: { th: "กำลังผลิต", en: "In production" }, ready: { th: "พร้อมส่ง", en: "Ready" }, completed: { th: "สำเร็จ", en: "Completed" },
  delivered: { th: "ส่งแล้ว", en: "Delivered" }, issued: { th: "ออกแล้ว", en: "Issued" }, paid: { th: "ชำระแล้ว", en: "Paid" },
  done: { th: "เสร็จ", en: "Done" }, dispatched: { th: "จ่ายงานแล้ว", en: "Dispatched" }, partial: { th: "บางส่วน", en: "Partial" }, partial_return: { th: "รับคืนบางส่วน", en: "Partly returned" },
  waiting: { th: "รออนุมัติ", en: "Waiting approval" }, approved: { th: "อนุมัติแล้ว", en: "Approved" }, rfq_created: { th: "ออกใบสั่งซื้อแล้ว", en: "PO created" },
  purchase: { th: "สั่งซื้อแล้ว", en: "Ordered" }, received: { th: "รับแล้ว", en: "Received" }, good: { th: "ดี", en: "Good" },
  defect: { th: "เสีย", en: "Defect" }, repair: { th: "ซ่อม", en: "Repair" }, design: { th: "ออกแบบ", en: "Designing" },
  quoted: { th: "เสนอราคา", en: "Quoted" }, sent_customer: { th: "ส่งลูกค้า", en: "Sent to customer" }, revising: { th: "แก้ไข", en: "Revising" },
  sku_created: { th: "สร้าง SKU แล้ว", en: "SKU created" }, backlog: { th: "รอทำ", en: "Backlog" }, in_progress: { th: "กำลังทำ", en: "In progress" }, details_done: { th: "รายละเอียดครบ", en: "Details done" }, listing_done: { th: "ลงร้านครบ", en: "Listed" },
  need_review: { th: "รอตรวจ", en: "Needs review" }, revision: { th: "แก้งาน", en: "Revision" }, new: { th: "ใหม่", en: "New" },
  review: { th: "ตรวจ", en: "Review" }, pending: { th: "รอดำเนินการ", en: "Pending" }, checked: { th: "ตรวจแล้ว", en: "Checked" },
  closed: { th: "ปิดแล้ว", en: "Closed" }, repairing: { th: "กำลังซ่อม", en: "Repairing" }, shipped_back: { th: "ส่งกลับแล้ว", en: "Shipped back" },
  waiting_customer: { th: "รอลูกค้า", en: "Waiting for customer" }, "รอโอน": { th: "รอโอน", en: "Waiting transfer" }, "โอนแล้ว": { th: "โอนแล้ว", en: "Transferred" },
  "ยกเลิก": { th: "ยกเลิก", en: "Cancelled" },
};
export const evStatusLabel = (s: string | null | undefined, t: (th: string, en: string) => string = (th) => th, doc?: string): string => {
  if (!s) return "—";
  const x = (doc && (EV_DOCS as Record<string, EvDocDef | undefined>)[doc]?.statusNames?.[s]) || EV_STATUS[s];
  return x ? t(x.th, x.en) : s;
};

export type EvDoc = "ds" | "task" | "pt" | "post" | "qt" | "so" | "iv" | "dn" | "as" | "mo" | "wo" | "pr" | "po" | "gr" | "qc" | "bn" | "cb" | "lv";
export type EvDocDef = {
  dept: EvDept; th: string; en: string; table: string;
  /** ช่องเลขที่ (ไม่มี = ใช้รหัสย่อ) */
  noCol: string | null;
  /** ช่องชื่อ/หัวข้อหลัก (โชว์ในข้อความ) */
  titleCol?: string;
  href: string;
  /** ลิงก์ตรงถึงป๊อปรายละเอียดของใบ ("{ช่อง}" = ค่าจากแถว เช่น {id}) · ไม่ตั้ง/ค่าว่าง = ใช้ href (หน้ารายการ) — อ่านผ่าน docOpenPath() เท่านั้น */
  open?: string;
  statuses: string[];
  /** ช่องที่ "แก้ไข" เลือกได้ / ใช้ตั้งเงื่อนไข / เป็นตัวแปรในข้อความ */
  fields: Record<string, EvField>;
  /** ช่องวันที่สำหรับ "เกินกำหนด" */
  dueCols: string[];
  /** สถานะที่ถือว่าจบแล้ว (ไม่นับเกินกำหนด) */
  closed: string[];
  creatorCol?: string; ownerCol?: string;
  /** ผู้รับผิดชอบหลายคน / คนตรวจ (ตารางคู่ id → user_id) — ผู้รับแจ้งเตือน "ผู้รับผิดชอบ" / "คนตรวจ" รวมคนในตารางนี้ด้วย */
  ownerTable?: { table: string; idCol: string }; reviewerCol?: string; reviewerTable?: { table: string; idCol: string };
  /** ยกเลิกแบบปิดใบ (is_active=false / deleted_at) — trigger นับเป็น "ลบ/ยกเลิก" */
  soft?: "is_active" | "deleted_at";
  attach?: boolean; comment?: boolean;
  /** ชื่อสถานะเฉพาะเอกสารนี้ (คีย์ซ้ำกับเอกสารอื่นแต่ความหมายต่าง เช่น ready ของโพสต์ = พร้อมโพสต์) — ไม่ตั้ง = ใช้ EV_STATUS กลาง */
  statusNames?: Record<string, { th: string; en: string }>;
  /** หน้าพิมพ์/PDF ของใบ ("{id}" = id ของใบ) — ปุ่ม "PDF / พิมพ์" ในการ์ด Discord */
  print?: string;
  /** รูปของใบ: r2 = ช่องเก็บ R2 key · sku = ช่องรหัส SKU (รูปปก SKU → รุ่น) · parent = ช่องรหัสรุ่น */
  img?: { r2?: string; sku?: string; parent?: string };
};

/**
 * ของกลาง — ลิงก์ "ดูเอกสาร" ของใบ 1 ใบ (เปิดป๊อปรายละเอียดของใบนั้น ไม่ใช่แค่หน้ารายการ)
 * ใช้กับทุกแจ้งเตือน (Discord · LINE · อีเมล · กระดิ่ง) · ไม่มีป๊อป/ไม่มีค่าในแถว = คืนหน้ารายการ (href)
 * คืน path แบบ relative — ฝั่ง server ต่อโดเมนด้วย absoluteUrl (lib/app-url)
 */
export function docOpenPath(doc: EvDoc, row?: Record<string, unknown> | null): string {
  const d = EV_DOCS[doc];
  if (!d?.open || !row) return d?.href ?? "/";
  let ok = true;
  const path = d.open.replace(/\{(\w+)\}/g, (_, k: string) => {
    const v = row[k];
    if (v == null || v === "") { ok = false; return ""; }
    return encodeURIComponent(String(v));
  });
  return ok ? path : d.href;
}

const MONEY = (th = "ยอดรวม", en = "Total") => F(th, en, "money");
export const EV_DOCS: Record<EvDoc, EvDocDef> = {
  ds: { print: "/print/design-sheet/{id}", img: { parent: "parent_sku_code" }, dept: "design", th: "ใบงานออกแบบ", en: "Design sheet", table: "design_sheets", noCol: "code", titleCol: "name", href: "/master/design-sheets", open: "/master/design-sheets?open={id}",
    statuses: ["design", "quoted", "sent_customer", "revising", "approved", "sku_created", "cancelled"],
    fields: { name: F("ชื่องาน", "Name"), status: F("สถานะ", "Status", "status"), deadline: F("กำหนดส่ง", "Deadline", "date"), appointment_date: F("วันนัด", "Appointment", "date"), waiting_for: F("รออะไร", "Waiting for"), note: F("โน้ต", "Note") },
    dueCols: ["deadline", "appointment_date"], closed: ["sku_created", "cancelled", "approved"], creatorCol: "created_by", soft: "is_active", attach: true, comment: true },
  task: { img: { r2: "cover_image_r2_key" }, dept: "design", th: "งาน (Task)", en: "Task", table: "erp_creative_tasks", noCol: "task_no", titleCol: "title", href: "/tasks", open: "/tasks?task={id}",
    statuses: ["backlog", "ready", "in_progress", "details_done", "listing_done", "need_review", "revision", "approved", "done", "cancelled"],
    fields: { title: F("ชื่องาน", "Title"),
      // รหัสใช้ในเงื่อนไข (lib/automation-chain PRODUCT_TASK_TYPES) · ในข้อความ = {ประเภทงาน} ชื่อจาก erp_task_types
      task_type: F("ประเภทงาน (รหัส)", "Task type (key)", "text", { msg: { th: "ประเภทงาน", en: "Task type" }, ref: { table: "erp_task_types", key: "code", th: "name_th", en: "name_en" } }),
      status: F("สถานะ", "Status", "status"), priority: F("ความด่วน", "Priority", "text", { labels: PRIORITY_LABELS }),
      assignee_id: F("ผู้รับผิดชอบ", "Assignee", "user"), reviewer_id: F("ผู้ตรวจ", "Reviewer", "user"), assigned_by_id: F("ผู้สั่งงาน", "Assigned by", "user"), created_by: F("คนสร้าง", "Created by", "user"),
      start_date: F("วันเริ่ม", "Start date", "date"), due_date: F("กำหนดเสร็จ", "Due date", "date"),
      brand_id: F("แบรนด์ (รหัส)", "Brand (id)", "text", { msg: { th: "แบรนด์", en: "Brand" }, ref: { table: "brands", key: "id", th: "name", en: "name_en" } }),
      product_name: F("สินค้า", "Product"), platforms: F("ช่องทาง", "Platforms"),
      progress_percent: F("ความคืบหน้า %", "Progress %", "num"), blocker_reason: F("ติดอะไร", "Blocker"),
      published_url: F("ลิงก์ที่โพสต์", "Published link"), final_asset_url: F("ลิงก์ไฟล์งาน", "Final file link") },
    dueCols: ["due_date"], closed: ["done", "approved", "cancelled"], creatorCol: "created_by", ownerCol: "assignee_id", soft: "is_active", attach: true, comment: true,
    ownerTable: { table: "erp_creative_task_assignees", idCol: "task_id" }, reviewerCol: "reviewer_id", reviewerTable: { table: "erp_creative_task_reviewers", idCol: "task_id" } },
  pt: { img: { sku: "sku_code" }, dept: "design", th: "ตั๋วงานช่าง Pattern", en: "Pattern ticket", table: "pattern_tickets", noCol: "ticket_no", titleCol: "title", href: "/design/pattern-tickets", open: "/design/pattern-tickets?id={id}",
    statuses: ["new", "doing", "review", "fix", "done", "cancelled"],   // ตรงกับ lib/pattern-tickets PATTERN_STATUSES (เดิมสะกด in_progress ไม่ตรงของจริง → ตั้งแจ้งเตือน กำลังทำ/ส่งกลับแก้ ไม่ได้)
    statusNames: { new: { th: "รอรับงาน", en: "New" }, doing: { th: "กำลังทำ", en: "In progress" }, review: { th: "รออนุมัติ", en: "Waiting approval" }, fix: { th: "ส่งกลับแก้", en: "Sent back" }, done: { th: "เสร็จแล้ว", en: "Done" } },
    fields: { title: F("หัวข้อ", "Title"), status: F("สถานะ", "Status", "status"), priority: F("ความด่วน", "Priority"), assignee_id: F("ผู้รับผิดชอบ", "Assignee", "user"), due_date: F("กำหนดเสร็จ", "Due date", "date"), requester_name: F("คนขอ", "Requester") },
    dueCols: ["due_date"], closed: ["done", "cancelled"], creatorCol: "requester_id", ownerCol: "assignee_id", comment: true },
  post: { dept: "design", th: "โพสต์คอนเทนต์", en: "Content post", table: "erp_creative_content", noCol: "content_no", titleCol: "title", href: "/tasks/content-calendar", open: "/tasks/content-calendar?content={id}",
    statuses: ["draft", "ready", "scheduled", "published", "cancelled"],   // = lib/creative-tasks CONTENT_STATUS_META
    statusNames: { draft: { th: "ร่าง", en: "Draft" }, ready: { th: "พร้อมโพสต์", en: "Ready" }, scheduled: { th: "ตั้งเวลาแล้ว", en: "Scheduled" }, published: { th: "โพสต์แล้ว", en: "Published" } },
    fields: { title: F("หัวข้อ", "Title"), status: F("สถานะ", "Status", "status"), assignee_id: F("ผู้รับผิดชอบ", "Assignee", "user"), scheduled_at: F("วันที่จะลง", "Scheduled", "date"), note: F("โน้ต", "Note") },
    dueCols: ["scheduled_at"], closed: ["published", "cancelled"], creatorCol: "created_by", ownerCol: "assignee_id", soft: "is_active" },
  qt: { print: "/print/quotation/{id}", dept: "sales", th: "ใบเสนอราคา", en: "Quotation", table: "erp_playground_quotations", noCol: "quote_number", titleCol: "customer_name", href: "/quotations", open: "/quotations?open={id}",
    statuses: ["draft", "sent", "accepted", "converted", "rejected", "expired", "cancelled"],
    fields: { customer_name: F("ลูกค้า", "Customer"), status: F("สถานะ", "Status", "status"), grand_total: MONEY(), sale_person_name: F("พนักงานขาย", "Sales person"), valid_until: F("ยืนราคาถึง", "Valid until", "date"), note: F("โน้ต", "Note") },
    dueCols: ["valid_until"], closed: ["converted", "rejected", "expired", "cancelled"] },
  so: { print: "/print/so-order/{id}", dept: "sales", th: "ใบสั่งขาย", en: "Sales order", table: "so_orders", noCol: "order_no", titleCol: "customer_name", href: "/sales/orders", open: "/sales/orders?open={id}",
    statuses: ["confirmed", "shipped", "cancelled"],
    fields: { customer_name: F("ลูกค้า", "Customer"), status: F("สถานะ", "Status", "status"), grand_total: MONEY(), sale_person_name: F("พนักงานขาย", "Sales person"), due_date: F("กำหนดส่ง", "Due date", "date"), payment_status: F("สถานะจ่ายเงิน", "Payment status"), customer_po_no: F("เลข PO ลูกค้า", "Customer PO"), note: F("โน้ต", "Note") },
    dueCols: ["due_date"], closed: ["shipped", "cancelled"], creatorCol: "created_by" },
  iv: { print: "/print/sales-order/{id}", dept: "sales", th: "ใบขาย", en: "Sales invoice", table: "erp_playground_sales_orders", noCol: "so_number", titleCol: "customer_name", href: "/sales-orders", open: "/sales-orders?open={id}",
    statuses: ["draft", "confirmed", "in_production", "ready", "shipped", "completed", "cancelled"],
    fields: { customer_name: F("ลูกค้า", "Customer"), status: F("สถานะ", "Status", "status"), grand_total: MONEY(), amount_due: MONEY("ยอดค้าง", "Amount due"), expected_ship_date: F("วันส่งที่คาด", "Expected ship", "date"), expected_payment_date: F("วันรับเงินที่คาด", "Expected payment", "date"), tax_invoice_no: F("เลขใบกำกับ", "Tax invoice no.") },
    dueCols: ["expected_ship_date", "expected_payment_date"], closed: ["shipped", "completed", "cancelled"] },
  dn: { print: "/print/delivery-note/{id}", dept: "sales", th: "ใบส่งของ", en: "Delivery note", table: "erp_playground_delivery_notes", noCol: "dn_number", titleCol: "customer_name", href: "/delivery-notes", open: "/delivery-notes?id={id}",
    statuses: ["draft", "delivered", "cancelled"],
    fields: { customer_name: F("ลูกค้า", "Customer"), status: F("สถานะ", "Status", "status"), delivery_date: F("วันส่ง", "Delivery date", "date"), total_qty: F("จำนวนรวม", "Total qty", "num"), note: F("โน้ต", "Note") },
    dueCols: ["delivery_date"], closed: ["delivered", "cancelled"] },
  as: { img: { sku: "sku" }, dept: "sales", th: "เคสหลังการขาย", en: "After-sales case", table: "after_sales_cases", noCol: "case_no", titleCol: "customer_name", href: "/order-ops/after-sales", open: "/order-ops/after-sales?kind={kind}&open={id}",
    statuses: ["waiting_customer", "received", "checked", "repairing", "shipped_back", "closed"],
    fields: { customer_name: F("ลูกค้า", "Customer"), status: F("สถานะ", "Status", "status"), kind: F("ประเภท", "Kind"), topic: F("เรื่อง", "Topic"), sku: F("SKU", "SKU"), refund_amount: MONEY("ยอดคืนเงิน", "Refund"), platform: F("ช่องทาง", "Platform"), return_date: F("วันนัดส่งคืน", "Return date", "date") },
    dueCols: ["return_date"], closed: ["closed"], creatorCol: "created_by", soft: "deleted_at" },
  mo: { img: { sku: "product_sku" }, dept: "production", th: "ใบสั่งผลิต", en: "Production order", table: "manufacturing_orders", noCol: "mo_no", titleCol: "product_name", href: "/master/mo-backlog", open: "/master/work-board?mo={id}",
    statuses: ["draft", "confirmed", "in_production", "ready", "done"],
    fields: { product_name: F("สินค้า", "Product"), status: F("สถานะ", "Status", "status"), qty: F("จำนวน", "Qty", "num"), due_date: F("กำหนดส่ง", "Due date", "date"), internal_due_date: F("กำหนดภายใน", "Internal due", "date"), priority: F("ลำดับด่วน", "Priority", "num"), so_order_no: F("ใบสั่งขาย", "Sales order"), note: F("โน้ต", "Note") },
    dueCols: ["due_date", "internal_due_date"], closed: ["done"], soft: "is_active" },
  wo: { print: "/print/work-order/{id}", img: { sku: "product_sku" }, dept: "production", th: "ใบจ่ายงาน", en: "Work order", table: "mo_work_orders", noCol: "wo_no", titleCol: "product_name", href: "/master/manufacturing-orders", open: "/master/work-board?mo={mo_no}",
    statuses: ["dispatched", "partial_return", "done", "cancelled"],
    fields: { product_name: F("สินค้า", "Product"), status: F("สถานะ", "Status", "status"), stage: F("ขั้นตอน", "Stage"), assignee_name: F("ช่าง", "Worker"), qty: F("จำนวน", "Qty", "num"), received_qty: F("รับคืนแล้ว", "Received", "num"), due_date: F("กำหนดส่ง", "Due date", "date"), department_name: F("แผนก", "Department") },
    dueCols: ["due_date"], closed: ["done", "cancelled"], creatorCol: "created_by", ownerCol: "assignee_id", soft: "is_active" },
  pr: { print: "/print/purchase-request/{id}", img: { r2: "image_key" }, dept: "purchasing", th: "ใบขอซื้อ", en: "Purchase request", table: "purchase_requests_v2", noCol: "pr_no", titleCol: "item_name", href: "/purchasing",
    statuses: ["waiting", "approved", "rejected", "rfq_created"],
    fields: { item_name: F("ของ", "Item"), status: F("สถานะ", "Status", "status"), qty: F("จำนวน", "Qty", "num"), price_est: MONEY("ราคาประมาณ", "Est. price"), seller_name: F("ร้าน", "Supplier"), requester: F("คนขอ", "Requester"), needed_date: F("ต้องการวันที่", "Needed by", "date"), is_urgent: F("ด่วน", "Urgent", "bool") },
    dueCols: ["needed_date"], closed: ["rejected", "rfq_created"], soft: "is_active" },
  po: { print: "/print/purchase-order/{id}", dept: "purchasing", th: "ใบสั่งซื้อ", en: "Purchase order", table: "purchase_orders_v2", noCol: "po_no", titleCol: "seller_name", href: "/purchasing/po-list", open: "/purchasing/po-list?open={id}",
    statuses: ["draft", "purchase", "confirmed", "partial", "received", "cancelled"],
    fields: { seller_name: F("ร้าน", "Supplier"), status: F("สถานะ", "Status", "status"), grand_total: MONEY(), payment_status: F("สถานะจ่ายเงิน", "Payment status"), expected_date: F("วันของถึงที่คาด", "Expected date", "date"), payment_due_date: F("ครบกำหนดจ่าย", "Payment due", "date"), requester: F("คนขอ", "Requester") },
    dueCols: ["expected_date", "payment_due_date"], closed: ["received", "cancelled"], soft: "is_active" },
  gr: { print: "/print/goods-receipt/{id}", dept: "warehouse", th: "ใบรับของ", en: "Goods receipt", table: "goods_receipts_v2", noCol: "gr_no", titleCol: "seller_name", href: "/purchasing/receive", open: "/purchasing/receive?open={id}",
    statuses: ["done"],
    fields: { seller_name: F("ร้าน", "Supplier"), status: F("สถานะ", "Status", "status"), po_no: F("ใบสั่งซื้อ", "PO no."), receiver: F("คนรับ", "Receiver"), receive_date: F("วันรับ", "Receive date", "date") },
    dueCols: [], closed: ["done"], soft: "is_active" },
  qc: { img: { sku: "sku" }, dept: "qc", th: "ของบนชั้น QC", en: "QC shelf item", table: "qc_warehouse_items", noCol: "mo_no", titleCol: "sku_name", href: "/master/qc-warehouse",
    statuses: ["good", "defect", "repairing"],
    fields: { sku_name: F("สินค้า", "Product"), status: F("ผล QC", "QC result", "status"), qty: F("จำนวน", "Qty", "num"), worker: F("ช่าง", "Worker"), reason: F("สาเหตุ", "Reason"), repair_by: F("คนซ่อม", "Repaired by") },
    dueCols: [], closed: ["good"] },
  bn: { print: "/print/billing-note/{id}", dept: "accounting", th: "ใบวางบิล", en: "Billing note", table: "erp_playground_billing_notes", noCol: "bill_number", titleCol: "customer_name", href: "/billing-notes", open: "/billing-notes?open={id}",
    statuses: ["draft", "issued", "paid", "cancelled"],
    fields: { customer_name: F("ลูกค้า", "Customer"), status: F("สถานะ", "Status", "status"), grand_total: MONEY(), amount_due: MONEY("ยอดค้าง", "Amount due"), due_date: F("ครบกำหนด", "Due date", "date") },
    dueCols: ["due_date"], closed: ["paid", "cancelled"] },
  cb: { img: { r2: "bill_image" }, dept: "accounting", th: "บิลโอนจีน", en: "China transfer bill", table: "china_bills", noCol: null, titleCol: "note", href: "/app/china-pay", open: "/app/china-pay?bill={id}",
    statuses: ["รอโอน", "โอนแล้ว", "ยกเลิก"],
    fields: { status: F("สถานะ", "Status", "status"), amount_rmb: MONEY("ยอดหยวน", "Amount (RMB)"), amount_thb: MONEY("ยอดบาท", "Amount (THB)"), transfer_date: F("วันโอน", "Transfer date", "date"), note: F("โน้ต", "Note") },
    dueCols: ["transfer_date"], closed: ["โอนแล้ว", "ยกเลิก"], soft: "is_active" },
  lv: { dept: "hr", th: "รายการลา", en: "Leave entry", table: "leave_entries", noCol: null, titleCol: "leave_type", href: "/payroll/manual-input",
    statuses: ["pending", "approved", "rejected"],
    fields: { leave_type: F("ประเภทลา", "Leave type"), status: F("สถานะ", "Status", "status"), leave_date: F("วันที่ลา", "Leave date", "date"), days: F("จำนวนวัน", "Days", "num"), note: F("โน้ต", "Note") },
    dueCols: [], closed: ["approved", "rejected"] },
};
export const EV_DOC_KEYS = Object.keys(EV_DOCS) as EvDoc[];
export const isEvDoc = (k: unknown): k is EvDoc => typeof k === "string" && k in EV_DOCS;
export const docsOfDept = (d: EvDept): EvDoc[] => EV_DOC_KEYS.filter((k) => EV_DOCS[k].dept === d);

export type EvKind = "create" | "update" | "status" | "delete" | "overdue" | "attach" | "comment";
export const EV_KINDS: Record<EvKind, { th: string; en: string; icon: string }> = {
  create: { th: "สร้างใหม่", en: "Created", icon: "i:plus" },
  update: { th: "มีการแก้ไข", en: "Edited", icon: "i:pencil" },
  status: { th: "เปลี่ยนสถานะ", en: "Status changed", icon: "i:arrows-exchange" },
  delete: { th: "ลบ / ยกเลิก", en: "Deleted / cancelled", icon: "i:trash" },
  overdue: { th: "เกินกำหนด", en: "Overdue", icon: "i:clock" },
  attach: { th: "แนบไฟล์", en: "File attached", icon: "i:paperclip" },
  comment: { th: "มีความเห็น", en: "New comment", icon: "i:message-circle" },
};
export const kindsOf = (doc: EvDoc): EvKind[] => (Object.keys(EV_KINDS) as EvKind[]).filter((k) =>
  k === "attach" ? !!EV_DOCS[doc].attach : k === "comment" ? !!EV_DOCS[doc].comment : k === "overdue" ? EV_DOCS[doc].dueCols.length > 0 : true);

/** เหตุการณ์ที่กฎฟัง — fields ว่าง = ช่องไหนก็ได้ · from/to ว่าง = สถานะไหนก็ได้ */
export type EvSpec = { doc: EvDoc; kind: EvKind; fields?: string[]; from?: string; to?: string; days?: number; date_col?: string };

// ── เงื่อนไข (ข้อ 5) ──
export type EvOp = "eq" | "neq" | "gt" | "lt" | "contains" | "not_contains" | "empty" | "not_empty" | "is_true" | "is_false" | "before_days" | "within_days";
export const EV_OPS: Record<EvOp, { th: string; en: string; types: EvFieldType[]; noValue?: boolean }> = {
  eq: { th: "เท่ากับ", en: "equals", types: ["text", "num", "money", "status", "user", "date"] },
  neq: { th: "ไม่เท่ากับ", en: "not equal", types: ["text", "num", "money", "status", "user"] },
  gt: { th: "มากกว่า", en: "greater than", types: ["num", "money"] },
  lt: { th: "น้อยกว่า", en: "less than", types: ["num", "money"] },
  contains: { th: "มีคำว่า", en: "contains", types: ["text"] },
  not_contains: { th: "ไม่มีคำว่า", en: "doesn't contain", types: ["text"] },
  empty: { th: "ว่าง", en: "is empty", types: ["text", "num", "money", "date", "user", "status"], noValue: true },
  not_empty: { th: "ไม่ว่าง", en: "is not empty", types: ["text", "num", "money", "date", "user", "status"], noValue: true },
  is_true: { th: "ใช่", en: "is yes", types: ["bool"], noValue: true },
  is_false: { th: "ไม่ใช่", en: "is no", types: ["bool"], noValue: true },
  before_days: { th: "เลยมาแล้วเกิน (วัน)", en: "passed more than (days)", types: ["date"] },
  within_days: { th: "ภายใน (วัน) ข้างหน้า", en: "within next (days)", types: ["date"] },
};
export const opsFor = (type: EvFieldType): EvOp[] => (Object.keys(EV_OPS) as EvOp[]).filter((o) => EV_OPS[o].types.includes(type));
export type EvCond = { col: string; op: EvOp; value?: string };

const toNum = (v: unknown) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) ? n : NaN; };
const dayMs = 86400_000;
/** วันนี้ (เวลาไทย) เป็นเลขวัน */
const bkkDay = (now: number) => Math.floor((now + 7 * 3600_000) / dayMs);
const dateDay = (v: unknown) => { const t = Date.parse(String(v ?? "").slice(0, 10)); return Number.isNaN(t) ? null : Math.floor(t / dayMs); };

export function evCondPass(c: EvCond, row: Record<string, unknown>, now = Date.now()): boolean {
  const v = row[c.col];
  const s = v == null ? "" : String(v);
  switch (c.op) {
    case "empty": return s.trim() === "";
    case "not_empty": return s.trim() !== "";
    case "is_true": return v === true || s === "true";
    case "is_false": return !(v === true || s === "true");
    case "eq": return toNum(v) === toNum(c.value) && !Number.isNaN(toNum(c.value)) ? true : s.trim().toLowerCase() === String(c.value ?? "").trim().toLowerCase();
    case "neq": return !evCondPass({ ...c, op: "eq" }, row, now);
    case "gt": return toNum(v) > toNum(c.value);
    case "lt": return toNum(v) < toNum(c.value);
    case "contains": return s.toLowerCase().includes(String(c.value ?? "").toLowerCase());
    case "not_contains": return !s.toLowerCase().includes(String(c.value ?? "").toLowerCase());
    case "before_days": { const d = dateDay(v); return d != null && bkkDay(now) - d > toNum(c.value); }
    case "within_days": { const d = dateDay(v); return d != null && d - bkkDay(now) >= 0 && d - bkkDay(now) <= toNum(c.value); }
  }
}
/** ไม่มีเงื่อนไข = ทุกใบผ่าน */
export const evCondsPass = (conds: EvCond[] | undefined, join: "and" | "or" | undefined, row: Record<string, unknown>, now = Date.now()): boolean =>
  !conds?.length ? true : join === "or" ? conds.some((c) => evCondPass(c, row, now)) : conds.every((c) => evCondPass(c, row, now));

// ── ส่งถึงใคร (ข้อ 6) ──
export type EvRel = "creator" | "owner" | "head" | "reviewer";
export const EV_RELS: Record<EvRel, { th: string; en: string }> = {
  creator: { th: "คนสร้างใบ", en: "Document creator" },
  owner: { th: "ผู้รับผิดชอบ", en: "Assignee" },
  head: { th: "หัวหน้าแผนกของคนสร้างใบ", en: "Creator's department head" },
  reviewer: { th: "คนตรวจ", en: "Reviewer" },
};
export const relsOf = (doc: EvDoc): EvRel[] => {
  const d = EV_DOCS[doc];
  return [...(d.creatorCol ? ["creator", "head"] as EvRel[] : []), ...(d.ownerCol ? ["owner"] as EvRel[] : []), ...(d.reviewerCol || d.reviewerTable ? ["reviewer"] as EvRel[] : [])];
};
export type EvWho = { rels?: EvRel[]; roles?: string[]; depts?: string[] };

// ── ทีวี (ข้อ 3) ──
export type EvTone = "info" | "ok" | "warn" | "bad";
export const EV_TONES: Record<EvTone, { th: string; en: string; color: string }> = {
  info: { th: "ฟ้า (ข่าว)", en: "Blue (info)", color: "#0284c7" },
  ok: { th: "เขียว (ดี)", en: "Green (good)", color: "#059669" },
  warn: { th: "ส้ม (ระวัง)", en: "Orange (warning)", color: "#d97706" },
  bad: { th: "แดง (ด่วน)", en: "Red (urgent)", color: "#dc2626" },
};
/** devices ว่าง = ทุกจอ */
export type EvTvSpec = { devices?: string[]; secs: number; tone: EvTone; icon?: string; sound: boolean };
export const defaultTv = (): EvTvSpec => ({ secs: 10, tone: "info", sound: true });

// ── ข้อความ (ข้อ 4) ──
export type EvChannel = "app" | "line" | "email" | "discord" | "tv";
/** color = สีประจำช่องทาง (การ์ดเปิด/ปิดในป๊อปตั้งค่าแจ้งเตือน · เจ้าของเลือก 2026-12-13) */
export const EV_CHANNELS: Record<EvChannel, { th: string; en: string; act: string; icon: string; color: string }> = {
  app: { th: "ในระบบ", en: "In-app", act: "notify_app", icon: "i:bell", color: "#f59e0b" },
  line: { th: "LINE", en: "LINE", act: "notify_line", icon: "i:brand-line", color: "#06c755" },
  email: { th: "อีเมล", en: "Email", act: "send_email", icon: "i:mail", color: "#2563eb" },
  discord: { th: "Discord", en: "Discord", act: "notify_discord", icon: "i:messages", color: "#5865f2" },
  tv: { th: "ทีวี", en: "TV", act: "notify_tv", icon: "i:device-tv", color: "#334155" },
};
export const channelOfAct = (act: string): EvChannel | null => (Object.keys(EV_CHANNELS) as EvChannel[]).find((c) => EV_CHANNELS[c].act === act) ?? null;
/** font = ฟอนต์ทั้งข้อความ (lib/msg-format · ว่าง = ฟอนต์ของระบบ) */
export type EvMsg = Partial<Record<EvChannel, string>> & { title?: string; font?: string };

/** ตัวแปรพิเศษ (ทุกชนิดเอกสาร) — ตัวแปรช่องข้อมูล = {ชื่อช่อง} ตาม fields ของเอกสาร */
export const EV_SPECIAL_VARS: { key: string; th: string; en: string }[] = [
  { key: "เลขที่", th: "เลขที่เอกสาร", en: "Document no." },
  { key: "เอกสาร", th: "ชนิดเอกสาร", en: "Document type" },
  { key: "เหตุการณ์", th: "เกิดอะไรขึ้น", en: "What happened" },
  { key: "สถานะเดิม", th: "สถานะเดิม", en: "Old status" },
  { key: "สถานะใหม่", th: "สถานะใหม่", en: "New status" },
  { key: "ช่องที่แก้", th: "ช่องที่แก้", en: "Edited fields" },
  { key: "คนทำ", th: "คนสร้าง/ผู้รับผิดชอบ", en: "Creator / assignee" },
  { key: "เกินกี่วัน", th: "เกินกำหนดกี่วัน", en: "Days overdue" },
  { key: "ลิงก์", th: "ลิงก์เปิดเอกสาร", en: "Link" },
  { key: "กฎ", th: "ชื่อกฎ", en: "Rule name" },
  // รอบ 2 (2026-12-14): Discord แท็กคนจริง (ผูกบัญชีแล้ว) · เวลานับเอง — ช่องทางอื่น = @ชื่อ / "อีก 2 วัน"
  { key: "@คนทำ", th: "แท็ก คนสร้าง/ผู้รับผิดชอบ", en: "Tag creator / assignee" },
  { key: "เวลาเกิดเหตุ (นับเวลา)", th: "เวลาเกิดเหตุ (นับเวลา)", en: "Event time (live)" },
];
const COUNT = " (นับเวลา)";
export const varsOf = (doc: EvDoc): { key: string; th: string; en: string }[] =>
  [...EV_SPECIAL_VARS, ...Object.entries(EV_DOCS[doc].fields).filter(([c]) => c !== "status").flatMap(([, f]) => [
    { key: evVarName(f).th, th: evVarName(f).th, en: evVarName(f).en },
    ...(f.type === "date" ? [{ key: f.th + COUNT, th: f.th + COUNT, en: `${f.en} (live countdown)` }] : []),
    ...(f.type === "user" ? [{ key: `@${f.th}`, th: `แท็ก ${f.th}`, en: `Tag ${f.en}` }] : []),
  ])];

export type EvCtx = Record<string, string>;
/** แทนค่า {ตัวแปร} — ไม่รู้จัก = คงไว้ (เห็นว่าพิมพ์ผิด) */
export const fillTemplate = (tpl: string, ctx: EvCtx): string => tpl.replace(/\{([^{}]{1,40})\}/g, (m, k: string) => (k in ctx ? ctx[k] : m));

const fmtVal = (f: EvField | undefined, v: unknown): string => {
  if (v == null || v === "") return "—";
  if (f?.type === "money" || f?.type === "num") { const n = toNum(v); return Number.isFinite(n) ? n.toLocaleString("th-TH", { maximumFractionDigits: 2 }) : String(v); }
  if (f?.type === "status") return evStatusLabel(String(v));
  if (f?.type === "bool") return v === true || v === "true" ? "ใช่" : "ไม่ใช่";
  if (f?.type === "date") return String(v).slice(0, 10);
  if (Array.isArray(v)) return v.map(String).join(", ") || "—";
  if (f?.labels?.[String(v)]) return f.labels[String(v)].th;
  return String(v);
};
export const docNo = (doc: EvDoc, row: Record<string, unknown>): string => {
  const d = EV_DOCS[doc];
  const no = d.noCol ? row[d.noCol] : null;
  return no ? String(no) : `#${String(row.id ?? "").slice(0, 6)}`;
};
export type EvEventInfo = { kind: EvKind; old_status?: string | null; new_status?: string | null; changed?: string[] | null; days_over?: number | null };
/** extra.users = ชื่อคนของช่องชนิด "user" (id → ชื่อ) · personId = คนทำ (ใช้แท็ก) */
/** extra.refs = ชื่อของช่องที่มี ref (ช่อง → ชื่อ · ตัวส่งอ่านจากตาราง ref) */
export function evContext(doc: EvDoc, row: Record<string, unknown>, ev: EvEventInfo, extra: { link: string; rule: string; person?: string | null; personId?: string | null; users?: Record<string, string>; refs?: Record<string, string> }): EvCtx {
  const d = EV_DOCS[doc];
  const ctx: EvCtx = {
    "เลขที่": docNo(doc, row), "เอกสาร": d.th, "เหตุการณ์": EV_KINDS[ev.kind].th,
    "สถานะเดิม": evStatusLabel(ev.old_status, undefined, doc), "สถานะใหม่": evStatusLabel(ev.new_status ?? (row.status as string | null), undefined, doc),
    "ช่องที่แก้": (ev.changed ?? []).map((c) => (d.fields[c] ? evVarName(d.fields[c]).th : c)).join(", ") || "—",
    "คนทำ": extra.person || "—", "เกินกี่วัน": ev.days_over != null ? String(ev.days_over) : "—", "ลิงก์": extra.link, "กฎ": extra.rule,
  };
  ctx["@คนทำ"] = extra.personId && extra.person ? mentionToken(extra.personId, extra.person) : extra.person ? `@${extra.person}` : "—";
  ctx["เวลาเกิดเหตุ" + COUNT] = timeToken(new Date()) ?? "—";
  for (const [c, f] of Object.entries(d.fields)) {
    const v = row[c];
    if (f.type === "user") {
      const id = typeof v === "string" ? v : "";
      const name = extra.users?.[id];
      ctx[f.th] = name ?? fmtVal(f, v);
      ctx[`@${f.th}`] = name ? mentionToken(id, name) : v ? `@${ctx[f.th]}` : "—";
      continue;
    }
    ctx[f.th] = fmtVal(f, v);
    if (f.msg) ctx[f.msg.th] = extra.refs?.[c] || ctx[f.th];
    if (f.type === "date") ctx[f.th + COUNT] = (v ? timeToken(String(v)) : null) ?? "—";
  }
  return ctx;
}

/** หัวเรื่องเริ่มต้น */
export function defaultTitle(spec: EvSpec): string {
  const d = EV_DOCS[spec.doc];
  if (spec.kind === "status") return `${d.th} {เลขที่} → {สถานะใหม่}`;
  if (spec.kind === "overdue") return `${d.th} {เลขที่} เกินกำหนด {เกินกี่วัน} วัน`;
  return `${d.th} {เลขที่} · ${EV_KINDS[spec.kind].th}`;
}
/** ไอคอนหัวบรรทัดของช่องข้อมูล (ข้อ C · โทเคน {i:key} ของ lib/msg-icons) */
export function fieldIcon(col: string, f: EvField | undefined): string {
  if (/customer/.test(col)) return "user-star";
  if (/_url$/.test(col)) return "link";
  if (/task_type|brand|platform/.test(col)) return "tag";
  if (/seller|supplier/.test(col)) return "building";
  if (/product|sku|item/.test(col)) return "package";
  if (/requester|assignee|worker|receiver|sale_person|repair_by/.test(col) || f?.type === "user") return "user";
  switch (f?.type) {
    case "money": return "coin";
    case "date": return "clock";
    case "num": return "box";
    case "status": return "arrows-exchange";
    case "bool": return "flag";
  }
  if (/note|reason|topic|blocker/.test(col)) return "notes";
  return "chevron-right";
}
/** ข้อความเริ่มต้นต่อช่องทาง — ไอคอนนำหน้าทุกบรรทัด (ลูกค้า · ยอด · กำหนด · เกิดอะไร) · Discord ไม่ใส่ลิงก์ (มีปุ่มเปิดเอกสารในการ์ด) */
export function defaultBody(spec: EvSpec, ch: EvChannel): string {
  const d = EV_DOCS[spec.doc];
  const tok = (col: string) => `{i:${fieldIcon(col, d.fields[col])}} {${evVarName(d.fields[col]).th}}`;
  const lines: string[] = [];
  if (d.titleCol && d.fields[d.titleCol]) lines.push(tok(d.titleCol));
  const money = Object.entries(d.fields).find(([, f]) => f.type === "money");
  if (money) lines.push(`${tok(money[0])} บาท`);
  const due = spec.kind === "overdue" ? null : d.dueCols.find((c) => d.fields[c]);
  if (due && ch !== "tv") lines.push(`{i:clock} ${d.fields[due].th} {${d.fields[due].th}}`);
  lines.push(spec.kind === "status" ? "{i:arrows-exchange} {สถานะเดิม} → {สถานะใหม่}" : spec.kind === "update" ? "{i:pencil} แก้: {ช่องที่แก้}" : spec.kind === "overdue" ? "{i:alarm} เกินกำหนด {เกินกี่วัน} วัน" : "{i:bell} {เหตุการณ์}");
  if (ch === "tv") return lines.join(" · ");
  if (ch === "email" || ch === "line") lines.push("{i:link} {ลิงก์}");
  return lines.join("\n");
}

/** แม่แบบข้อความสำเร็จรูป (ข้อ 13 · 2026-12-14) — กดทีเดียวได้หัวข้อ + ข้อความทุกช่องทาง (แก้ต่อได้ · ย้อนได้) */
export type EvMsgTemplate = "urgent" | "done" | "short";
export const EV_MSG_TEMPLATES: { key: EvMsgTemplate; th: string; en: string; icon: string }[] = [
  { key: "urgent", th: "ด่วน", en: "Urgent", icon: "i:alert-triangle" },
  { key: "done", th: "อนุมัติแล้ว / เสร็จ", en: "Approved / done", icon: "i:circle-check" },
  { key: "short", th: "สรุปสั้น", en: "Short summary", icon: "i:minus" },
];
export function templateMsg(key: EvMsgTemplate, spec: EvSpec, chs: EvChannel[]): EvMsg {
  const d = EV_DOCS[spec.doc];
  const out: EvMsg = {};
  if (key === "urgent") out.title = `{i:alert-triangle} ด่วน · ${d.th} {เลขที่}`;
  else if (key === "done") out.title = `{i:circle-check} ${d.th} {เลขที่} · {สถานะใหม่}`;
  else out.title = `${d.th} {เลขที่}`;
  for (const c of chs) {
    if (key === "short") { out[c] = c === "tv" ? "{เหตุการณ์}" : "{เหตุการณ์} · {คนทำ}"; continue; }
    const head = key === "urgent" ? "{c:#dc2626}**{เหตุการณ์}**{/c}" : "{c:#16a34a}**{สถานะใหม่}**{/c} {l}โดย {คนทำ}{/l}";
    out[c] = c === "tv" ? head : `{z:16}${head}{/z}
${defaultBody(spec, c)}`;
  }
  return out;
}

/** ภาษาคน: "เมื่อ ใบเสนอราคา เปลี่ยนสถานะ ส่งแล้ว → ตอบรับแล้ว" */
export function evSummary(spec: EvSpec | undefined, t: (th: string, en: string) => string = (th) => th): string {
  if (!spec) return "—";
  const d = EV_DOCS[spec.doc], k = EV_KINDS[spec.kind];
  let tail = "";
  if (spec.kind === "status") tail = ` ${spec.from ? evStatusLabel(spec.from, t, spec.doc) : t("ใดก็ได้", "any")} → ${spec.to ? evStatusLabel(spec.to, t, spec.doc) : t("ใดก็ได้", "any")}`;
  else if (spec.kind === "update" && spec.fields?.length) tail = ` (${spec.fields.map((c) => (d.fields[c] ? t(d.fields[c].th, d.fields[c].en) : c)).join(", ")})`;
  else if (spec.kind === "overdue") tail = ` ${spec.days ?? 0} ${t("วัน", "days")} (${d.fields[spec.date_col ?? ""] ? t(d.fields[spec.date_col!].th, d.fields[spec.date_col!].en) : spec.date_col ?? "—"})`;
  return `${t(d.th, d.en)} · ${t(k.th, k.en)}${tail}`;
}

/** เหตุการณ์ในตัวจดตรงกับกฎไหม */
export function evMatch(spec: EvSpec, e: { doc: string; kind: string; old_status?: string | null; new_status?: string | null; changed?: string[] | null }): boolean {
  if (e.doc !== spec.doc || e.kind !== spec.kind) return false;
  if (spec.kind === "status") return (!spec.from || e.old_status === spec.from) && (!spec.to || e.new_status === spec.to);
  if (spec.kind === "update" && spec.fields?.length) return (e.changed ?? []).some((c) => spec.fields!.includes(c));
  return true;
}

// ── รวมแจ้งเป็นรอบ (ข้อ 7) ──
export const EV_DIGESTS: [number, string, string][] = [[0, "ส่งทันทีทีละใบ", "Send each right away"], [15, "รวมทุก 15 นาที", "Every 15 minutes"], [30, "รวมทุก 30 นาที", "Every 30 minutes"], [60, "รวมทุก 1 ชั่วโมง", "Every hour"], [240, "รวมทุก 4 ชั่วโมง", "Every 4 hours"], [1440, "สรุปวันละครั้ง", "Once a day"]];

// ── ทำความสะอาดค่าที่รับมา ──
const s = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : undefined);
export function cleanEvSpec(v: unknown): EvSpec | undefined {
  const o = (v ?? {}) as Record<string, unknown>;
  if (!isEvDoc(o.doc) || typeof o.kind !== "string" || !(o.kind in EV_KINDS)) return undefined;
  const doc = o.doc, kind = o.kind as EvKind, d = EV_DOCS[doc];
  if (!kindsOf(doc).includes(kind)) return undefined;
  const fields = Array.isArray(o.fields) ? [...new Set(o.fields.filter((f): f is string => typeof f === "string" && f in d.fields))].slice(0, 20) : [];
  const from = s(o.from, 40), to = s(o.to, 40);
  const days = Math.max(0, Math.min(365, Math.round(Number(o.days) || 0)));
  const date_col = typeof o.date_col === "string" && d.dueCols.includes(o.date_col) ? o.date_col : d.dueCols[0];
  return {
    doc, kind,
    ...(kind === "update" && fields.length ? { fields } : {}),
    ...(kind === "status" && from && d.statuses.includes(from) ? { from } : {}),
    ...(kind === "status" && to && d.statuses.includes(to) ? { to } : {}),
    ...(kind === "overdue" ? { days, ...(date_col ? { date_col } : {}) } : {}),
  };
}
export function cleanEvConds(v: unknown, doc: EvDoc | undefined): EvCond[] {
  if (!doc || !Array.isArray(v)) return [];
  const fields = EV_DOCS[doc].fields;
  return v.map((x): EvCond | null => {
    const o = (x ?? {}) as Record<string, unknown>;
    const col = typeof o.col === "string" && o.col in fields ? o.col : null, op = o.op as EvOp;
    if (!col || !(op in EV_OPS) || !EV_OPS[op].types.includes(fields[col].type)) return null;
    const value = s(o.value, 120);
    if (!EV_OPS[op].noValue && !value) return null;
    return { col, op, ...(value && !EV_OPS[op].noValue ? { value } : {}) };
  }).filter((c): c is EvCond => !!c).slice(0, 8);
}
export function cleanEvWho(v: unknown, doc: EvDoc | undefined): EvWho | undefined {
  const o = (v ?? {}) as Record<string, unknown>;
  const rels = doc && Array.isArray(o.rels) ? [...new Set(o.rels.filter((r): r is EvRel => typeof r === "string" && relsOf(doc).includes(r as EvRel)))] : [];
  const roles = Array.isArray(o.roles) ? [...new Set(o.roles.filter((r): r is string => typeof r === "string" && /^[a-z_]{2,30}$/.test(r)))].slice(0, 10) : [];
  const depts = Array.isArray(o.depts) ? [...new Set(o.depts.filter((r): r is string => typeof r === "string" && /^[0-9a-f-]{36}$/i.test(r)))].slice(0, 20) : [];
  return rels.length || roles.length || depts.length ? { ...(rels.length ? { rels } : {}), ...(roles.length ? { roles } : {}), ...(depts.length ? { depts } : {}) } : undefined;
}
export function cleanEvTv(v: unknown): EvTvSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const devices = Array.isArray(o.devices) ? o.devices.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 30) : [];
  const icon = typeof o.icon === "string" && /^i:[a-z0-9-]{1,40}$/.test(o.icon) ? o.icon : undefined;
  return { ...(devices.length ? { devices } : {}), secs: Math.max(5, Math.min(120, Math.round(Number(o.secs) || 10))), tone: (o.tone as EvTone) in EV_TONES ? (o.tone as EvTone) : "info", ...(icon ? { icon } : {}), sound: o.sound !== false };
}
// ── รูปจากเอกสาร (รอบ 3 · 2026-12-14 · เจ้าของเลือกแบบ C รูปเล็กข้างเป็นค่าเริ่มต้น) ──
export type EvImgMode = "thumb" | "big" | "gallery" | "off";
export type EvImgSrc = "cover" | "product" | "attach";
/** mode: thumb = รูปเล็กข้าง (C) · big = รูปใหญ่ใต้ข้อความ (A) · gallery = หลายรูป ≤4 (B)
 *  src = ลำดับที่หา (เจอครบ max แล้วหยุด) · chs = ช่องทางที่แนบรูป · round = มุมมน (อีเมล/ทีวี/ในระบบ) */
export type EvImgSpec = { mode: EvImgMode; src: EvImgSrc[]; max: number; round: boolean; chs: EvChannel[] };
export const EV_IMG_MODES: Record<EvImgMode, { th: string; en: string; icon: string }> = {
  thumb: { th: "รูปเล็กข้าง", en: "Small side image", icon: "i:layout-sidebar-right" },
  big: { th: "รูปใหญ่ใต้ข้อความ", en: "Large image below", icon: "i:photo" },
  gallery: { th: "หลายรูป (สูงสุด 4)", en: "Gallery (up to 4)", icon: "i:layout-grid" },
  off: { th: "ไม่แนบรูป", en: "No image", icon: "i:ban" },
};
export const EV_IMG_SRCS: Record<EvImgSrc, { th: string; en: string }> = {
  cover: { th: "รูปปกของใบ", en: "Document cover" },
  product: { th: "รูปสินค้า (SKU/รุ่น)", en: "Product photos (SKU/model)" },
  attach: { th: "รูปที่แนบล่าสุด", en: "Latest attached images" },
};
/** แหล่งรูปที่ใบชนิดนี้มี */
export const imgSrcsOf = (doc: EvDoc): EvImgSrc[] => {
  const im = EV_DOCS[doc].img;
  return [...(im ? ["cover" as const] : []), ...(im?.sku || im?.parent ? ["product" as const] : []), "attach"];
};
export const IMG_CHANNELS: EvChannel[] = ["discord", "line", "email", "tv", "app"];

// ── GIF ขยับต่อกฎ (รอบ 6) — src = ไฟล์ในคลัง (r2 key) หรือลิงก์ https · LINE ทำภาพขยับไม่ได้ จึงไม่มีในรายการ ──
export type EvGifSpec = { src: string; chs: EvChannel[]; name?: string };
export const GIF_CHANNELS: EvChannel[] = ["app", "discord", "email", "tv"];
const GIF_KEY_RE = /^[\w\-./%()]{1,300}$/;
export const isGifUrl = (s: string): boolean => /^https:\/\/[^\s"'<>]{4,600}$/.test(s);
export function cleanGifSpec(v: unknown): EvGifSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const src = typeof o.src === "string" ? o.src.trim() : "";
  if (!src || (!isGifUrl(src) && (src.includes("..") || !GIF_KEY_RE.test(src)))) return undefined;
  const chs = (Array.isArray(o.chs) ? o.chs : GIF_CHANNELS).filter((x, i, a): x is EvChannel => GIF_CHANNELS.includes(x as EvChannel) && a.indexOf(x) === i);
  return { src, chs, ...(typeof o.name === "string" && o.name.trim() ? { name: o.name.trim().slice(0, 120) } : {}) };
}
export const defaultImg = (doc: EvDoc): EvImgSpec => ({ mode: "thumb", src: imgSrcsOf(doc).slice(0, 1), max: 1, round: true, chs: [...IMG_CHANNELS] });
export function cleanImgSpec(v: unknown, doc?: EvDoc): EvImgSpec | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const mode = (o.mode as EvImgMode) in EV_IMG_MODES ? (o.mode as EvImgMode) : "thumb";
  const okSrc = doc ? imgSrcsOf(doc) : (Object.keys(EV_IMG_SRCS) as EvImgSrc[]);
  const src = (Array.isArray(o.src) ? o.src : []).filter((x): x is EvImgSrc => okSrc.includes(x as EvImgSrc)).filter((x, i, a) => a.indexOf(x) === i);
  const chs = (Array.isArray(o.chs) ? o.chs : IMG_CHANNELS).filter((x): x is EvChannel => IMG_CHANNELS.includes(x as EvChannel));
  return { mode, src: src.length ? src : okSrc.slice(0, 1), max: mode === "gallery" ? Math.max(2, Math.min(4, Math.round(Number(o.max) || 4))) : 1, round: o.round !== false, chs };
}

export function cleanEvMsg(v: unknown): EvMsg | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>, out: EvMsg = {};
  const title = s(o.title, 200); if (title) out.title = title;
  for (const c of Object.keys(EV_CHANNELS) as EvChannel[]) { const b = s(o[c], c === "tv" ? 300 : 2000); if (b) out[c] = b; }
  if (isMsgFont(o.font)) out.font = o.font;
  return Object.keys(out).length ? out : undefined;
}
export const cleanDigest = (v: unknown): number => { const n = Math.round(Number(v) || 0); return EV_DIGESTS.some(([m]) => m === n) ? n : 0; };

/** ชนิดเหตุการณ์ที่ trigger ต้องจด (ตาราง erp_event_watch) จากกฎที่ใช้งานอยู่ · status จดเสมอ · overdue เช็กตามเวลา ไม่ต้องจด */
export function watchPairs(specs: (EvSpec | undefined)[]): { doc: EvDoc; kind: EvKind }[] {
  const out = new Map<string, { doc: EvDoc; kind: EvKind }>();
  for (const sp of specs) if (sp && sp.kind !== "status" && sp.kind !== "overdue") out.set(`${sp.doc}|${sp.kind}`, { doc: sp.doc, kind: sp.kind });
  return [...out.values()];
}
