/**
 * ทะเบียน "เปิดด้วย" กลาง (Open with) — ไฟล์ชนิดนี้ เปิดในแอปไหนของ ERP ได้บ้าง
 *   ผูกกับชนิดไฟล์ผ่าน lib/file-types (normalizeExt — ตัวเดียวกับไอคอนชนิดไฟล์ FileTypeIcon)
 *   ชิ้นแสดงไฟล์ของกลาง (ไฟล์แนบเอกสาร · ไฟล์ใน Drive · คลังรูป) ใช้ <OpenWithButtons> (components/open-with)
 *   → ได้ปุ่ม "เปิดใน …" อัตโนมัติตามทะเบียนนี้ · ห้ามใส่ปุ่มเปิดแอปเองทีละหน้า
 * เพิ่มแอปใหม่ = เพิ่ม 1 แถวใน OPEN_WITH_APPS + ตัวเปิดใน components/open-with (OPENERS)
 * ไฟล์ pure (ใช้ได้ทั้งหน้าเว็บ/เทสต์ · ห้ามใส่ "use client") · เทสต์ lib/__tests__/open-with.test.ts · doc docs/open-with.md
 */
import { normalizeExt } from "@/lib/file-types";

export type OpenWithAppKey = "vector";

export type OpenWithApp = {
  key: OpenWithAppKey;
  /** ข้อความปุ่ม (ไทย / อังกฤษ) */
  label: string; labelEn: string;
  /** ไอคอนกลาง (components/icon value) */
  icon: string;
  /** นามสกุลที่เปิดได้ (หลัง normalizeExt) */
  exts: string[];
  /** สิทธิ์ที่ต้องมี (ไม่มี = ไม่โชว์ปุ่ม) */
  permission: string;
  /** ใหญ่กว่านี้เปิดไม่ได้ (ปุ่มโชว์แต่กดไม่ได้ + บอกเหตุผล) */
  maxBytes: number;
};

export const OPEN_WITH_APPS: OpenWithApp[] = [
  {
    key: "vector", label: "เปิดใน Vector Editor", labelEn: "Open in Vector Editor", icon: "i:vector-bezier",
    exts: ["ai", "pdf", "eps", "svg", "dxf", "psd", "plt", "hpgl"],
    // ทำสำเนาเข้าคลัง Vector = สร้างงานในคลัง → ต้องมีสิทธิ์อัป/แก้ไฟล์ Vector
    permission: "vector.edit",
    maxBytes: 200 * 1024 * 1024,   // = VECTOR_MAX_BYTES (lib/vector-editor/shared)
  },
];

export type OpenWithAction = {
  app: OpenWithApp;
  /** null = กดได้ · ข้อความ = กดไม่ได้เพราะอะไร (ภาษาคน) */
  disabledReason: string | null;
};

/**
 * ไฟล์นี้ (ชื่อหรือนามสกุล) เปิดด้วยแอปไหนได้บ้าง
 *   can = ตัวเช็กสิทธิ์ (useAuth().can) · ไม่มีสิทธิ์ = ไม่คืนแอปนั้นเลย (ไม่โชว์ปุ่ม)
 *   size = ขนาดไฟล์ (ไม่รู้ = ไม่เช็ก) · ใหญ่เกิน = คืนพร้อม disabledReason
 */
export function openWithActionsFor(nameOrExt: string, opts: { size?: number | null; can?: (perm: string) => boolean } = {}): OpenWithAction[] {
  const ext = normalizeExt(nameOrExt);
  if (!ext) return [];
  const out: OpenWithAction[] = [];
  for (const app of OPEN_WITH_APPS) {
    if (!app.exts.includes(ext)) continue;
    if (opts.can && !opts.can(app.permission)) continue;
    const size = opts.size;
    const tooBig = size != null && Number.isFinite(size) && size > app.maxBytes;
    const empty = size != null && Number.isFinite(size) && size <= 0;
    out.push({
      app,
      disabledReason: tooBig ? `ไฟล์ใหญ่เกิน ${Math.round(app.maxBytes / 1024 / 1024)} MB — เปิดใน ${app.label.replace(/^เปิดใน /, "")} ไม่ได้`
        : empty ? "ไฟล์ว่าง (0 ไบต์) — เปิดไม่ได้" : null,
    });
  }
  return out;
}

/**
 * เอกสารลับ — ไม่โชว์ปุ่ม "เปิดใน …" (คลัง Vector ให้พนักงานทุกคนดูได้ → ห้ามก๊อปเอกสารพนักงาน/เงินเดือน/สัญญา/บัญชีเข้าไป)
 *   เช็กจากชนิดเรกคอร์ด (entityType ของไฟล์แนบ) · เพิ่มคำได้ที่นี่ที่เดียว
 */
const SENSITIVE_ENTITY = /payroll|employee|salary|payslip|contract|statement|payment|payconfirm|bank|tax|loan|debt|cashflow/i;
/**
 * เอกสารการเงิน (ใบเสนอราคา · PO · ใบแจ้งหนี้ · ใบเสร็จ …) — ไฟล์แนบส่วนใหญ่เป็น PDF เอกสาร ไม่ใช่ลายงาน → ซ่อนปุ่ม กันกดผิดแล้วก๊อปเข้าคลัง Vector
 *   (เจ้าของเลือก 2026-12-10 · ข้อเสนอ O2) · หน้าที่อยากให้มีปุ่มจริง ส่ง openWith={true} เองได้
 */
const FINANCE_DOC_ENTITY = /quot|purchase_order|purchase-order|invoice|billing|receipt|credit_note|tax_invoice/i;
export function openWithAllowedFor(entityType: string | null | undefined): boolean {
  const e = String(entityType ?? "");
  return !SENSITIVE_ENTITY.test(e) && !FINANCE_DOC_ENTITY.test(e);
}

/** มีแอปไหนเปิดไฟล์ชนิดนี้ได้ไหม (ไม่สนสิทธิ์/ขนาด) — ใช้คัดก่อนวาด */
export function canOpenWithAny(nameOrExt: string): boolean {
  const ext = normalizeExt(nameOrExt);
  return !!ext && OPEN_WITH_APPS.some((a) => a.exts.includes(ext));
}

/**
 * ไฟล์ต้นทางที่จะเปิด — ใช้เป็น "กุญแจ" จำว่าเคยเปิดไฟล์นี้แล้ว (เปิดซ้ำ = เปิดตัวเดิม)
 *   drive = ไฟล์ใน Google Drive (ทำสำเนาฝั่งเซิร์ฟเวอร์ ไม่ต้องโหลดผ่านเครื่อง)
 *   url   = ไฟล์ที่เบราว์เซอร์โหลดได้ (ไฟล์แนบเอกสาร · คลังรูป R2) + key ที่ไม่เปลี่ยน (ลิงก์ชั่วคราวเปลี่ยนได้)
 */
export type OpenWithSource =
  | { type: "drive"; driveFileId: string }
  | { type: "url"; url: string; key: string };

/** หน้า + เรกคอร์ดที่ไฟล์อยู่ (จำไว้ในคลังว่า "มาจากไหน") */
export type OpenWithOrigin = { label?: string | null; href?: string | null;
  /** ผูกงานที่เปิดเข้ากับใบสั่งขาย/ลูกค้านี้ (เช่น เปิดจากกล่อง "ไฟล์ Vector" ในใบสั่งขาย) — ไม่ส่ง = ไม่ผูก */
  soOrderId?: string | null; customerId?: string | null };

/** กุญแจต้นทาง (บันทึกใน erp_vector_files.source_key) — ตัด/กรองให้ปลอดภัย · ไม่ถูกต้อง = null */
export function sourceKeyOf(src: OpenWithSource): string | null {
  if (src.type === "drive") {
    const id = (src.driveFileId || "").trim();
    return /^[a-zA-Z0-9_-]{10,200}$/.test(id) ? `drive:${id}` : null;
  }
  const k = (src.key || "").trim();
  if (!k || k.length > 400) return null;
  return /^[a-z][a-z0-9-]{1,30}:/.test(k) ? k : null;
}

/** ลิงก์กลับหน้าต้นทาง — รับเฉพาะ path ภายใน ERP (ขึ้นต้น "/" ไม่ใช่ "//") กันลิงก์ออกเว็บอื่น */
export function cleanOriginHref(href: string | null | undefined): string | null {
  const h = String(href ?? "").trim();
  if (!h.startsWith("/") || h.startsWith("//") || /[\s<>"]/.test(h)) return null;
  return h.slice(0, 500);
}
