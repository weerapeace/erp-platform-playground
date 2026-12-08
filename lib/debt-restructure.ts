/**
 * ปรับโครงสร้าง/เจรจาหนี้ ทุกประเภท (สเปกข้อ 7.3) — ของกลาง (ใช้ได้ทั้ง server / client)
 *
 * ตาราง debt_restructures เก็บ "เงื่อนไขเดิม vs ใหม่" ต่อก้อน ไม่ลบก้อนเดิม
 *   negotiating (กำลังเจรจา) → applied (ใช้เงื่อนไขใหม่แล้ว) → reverted (ย้อนกลับ)
 *   negotiating → cancelled (ไม่ได้ข้อตกลง)
 * OD / บัตร: apply = อัปเดตช่องในก้อนเดิมตาม new_terms · revert = คืน old_terms
 * เงินกู้: ปรับจริงด้วยป๊อป 4 ขั้นเดิม (loan_restructurings) — ที่นี่เก็บแค่การเจรจา แล้วผูกกับการปรับที่ทำจริง
 */

export type DebtModule = "loan-contracts" | "od-facilities" | "debt-cards";
export type RestructureStatus = "negotiating" | "applied" | "cancelled" | "reverted";
export type TermKind = "money" | "percent" | "date" | "int";

export type TermField = { key: string; label: string; kind: TermKind };

export const DEBT_TABLE: Record<DebtModule, string> = {
  "loan-contracts": "loan_contracts",
  "od-facilities": "od_facilities",
  "debt-cards": "debt_cards",
};

/** ช่องที่เจรจาได้ต่อประเภท (ต้องเป็นคอลัมน์จริงของตารางนั้น) */
export const TERM_FIELDS: Record<DebtModule, TermField[]> = {
  "loan-contracts": [
    { key: "interest_rate", label: "ดอกเบี้ย (%/ปี)", kind: "percent" },
    { key: "term_months", label: "จำนวนเดือน", kind: "int" },
    { key: "estimated_monthly_payment", label: "ผ่อนต่อเดือน", kind: "money" },
    { key: "end_date", label: "วันสิ้นสุดสัญญา", kind: "date" },
  ],
  "od-facilities": [
    { key: "limit_amount", label: "วงเงิน", kind: "money" },
    { key: "interest_rate", label: "ดอกเบี้ย (%/ปี)", kind: "percent" },
    { key: "expiry_date", label: "วันหมดอายุวงเงิน", kind: "date" },
  ],
  "debt-cards": [
    { key: "credit_limit", label: "วงเงิน", kind: "money" },
    { key: "interest_rate", label: "ดอกเบี้ย (%/ปี)", kind: "percent" },
    { key: "minimum_due", label: "ยอดจ่ายขั้นต่ำ", kind: "money" },
    { key: "due_date", label: "วันครบกำหนดจ่าย", kind: "date" },
  ],
};

/** ประเภทที่กด "ใช้เงื่อนไขใหม่" แล้วระบบแก้ก้อนเดิมให้เอง (เงินกู้ต้องผ่านป๊อป 4 ขั้น เพราะต้องสร้างตารางผ่อนใหม่) */
export const APPLY_DIRECT: Record<DebtModule, boolean> = {
  "loan-contracts": false,
  "od-facilities": true,
  "debt-cards": true,
};

export const STATUS_LABEL: Record<RestructureStatus, string> = {
  negotiating: "กำลังเจรจา",
  applied: "ใช้เงื่อนไขใหม่แล้ว",
  cancelled: "ยกเลิก (ไม่ได้ข้อตกลง)",
  reverted: "ย้อนกลับแล้ว",
};

export const isModule = (m: unknown): m is DebtModule =>
  m === "loan-contracts" || m === "od-facilities" || m === "debt-cards";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** ทำความสะอาด new_terms ให้เหลือเฉพาะช่องที่อนุญาต + ชนิดถูก · ค่าว่าง = ไม่เปลี่ยนช่องนั้น */
export function cleanTerms(module: DebtModule, raw: unknown): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  for (const f of TERM_FIELDS[module]) {
    const v = src[f.key];
    if (v === null || v === undefined || v === "") continue;
    if (f.kind === "date") {
      const s = String(v).slice(0, 10);
      if (DATE_RE.test(s)) out[f.key] = s;
    } else {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) continue;
      out[f.key] = f.kind === "int" ? Math.round(n) : n;
    }
  }
  return out;
}

/** เก็บค่าปัจจุบันของก้อน เฉพาะช่องที่ new_terms จะเปลี่ยน (ไว้ย้อนกลับ) */
export function snapshotTerms(module: DebtModule, row: Record<string, unknown>, keys?: string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of TERM_FIELDS[module]) {
    if (keys && !keys.includes(f.key)) continue;
    out[f.key] = row[f.key] ?? null;
  }
  return out;
}

export function formatTerm(kind: TermKind, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (kind === "date") {
    const s = String(v).slice(0, 10);
    const [y, m, d] = s.split("-").map(Number);
    if (!y) return s;
    return `${d}/${m}/${(y + 543) % 100}`;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (kind === "percent") return `${n.toLocaleString("th-TH", { maximumFractionDigits: 4 })}%`;
  if (kind === "int") return n.toLocaleString("th-TH");
  return `฿${n.toLocaleString("th-TH", { maximumFractionDigits: 2 })}`;
}

/** รูปแบบการปรับโครงสร้าง (สเปก 7.3 · คอลัมน์ debt_restructures.restructure_kind) */
export type RestructureKind = "extend" | "reduce_installment" | "payment_holiday" | "consolidate" | "convert" | "reduce_limit" | "rate_change";
export const RESTRUCTURE_KINDS: { key: RestructureKind; label: string; hint: string }[] = [
  { key: "extend", label: "ขยายเวลา", hint: "ยืดจำนวนงวด/วันสิ้นสุดออกไป" },
  { key: "reduce_installment", label: "ลดค่างวด", hint: "จ่ายต่อเดือนน้อยลง" },
  { key: "payment_holiday", label: "พักชำระ", hint: "พักชำระเงินต้น (จ่ายแต่ดอก) ชั่วคราว" },
  { key: "consolidate", label: "รวมหนี้", hint: "รวมหลายก้อนเป็นก้อนใหม่ก้อนเดียว — ผูกก้อนใหม่ด้านล่าง" },
  { key: "convert", label: "แปลงหนี้", hint: "เช่น แปลงบัตร/OD เป็นเงินกู้ผ่อนรายเดือน — ผูกก้อนใหม่ด้านล่าง" },
  { key: "reduce_limit", label: "ลดวงเงิน", hint: "OD / บัตร ลดวงเงินลง" },
  { key: "rate_change", label: "เปลี่ยนอัตราดอกเบี้ย", hint: "ปรับดอกเบี้ยขึ้น/ลง" },
];
export const RESTRUCTURE_KIND_LABEL: Record<RestructureKind, string> =
  Object.fromEntries(RESTRUCTURE_KINDS.map((k) => [k.key, k.label])) as Record<RestructureKind, string>;
export const isRestructureKind = (v: unknown): v is RestructureKind => RESTRUCTURE_KINDS.some((k) => k.key === v);
