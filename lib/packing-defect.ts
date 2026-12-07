/**
 * 🧯 ของเสียหน้าแพ็ค — กติกากลาง (สเปก 7 ธ.ค. · docs/packing-station.md "ของเสีย")
 *
 *  เก็บที่ after_sales_cases kind "defect" (ศูนย์ออเดอร์ หลังการขาย เห็นด้วย) · เลขเคส DF-YYYYMM-0000 (ตัวรันเลขกลาง pack_defect)
 *  รหัสของเสีย D01… = qc_defect_reasons.code — รายการเดียวกับ QC (เจ้าของเลือก 2026-12-07)
 *  ช่วงแรก "จดอย่างเดียว" — ไม่ตัด/ย้ายสต๊อก (เจ้าของเลือก 2026-12-07)
 *
 *  สถานะ:  pending(รอจัดการ) → repairing(ส่งซ่อมอยู่) / factory(ส่งคืนโรงงาน) / discount(รอขายลดราคา) → closed(ปิดแล้ว)
 *          ตัดสินใจ "ทิ้ง/ตัดจำหน่าย" = ปิดทันที · ปิดแล้วเปิดกลับได้ (กลับไปรอจัดการ) · ลบ = deleted_at (กู้คืนได้)
 *  ออเดอร์ที่มีของเสียค้าง (ยังไม่เลือก ส่งชิ้นใหม่แทน / แจ้งลูกค้า-รอของ) = จบการแพ็คไม่ได้
 */

export const DEFECT_KIND = "defect";
export const DEFECT_NUMBER_KEY = "pack_defect";
/** ค้างเกินกี่วัน = แดง (การ์ดสรุป "ค้างเกิน 3 วัน") */
export const DEFECT_OVERDUE_DAYS = 3;

export type DefectStatus = "pending" | "repairing" | "factory" | "discount" | "closed";
export const DEFECT_STATUSES: { key: DefectStatus; label: string; en: string; tone: "warn" | "info" | "purple" | "neutral" | "success" }[] = [
  { key: "pending", label: "รอจัดการ", en: "Pending", tone: "warn" },
  { key: "repairing", label: "ส่งซ่อมอยู่", en: "In repair", tone: "info" },
  { key: "factory", label: "ส่งคืนโรงงาน", en: "Back to factory", tone: "purple" },
  { key: "discount", label: "รอขายลดราคา", en: "Discount sale", tone: "neutral" },
  { key: "closed", label: "ปิดแล้ว", en: "Closed", tone: "success" },
];
export const isDefectStatus = (s: unknown): s is DefectStatus => DEFECT_STATUSES.some((x) => x.key === s);
export const defectStatusLabel = (s: string | null | undefined, lang: "th" | "en" = "th"): string => {
  const x = DEFECT_STATUSES.find((d) => d.key === s);
  return x ? (lang === "en" ? x.en : x.label) : String(s ?? "");
};
export const isDefectOpen = (s: string | null | undefined): boolean => s !== "closed";

export type DefectDecision = "repair" | "return_factory" | "discount" | "scrap";
/** ตัดสินใจแล้วไปสถานะไหน · discount ซ่อนได้ในตั้งค่า (packing config defect_discount=false) */
export const DEFECT_DECISIONS: { key: DefectDecision; label: string; en: string; to: DefectStatus }[] = [
  { key: "repair", label: "ส่งซ่อม", en: "Send to repair", to: "repairing" },
  { key: "return_factory", label: "ส่งคืนโรงงาน", en: "Return to factory", to: "factory" },
  { key: "discount", label: "ขายลดราคา (ตำหนิ)", en: "Sell at discount (flawed)", to: "discount" },
  { key: "scrap", label: "ทิ้ง / ตัดจำหน่าย", en: "Scrap / write off", to: "closed" },
];
export const isDefectDecision = (s: unknown): s is DefectDecision => DEFECT_DECISIONS.some((x) => x.key === s);
export const decisionLabel = (s: string | null | undefined, lang: "th" | "en" = "th"): string => {
  const x = DEFECT_DECISIONS.find((d) => d.key === s);
  return x ? (lang === "en" ? x.en : x.label) : "";
};

export type DefectFoundAt = "packing" | "warehouse" | "customer_return";
export const DEFECT_FOUND_AT: { key: DefectFoundAt; label: string; en: string }[] = [
  { key: "packing", label: "ตอนแพ็ค", en: "While packing" },
  { key: "warehouse", label: "ในคลัง", en: "In warehouse" },
  { key: "customer_return", label: "ลูกค้าคืน", en: "Customer return" },
];
export const isFoundAt = (s: unknown): s is DefectFoundAt => DEFECT_FOUND_AT.some((x) => x.key === s);
export const foundAtLabel = (s: string | null | undefined, lang: "th" | "en" = "th"): string => {
  const x = DEFECT_FOUND_AT.find((d) => d.key === s);
  return x ? (lang === "en" ? x.en : x.label) : String(s ?? "");
};

/** ออเดอร์ที่ของเสีย ต้องเลือกทางไปต่อก่อนจบแพ็ค */
export type DefectOrderAction = "replace" | "wait";
export const DEFECT_ORDER_ACTIONS: { key: DefectOrderAction; label: string; en: string; hint: string }[] = [
  { key: "replace", label: "ส่งชิ้นใหม่แทน", en: "Replace with a new piece", hint: "หยิบชิ้นใหม่มาแพ็คต่อ" },
  { key: "wait", label: "แจ้งลูกค้า (รอของ)", en: "Tell customer (wait for stock)", hint: "เข้ารายการรอของ · ปิดออเดอร์นี้ไว้ก่อน" },
];
export const isOrderAction = (s: unknown): s is DefectOrderAction => s === "replace" || s === "wait";

/** เคสของเสียย่อ (ใช้ทั้งหน้าแพ็คและแท็บรอจัดการ) */
export type DefectCase = {
  id: string; case_no: string | null; status: string; sku: string | null; qty: number;
  defect_code: string | null; topic: string | null; found_at: string | null;
  order_no: string | null; platform_order_id: string | null; order_action: string | null;
  created_at: string; created_by_name: string | null; closed_at: string | null;
};

/** ออเดอร์นี้ยังมีของเสียที่ต้องเลือกทางไปต่ออยู่ไหม → บล็อกปุ่มจบ */
export function blockingDefects<T extends Pick<DefectCase, "status" | "order_action">>(cases: T[]): T[] {
  return cases.filter((c) => isDefectOpen(c.status) && !isOrderAction(c.order_action));
}

/** อายุเคส (วันเต็ม) */
export function defectAgeDays(createdAt: string, now = Date.now()): number {
  const t = new Date(createdAt).getTime();
  if (!Number.isFinite(t)) return 0;
  return Math.max(0, Math.floor((now - t) / 86_400_000));
}
export function defectAgeText(createdAt: string, now = Date.now(), lang: "th" | "en" = "th"): string {
  const ms = Math.max(0, now - new Date(createdAt).getTime());
  const h = Math.floor(ms / 3_600_000);
  if (h < 1) return lang === "en" ? "<1 h" : "ไม่ถึงชม.";
  if (h < 24) return lang === "en" ? `${h} h` : `${h} ชม.`;
  const d = Math.floor(h / 24);
  return lang === "en" ? `${d} d` : `${d} วัน`;
}
export const isDefectOverdue = (c: Pick<DefectCase, "status" | "created_at">, now = Date.now()): boolean =>
  isDefectOpen(c.status) && defectAgeDays(c.created_at, now) >= DEFECT_OVERDUE_DAYS;

/** วันที่ไทย YYYY-MM-DD (ใช้นับ "ปิดวันนี้") */
export function thaiDay(iso: string | number | Date): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3_600_000);
  return d.toISOString().slice(0, 10);
}

export type DefectStats = { pending: number; repairing: number; factory: number; discount: number; closed_today: number; overdue: number; open: number };
export function defectStats(rows: Pick<DefectCase, "status" | "created_at" | "closed_at">[], now = Date.now()): DefectStats {
  const today = thaiDay(now);
  const s: DefectStats = { pending: 0, repairing: 0, factory: 0, discount: 0, closed_today: 0, overdue: 0, open: 0 };
  for (const r of rows) {
    if (r.status === "pending") s.pending++;
    else if (r.status === "repairing") s.repairing++;
    else if (r.status === "factory") s.factory++;
    else if (r.status === "discount") s.discount++;
    if (isDefectOpen(r.status)) { s.open++; if (isDefectOverdue(r, now)) s.overdue++; }
    else if (r.closed_at && thaiDay(r.closed_at) === today) s.closed_today++;
  }
  return s;
}

/** ตรวจข้อมูลก่อนบันทึกเคสใหม่ — คืนข้อความภาษาคน หรือ null = ผ่าน */
export function validateDefectInput(v: { sku?: string | null; qty?: unknown; defect_code?: string | null; found_at?: unknown }, lang: "th" | "en" = "th"): string | null {
  const t = (th: string, en: string) => (lang === "en" ? en : th);
  if (!String(v.sku ?? "").trim()) return t("เลือกสินค้าที่เสียก่อน", "Pick the defective item first");
  const q = Number(v.qty);
  if (!Number.isInteger(q) || q < 1 || q > 999) return t("จำนวนต้องเป็นเลขเต็ม 1–999", "Quantity must be a whole number 1–999");
  if (!String(v.defect_code ?? "").trim()) return t("เลือกรหัสของเสีย (D01…) ก่อน", "Pick a defect code (D01…) first");
  if (!isFoundAt(v.found_at)) return t("เลือกว่าเจอที่ไหน", "Pick where it was found");
  return null;
}

/** ชื่ออังกฤษของรหัสตั้งต้น (การ์ดพิมพ์ 2 ภาษา · โหมดอังกฤษ) — รหัสที่เพิ่มทีหลังใช้ "Defect Dxx" */
export const DEFECT_CODE_EN: Record<string, string> = {
  D01: "Leather flaw", D02: "Uneven stitching", D03: "Off colour", D04: "Wrong frame size", D05: "Broken part / buckle",
  D06: "Wrong engraving / embroidery", D07: "Shipping damage", D99: "Other",
};
export const defectCodeEn = (code: string): string => DEFECT_CODE_EN[code] ?? `Defect ${code}`;

/** การ์ดรหัสของเสีย D01–D99 → บาร์โค้ด *PK-D01 */
export const DEFECT_CODE_RE = /^D\d{2}$/;
export const normDefectCode = (s: string | null | undefined): string | null => {
  const up = String(s ?? "").trim().toUpperCase();
  return DEFECT_CODE_RE.test(up) ? up : null;
};

/** ตัดสินใจ → สถานะใหม่ + ปิดไหม */
export function applyDecision(decision: DefectDecision): { status: DefectStatus; closes: boolean } {
  const d = DEFECT_DECISIONS.find((x) => x.key === decision)!;
  return { status: d.to, closes: d.to === "closed" };
}
