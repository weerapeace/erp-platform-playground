/**
 * ทะเบียนกลาง LINE แจ้งเตือน (ของกลาง) — ใช้ร่วมกันทั้ง API (/api/admin/line-console)
 * และ UI (components/line-console). รวม "ทุกช่องทาง" ที่ ERP ส่ง LINE จริง ๆ ไว้ที่เดียว
 *
 * โครงสร้างข้อมูลจริงเก็บใน china_app_settings.line_config = {
 *   token, group_id (กลุ่มล่าสุดที่ webhook จับได้), group_captured_at,
 *   groups:  { [slotKey]: groupId },      // กลุ่มปลายทางต่อระบบ
 *   templates: { [eventKey]: text },      // แม่แบบข้อความ (บอร์ด/QC)
 *   disabled_events: { [eventKey]: true } // เปิด-ปิดแจ้งเตือนต่อเหตุการณ์ (ของใหม่ Group C)
 *   bots:     { [botKey]: { label, token, channel_secret, group_id, ... } }  // บอทเสริม (โควตาแยกต่อบอท)
 *   slot_bot: { [slotKey]: botKey }       // กลุ่มนี้ใช้บอทไหน (ไม่ตั้ง = บอทหลัก) — ตัวเลือกบอทอยู่ที่ lib/line-send
 * }
 */

export type LineSlotKey =
  | "production" | "qc"
  | "purchase_request" | "purchase_order" | "goods_receipt" | "purchase_capture"
  | "creative" | "design_intake" | "design_idea" | "bills" | "transfers" | "webshop" | "cats" | "problem_intake" | "online_receive" | "lay_customer" | "security" | "shop_connection";

export type LineSlotDef = { key: LineSlotKey; label: string; icon: string };

/** เหตุการณ์แจ้งเตือนอัตโนมัติ — มีสวิตช์เปิด/ปิด (ผูกกับตัวส่งจริง) · slot "main" = ส่งเข้ากลุ่มหลัก (line_config.group_id) */
/** fallbackMain = ยังไม่ตั้งกลุ่มของ slot → ส่งเข้ากลุ่มหลักแทน (ไม่เงียบ) */
export type LineEventDef = { key: string; label: string; slot: LineSlotKey | "main"; icon: string; fallbackMain?: boolean };

export type LineSystemDef = {
  key: string; label: string; icon: string;
  slots: LineSlotKey[];
  events: LineEventDef[];
};

/** ป้ายกลุ่มปลายทาง (11 ช่อง) — purchase_capture / design_intake เป็นกลุ่ม "รับเข้า" (ส่งของเข้าระบบ) ไม่ใช่กลุ่มแจ้งเตือน */
export const LINE_SLOTS: Record<LineSlotKey, LineSlotDef> = {
  production:       { key: "production",       label: "กลุ่มผลิต (บอร์ดจ่ายงาน)", icon: "🏭" },
  qc:               { key: "qc",               label: "กลุ่ม QC (โกดัง)",         icon: "🔍" },
  purchase_request: { key: "purchase_request", label: "กลุ่มขอซื้อ",              icon: "🛒" },
  purchase_order:   { key: "purchase_order",   label: "กลุ่มใบสั่งซื้อ",          icon: "📦" },
  goods_receipt:    { key: "goods_receipt",    label: "กลุ่มรับของ",              icon: "📥" },
  purchase_capture: { key: "purchase_capture", label: "กลุ่มส่งรูปคำสั่งซื้อ (AI อ่าน)", icon: "💬" },
  creative:        { key: "creative",         label: "กลุ่มครีเอทีฟ",            icon: "🎨" },
  design_intake:    { key: "design_intake",    label: "กลุ่มส่งงานออกแบบ (เข้ากล่อง Design Dashboard)", icon: "📐" },
  design_idea:      { key: "design_idea",      label: "กลุ่มส่งไอเดีย (เข้ากล่องรอคัด หน้าไอเดีย)", icon: "💡" },
  bills:            { key: "bills",            label: "กลุ่มบิลจีน",              icon: "🧾" },
  transfers:        { key: "transfers",        label: "กลุ่มโอนเงิน/เรต",         icon: "💱" },
  webshop:          { key: "webshop",          label: "กลุ่มเว็บร้าน (ออเดอร์ออนไลน์)", icon: "🛍" },
  cats:             { key: "cats",             label: "กลุ่มแมว (ทะเบียนแมว)",        icon: "🐾" },
  online_receive:   { key: "online_receive",   label: "กลุ่มรับของเข้าออนไลน์ (บอทถาม-ยืนยัน 2 ครั้ง · หน้ารับสินค้าเข้า ออนไลน์)", icon: "📦" },
  lay_customer:     { key: "lay_customer",     label: "กลุ่มลูกค้าวางแบบบนผ้า (ไม่ตั้ง = ส่ง LINE ส่วนตัวคนที่ได้กระดิ่ง)", icon: "✂️" },
  security:         { key: "security",         label: "กลุ่มเตือนความปลอดภัย (เข้าระบบจากเครื่องใหม่ · ไม่ตั้ง = ไม่ส่ง LINE)", icon: "🔐" },
  shop_connection:  { key: "shop_connection",  label: "กลุ่มเตือนสิทธิ์เชื่อมร้าน (Lazada/Shopee ใกล้หมด · ไม่ตั้ง = ไม่ส่ง LINE)", icon: "🔑" },
  problem_intake:   { key: "problem_intake",   label: "กลุ่มแจ้งปัญหาออเดอร์ (เข้ากล่อง \"จากไลน์\" แท็บปัญหา หน้ารับคืน)", icon: "⚠️" },
};

/** ระบบ → กลุ่ม + เหตุการณ์ (เรียงตามที่ผู้บริหารเข้าใจง่าย) */
export const LINE_SYSTEMS: LineSystemDef[] = [
  {
    key: "production", label: "ผลิต", icon: "🏭", slots: ["production"],
    events: [
      { key: "wo_dispatched",    label: "จ่ายงานเข้าโต๊ะ",   slot: "production", icon: "📤" },
      { key: "wo_due_soon",      label: "งานใกล้/เกินกำหนด",  slot: "production", icon: "⏰" },
      { key: "material_request", label: "ขอเพิ่มวัตถุดิบ",    slot: "production", icon: "🙋" },
      { key: "bom_request",      label: "ขอแก้สูตร (BOM)",    slot: "production", icon: "📐" },
    ],
  },
  {
    key: "qc", label: "QC", icon: "🔍", slots: ["qc", "online_receive"],
    events: [
      { key: "qc_pending", label: "มีงานรอ QC", slot: "qc", icon: "📥" },
      { key: "qc_defect",  label: "พบของเสีย",   slot: "qc", icon: "⚠️" },
    ],
  },
  {
    key: "purchasing", label: "จัดซื้อ", icon: "🛒",
    slots: ["purchase_request", "purchase_order", "goods_receipt", "purchase_capture"],
    events: [
      { key: "pr_created",     label: "มีใบขอซื้อใหม่",   slot: "purchase_request", icon: "🛒" },
      { key: "pr_rejected",    label: "ใบขอซื้อไม่อนุมัติ", slot: "purchase_request", icon: "❌" },
      { key: "po_created",     label: "ออกใบสั่งซื้อ",     slot: "purchase_order",   icon: "📦" },
      { key: "goods_received", label: "รับของเข้า",       slot: "goods_receipt",    icon: "📥" },
    ],
  },
  {
    key: "creative", label: "ครีเอทีฟ", icon: "🎨", slots: ["creative", "design_intake", "design_idea"],
    // ส่งรูปจากกระดาน = "กดส่งเอง" (ไม่มีสวิตช์) · design_intake = กลุ่มรับงานออกแบบเข้าระบบ
    // key = แม่แบบข้อความเดียวกับ pushTasksLineTpl (lib/creative-tasks-server) · ยังไม่ตั้งกลุ่มครีเอทีฟ = ส่งกลุ่มหลัก
    events: [
      { key: "new_task",          label: "มีงานครีเอทีฟใหม่ / มอบหมายงาน", slot: "creative", icon: "🆕", fallbackMain: true },
      { key: "subtask_submitted", label: "ส่งงานย่อยรอตรวจ",              slot: "creative", icon: "📤", fallbackMain: true },
      { key: "task_submitted",    label: "ส่งงานรอตรวจ (กดส่งงาน)",        slot: "creative", icon: "📤", fallbackMain: true },
    ],
  },
  {
    key: "china", label: "จีน (จ่ายเงิน)", icon: "🇨🇳", slots: ["bills", "transfers"],
    events: [
      { key: "china_bill",     label: "แจ้งบิลจีน",      slot: "bills",     icon: "🧾" },
      { key: "transfer",       label: "แจ้งโอนเงิน",     slot: "transfers", icon: "💸" },
      { key: "rate",           label: "แจ้งเรตเงินหยวน", slot: "transfers", icon: "💱" },
    ],
  },
  {
    key: "webshop", label: "เว็บร้าน", icon: "🛍", slots: ["webshop"],
    events: [
      { key: "webshop_order",  label: "ออเดอร์เว็บใหม่",          slot: "webshop", icon: "🛒" },
      { key: "webshop_slip",   label: "ลูกค้าแนบสลิป รอตรวจเงิน",  slot: "webshop", icon: "💳" },
      { key: "webshop_return", label: "ลูกค้าขอคืน/เปลี่ยนสินค้า", slot: "webshop", icon: "↩️" },
    ],
  },
  {
    // ⚠️ งานหลังขาย: กลุ่ม "แจ้งปัญหาออเดอร์" = กลุ่มรับเข้า (ส่งต่อแชทลูกค้า รูป+ข้อความ → กล่อง "จากไลน์" แท็บปัญหา · lib/order-problem-line) ไม่มีแจ้งเตือน
    key: "after_sales", label: "งานหลังขาย (ปัญหาออเดอร์)", icon: "⚠️", slots: ["problem_intake"],
    events: [],
  },
  {
    // 🐾 แอปทะเบียนแมว (งานอื่นๆ) — ไม่ตั้งกลุ่ม = ไม่ส่ง (ไม่ตกไปกลุ่มหลักของบริษัท) · ตัวส่ง app/api/cron/cat-reminders
    key: "cats", label: "แมว (งานอื่นๆ)", icon: "🐾", slots: ["cats"],
    events: [
      { key: "cat_reminder", label: "เตือนวัคซีน/ยา/อาหาร-ทรายใกล้หมด (ทุกเช้า 08:00)", slot: "cats", icon: "🐾" },
    ],
  },
  {
    // ✂️ ลิงก์ลูกค้า /lay — ไม่ตั้งกลุ่ม = DM คนที่ได้กระดิ่งและผูก LINE แล้ว · ตัวส่ง lib/fabric-lay-line-server
    key: "fabric_lay", label: "วางแบบบนผ้า (ลูกค้า)", icon: "✂️", slots: ["lay_customer"],
    events: [
      { key: "lay_renew", label: "ลูกค้าขอรหัสใหม่", slot: "lay_customer", icon: "🔑" },
    ],
  },
  {
    key: "system", label: "ระบบ / แอดมิน", icon: "⚙️", slots: ["security", "shop_connection"],
    events: [
      { key: "subscription_renewal", label: "บริการใกล้ต่ออายุ (ทุกเช้า 08:00)", slot: "main", icon: "⏰" },
      { key: "debt_due", label: "หนี้ครบกำหนด 7/1/0 วัน + ซ้ำทุกสัปดาห์ถ้าเลย (ทุกเช้า 08:10 · ตั้งต้นปิด เพราะมีตัวเลขหนี้)", slot: "main", icon: "🏦" },
      { key: "platform_connection_expiring", label: "สิทธิ์เชื่อมร้าน Lazada/Shopee ใกล้หมด · ต่ออายุไม่สำเร็จ (ทุกเช้า 07:30)", slot: "shop_connection", icon: "🔑" },
    ],
  },
];

/** slot ทั้งหมดเรียงตามระบบ (ไม่ซ้ำ) */
export const LINE_ALL_SLOTS: LineSlotKey[] = Array.from(
  new Set(LINE_SYSTEMS.flatMap((s) => s.slots)),
) as LineSlotKey[];

/** LINE ส่วนตัวช่าง (DM ผ่าน employees.line_user_id) — ไม่มีกลุ่ม · สวิตช์เก็บที่ disabled_events เหมือนกัน (ข้อ 8 · 2026-12-15) */
export const LINE_DM_EVENTS: { key: string; label: string; label_en: string }[] = [
  { key: "wo_dispatched_dm", label: "ช่างได้งานใหม่ (LINE ส่วนตัว)", label_en: "Maker got new work (personal LINE)" },
  { key: "qc_defect_dm", label: "งานมีของเสีย (LINE ส่วนตัวช่าง)", label_en: "Defect found (maker's personal LINE)" },
  { key: "qc_return_dm", label: "งานถูกตีกลับให้แก้ (LINE ส่วนตัวช่าง)", label_en: "Sent back to fix (maker's personal LINE)" },
];

/** eventKey ทั้งหมดที่มีสวิตช์เปิด/ปิด */
export const LINE_ALL_EVENTS: string[] = [...LINE_SYSTEMS.flatMap((s) => s.events.map((e) => e.key)), ...LINE_DM_EVENTS.map((e) => e.key)];

/** เหตุการณ์นี้ "เปิดส่ง" อยู่ไหม (ค่าเริ่มต้น = เปิด · ปิดเมื่อ disabled_events[key] === true) */
export function lineEventEnabled(disabled: Record<string, boolean> | undefined | null, eventKey: string): boolean {
  return !disabled || disabled[eventKey] !== true;
}
