"use client";
/**
 * AddDebtModal — ป๊อป "เพิ่มหนี้ใหม่" (สเปกข้อ 7.1-7.2 · ดีไซน์ภาพ 2)
 *
 * ซ้าย "1. ประเภทหนี้" 6 ประเภท (จุดสี + คำอธิบาย) · ขวา "2. ข้อมูลของ …" = ช่อง "ต้องกรอก" แล้ว "กรอกทีหลังได้" ตามประเภท
 * ท้าย: ยกเลิก / บันทึกเป็นร่าง / บันทึกหนี้ — ยืนยันก่อนบันทึก (ConfirmDialog) · บันทึกผ่าน API โมดูลเดิม /api/master-v2/<module>
 *   (API จด audit "create" ให้เอง) · บันทึกแล้วมีปุ่ม "ย้อนกลับ" ในแจ้งผล (ลบแบบเก็บไว้) · แล้วเปิด drawer ก้อนนั้นต่อให้แนบไฟล์
 * ร่าง = lifecycle_status "draft" (เงินกู้ / OD) · บัตรไม่มีสถานะร่าง (ปุ่มร่างปิดไว้)
 * ยอดคงเหลือของเงินกู้: ระบบคิดเอง = เงินต้น − ที่จ่ายแล้ว → ช่อง "ยอดคงเหลือ" แปลงเป็น "เงินต้นที่ชำระแล้ว (ยกมา)" ณ วันนี้
 * ยอดผ่อนต่อเดือน: เก็บที่ stated_monthly_payment (ยอดตามสัญญา) — ระบบใช้เมื่อยังไม่มีตารางผ่อน
 *
 * ของกลางที่ใช้: ERPModal · ConfirmDialog · MoneyInput · DateInput · CompanySelect · useToast().undo · apiFetch
 */
import { useMemo, useState } from "react";
import { ERPModal, ConfirmDialog } from "@/components/modal";
import { MoneyInput } from "@/components/money-input";
import { DateInput } from "@/components/date-input";
import { CompanySelect } from "@/components/company-filter";
import { Icon } from "@/components/icon";
import { useToast } from "@/components/toast";
import { apiFetch } from "@/lib/api";

export type DebtModuleKey = "loan-contracts" | "od-facilities" | "debt-cards";

type FieldKind = "text" | "money" | "percent" | "int" | "day" | "date" | "company" | "select" | "textarea";
type Field = { key: string; label: string; kind: FieldKind; placeholder?: string; options?: { value: string; label: string }[]; wide?: boolean };
type Values = Record<string, string>;

export type DebtTypeDef = {
  key: string;
  label: string;
  desc: string;
  dot: string;
  module: DebtModuleKey;
  /** ช่องที่ต้องกรอกก่อน "บันทึกหนี้" */
  required: Field[];
  /** กรอกทีหลังได้ (แก้ใน drawer ได้ตลอด) */
  later: Field[];
  /** บันทึกเป็นร่างได้ไหม (ต้องมีสถานะร่างในโมดูลนั้น) */
  draft: boolean;
  /** ช่องที่ร่างต้องมีอย่างน้อย (ฐานข้อมูลบังคับ) */
  draftMin: string[];
  /** ค่าตายตัวของประเภทนี้ (ประเภทเงินกู้ · ชนิดบัตร · ผู้ให้กู้เป็น ฯลฯ) */
  fixed: Record<string, unknown>;
  /** ชื่อเรียกอัตโนมัติ (เงินกู้) เมื่อไม่ได้กรอกชื่อเอง */
  autoName?: (v: Values) => string;
};

const RATE_TYPE = [{ value: "fixed", label: "คงที่" }, { value: "floating", label: "ลอยตัว" }];
const LENDER_CAT = [{ value: "institution", label: "ธนาคาร / สถาบันการเงิน" }, { value: "person", label: "คนรู้จัก / พี่น้อง" }];

const F = {
  company: (label = "บริษัทผู้กู้"): Field => ({ key: "company_id", label, kind: "company" }),
  rate: (label = "ดอกเบี้ย (% ต่อปี)"): Field => ({ key: "interest_rate", label, kind: "percent", placeholder: "0.00" }),
  collateral: { key: "collateral", label: "หลักประกัน", kind: "text" } as Field,
  guarantor: { key: "guarantor", label: "ผู้ค้ำประกัน", kind: "text" } as Field,
  note: { key: "note", label: "หมายเหตุ", kind: "textarea", wide: true } as Field,
  loanName: { key: "loan_name", label: "ชื่อเรียก (ไม่กรอก = ตั้งให้จากผู้ให้กู้)", kind: "text" } as Field,
};

const n = (s: string | undefined) => { const x = Number(String(s ?? "").replace(/,/g, "")); return Number.isFinite(x) ? x : NaN; };
const has = (s: string | undefined) => String(s ?? "").trim() !== "";
const todayISO = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

export const DEBT_TYPES: DebtTypeDef[] = [
  {
    key: "installment", label: "เงินกู้ผ่อนรายเดือน", desc: "ธนาคาร / สถาบัน มีกำหนดงวด", dot: "#1F4E79", module: "loan-contracts",
    required: [
      { key: "lender_name", label: "ผู้ให้กู้ (ธนาคาร/สถาบัน)", kind: "text", placeholder: "เช่น ธนาคารกสิกรไทย" },
      F.company(),
      { key: "contracted_principal", label: "วงเงินกู้เริ่มต้น (บาท)", kind: "money", placeholder: "0" },
      { key: "remaining", label: "ยอดคงเหลือ (บาท)", kind: "money", placeholder: "0" },
      F.rate(),
      { key: "term_months", label: "จำนวนงวดทั้งหมด", kind: "int", placeholder: "60" },
      { key: "stated_monthly_payment", label: "ยอดผ่อนต่อเดือน (บาท)", kind: "money", placeholder: "0" },
      { key: "payment_due_day", label: "วันครบกำหนดของทุกเดือน", kind: "day", placeholder: "เช่น วันที่ 9" },
    ],
    later: [
      { key: "interest_rate_type", label: "ชนิดดอกเบี้ย (คงที่ / ลอยตัว)", kind: "select", options: RATE_TYPE },
      { key: "start_date", label: "วันที่เริ่มสัญญา", kind: "date" },
      F.collateral, F.guarantor,
      { key: "prepayment_fee_note", label: "ค่าปิดบัญชีก่อนกำหนด", kind: "text", placeholder: "เช่น 3% ของยอดคงเหลือ ภายใน 3 ปีแรก" },
      { key: "contract_no", label: "เลขที่สัญญา", kind: "text" },
      { key: "lender_category", label: "ผู้ให้กู้เป็น", kind: "select", options: LENDER_CAT },
      F.loanName, F.note,
    ],
    draft: true, draftMin: ["lender_name"],
    fixed: { loan_type: "term", repayment_method: "equal_installment", payment_frequency: "monthly", lender_category: "institution" },
    autoName: (v) => `${v.lender_name.trim()} - เงินกู้ผ่อนรายเดือน`,
  },
  {
    key: "lump_sum", label: "เงินกู้ระยะสั้น คืนก้อนเดียว", desc: "กู้จากคนรู้จัก ครบแล้วคืนทีเดียว", dot: "#D08A2E", module: "loan-contracts",
    required: [
      { key: "lender_name", label: "ผู้ให้กู้", kind: "text", placeholder: "เช่น ชื่อคนรู้จัก" },
      F.company(),
      { key: "contracted_principal", label: "จำนวนเงินที่ยืม (บาท)", kind: "money", placeholder: "0" },
      { key: "lump_sum_due_date", label: "วันครบกำหนดคืน", kind: "date" },
    ],
    later: [
      F.rate(),
      { key: "disbursed_date", label: "วันที่รับเงิน", kind: "date" },
      { key: "lender_contact", label: "เบอร์ติดต่อ", kind: "text", placeholder: "ชื่อ + เบอร์โทร" },
      F.collateral, F.guarantor,
      { key: "extension_history", label: "ประวัติขอขยายเวลา", kind: "textarea", wide: true, placeholder: "จดวันที่ขอ · ผลที่ได้" },
      { key: "lender_category", label: "ผู้ให้กู้เป็น", kind: "select", options: LENDER_CAT },
      F.loanName, F.note,
    ],
    draft: true, draftMin: ["lender_name"],
    fixed: { loan_type: "short_term", repayment_method: "custom", payment_frequency: "custom", lender_category: "person" },
    autoName: (v) => `กู้${v.lender_name.trim()}`,
  },
  {
    key: "od", label: "วงเงิน OD", desc: "เบิกเกินบัญชี ผูกกับบัญชีเดินสะพัด", dot: "#2E8B7A", module: "od-facilities",
    required: [
      { key: "lender_name", label: "ธนาคาร", kind: "text", placeholder: "เช่น ธนาคารกสิกรไทย" },
      F.company("บริษัท"),
      { key: "bank_account", label: "บัญชีที่ผูก (เลขบัญชี)", kind: "text", placeholder: "เช่น 123-4-56789-0" },
      { key: "limit_amount", label: "วงเงิน OD (บาท)", kind: "money", placeholder: "0" },
      F.rate(),
      { key: "expiry_date", label: "วันหมดอายุวงเงิน", kind: "date" },
    ],
    later: [
      { key: "interest_rate_reference", label: "ชนิดดอก / อัตราอ้างอิง", kind: "text", placeholder: "เช่น MOR-1 (ลอยตัว)" },
      { key: "interest_charge_day", label: "วันตัดดอก (วันที่ของเดือน)", kind: "day", placeholder: "เช่น 25" },
      { key: "renewal_fee", label: "ค่าธรรมเนียมต่ออายุ (บาท)", kind: "money", placeholder: "0" },
      F.collateral, F.guarantor,
      { key: "start_date", label: "วันเริ่มวงเงิน", kind: "date" },
      F.note,
    ],
    draft: true, draftMin: ["lender_name", "limit_amount"],
    fixed: {},
  },
  {
    key: "credit_card", label: "บัตรเครดิต", desc: "ยอดค้างรอบบิล ขั้นต่ำ วันครบกำหนด", dot: "#7E57C2", module: "debt-cards",
    required: [
      { key: "lender_name", label: "ธนาคาร", kind: "text", placeholder: "เช่น ธนาคารกรุงเทพ" },
      { key: "card_name", label: "ชื่อบัตร", kind: "text", placeholder: "เช่น บัตรเครดิตกรุงเทพ Visa" },
      F.company("บริษัท"),
      { key: "statement_balance", label: "ยอดค้างรอบนี้ (บาท)", kind: "money", placeholder: "0" },
      { key: "minimum_due", label: "ยอดขั้นต่ำ (บาท)", kind: "money", placeholder: "0" },
      { key: "due_date", label: "วันครบกำหนดจ่าย", kind: "date" },
    ],
    later: [
      { key: "card_no", label: "เลขบัตร 4 ตัวท้าย", kind: "text", placeholder: "1234" },
      { key: "credit_limit", label: "วงเงินบัตร (บาท)", kind: "money", placeholder: "0" },
      { key: "statement_date", label: "วันที่ใบแจ้งยอด", kind: "date" },
      { key: "statement_day", label: "วันตัดรอบบิล (วันที่ของเดือน)", kind: "day", placeholder: "เช่น 20" },
      F.rate(),
      { key: "annual_fee", label: "ค่าธรรมเนียมรายปี (บาท)", kind: "money", placeholder: "0" },
      { key: "installment_plans", label: "รายการผ่อน 0%", kind: "textarea", wide: true, placeholder: "1 บรรทัด/รายการ เช่น ทีวี 2,000×10 เหลือ 4 งวด" },
      F.note,
    ],
    draft: false, draftMin: [],
    fixed: { card_kind: "credit_card", status: "unpaid" },
  },
  {
    key: "cash_plus", label: "บัตรกดเงินสด / Cash Plus", desc: "บัตรที่มีสัญญาผ่อนหลายก้อน", dot: "#9B6BB8", module: "debt-cards",
    required: [
      { key: "lender_name", label: "ผู้ให้บริการ / ธนาคาร", kind: "text", placeholder: "เช่น ธนาคารกรุงศรี" },
      { key: "card_name", label: "ชื่อบัตร", kind: "text", placeholder: "เช่น Krungsri Cash Plus" },
      F.company("บริษัท"),
      { key: "statement_balance", label: "ยอดที่ต้องจ่ายรอบนี้ (บาท)", kind: "money", placeholder: "0" },
      { key: "minimum_due", label: "ยอดขั้นต่ำ (บาท)", kind: "money", placeholder: "0" },
      { key: "due_date", label: "วันครบกำหนดจ่าย", kind: "date" },
    ],
    later: [
      { key: "cash_plus_contract_count", label: "จำนวนสัญญาผ่อน", kind: "int", placeholder: "0" },
      { key: "cash_plus_contract_amount", label: "ยอดสัญญาผ่อนรวม (บาท)", kind: "money", placeholder: "0" },
      { key: "card_no", label: "เลขบัตร 4 ตัวท้าย", kind: "text", placeholder: "1234" },
      { key: "credit_limit", label: "วงเงิน (บาท)", kind: "money", placeholder: "0" },
      { key: "statement_date", label: "วันที่ใบแจ้งยอด", kind: "date" },
      { key: "statement_day", label: "วันตัดรอบบิล (วันที่ของเดือน)", kind: "day", placeholder: "เช่น 20" },
      F.rate(),
      { key: "annual_fee", label: "ค่าธรรมเนียมรายปี (บาท)", kind: "money", placeholder: "0" },
      F.note,
    ],
    draft: false, draftMin: [],
    fixed: { card_kind: "cash_plus", status: "unpaid" },
  },
  {
    key: "vehicle", label: "สินเชื่อรถ / จำนำทะเบียน", desc: "ผูกกับรถ มีเลขสัญญา", dot: "#475569", module: "loan-contracts",
    required: [
      { key: "lender_name", label: "ผู้ให้กู้", kind: "text", placeholder: "เช่น เงินให้ใจ" },
      F.company(),
      { key: "contract_no", label: "เลขสัญญา", kind: "text" },
      { key: "remaining", label: "ยอดคงเหลือ (บาท)", kind: "money", placeholder: "0" },
      { key: "stated_monthly_payment", label: "ยอดผ่อนต่อเดือน (บาท)", kind: "money", placeholder: "0" },
      { key: "vehicle_plate", label: "ทะเบียนรถ", kind: "text", placeholder: "เช่น 1กข 1234 กทม." },
      { key: "remaining_installments", label: "จำนวนงวดที่เหลือ", kind: "int", placeholder: "0" },
      { key: "payment_due_day", label: "วันครบกำหนดของทุกเดือน", kind: "day", placeholder: "เช่น วันที่ 9" },
    ],
    later: [
      { key: "contracted_principal", label: "วงเงินกู้เริ่มต้น (บาท) — ไม่กรอก = ใช้ยอดคงเหลือ", kind: "money", placeholder: "0" },
      F.rate(),
      { key: "start_date", label: "วันที่เริ่มสัญญา", kind: "date" },
      F.guarantor,
      F.loanName, F.note,
    ],
    draft: true, draftMin: ["lender_name"],
    fixed: { loan_type: "vehicle", repayment_method: "equal_installment", payment_frequency: "monthly", lender_category: "institution" },
    autoName: (v) => `${v.lender_name.trim()} - สินเชื่อรถ${has(v.contract_no) ? ` (สัญญา ${v.contract_no.trim()})` : ""}`,
  },
];

/** ค่าที่กรอก → ข้อมูลที่ส่งไป API (ตัดช่องว่าง · แปลงตัวเลข · แปลงยอดคงเหลือ · ตั้งชื่อ/สถานะ) */
export function buildDebtPayload(t: DebtTypeDef, v: Values, draft: boolean, today = todayISO()): Record<string, unknown> {
  const out: Record<string, unknown> = { owner_type: "company", ...t.fixed };
  for (const f of [...t.required, ...t.later]) {
    if (f.key === "remaining") continue;
    const raw = v[f.key];
    if (!has(raw)) continue;
    out[f.key] = ["money", "percent", "int", "day"].includes(f.kind) ? n(raw) : String(raw).trim();
  }
  if (t.module === "loan-contracts") {
    // ยอดคงเหลือ → เงินต้นที่ชำระแล้ว (ยกมา) ณ วันนี้ · ไม่มีเงินต้น = ใช้ยอดคงเหลือเป็นเงินต้น
    if (has(v.remaining)) {
      const remaining = n(v.remaining);
      const principal = has(v.contracted_principal) ? n(v.contracted_principal) : remaining;
      out.contracted_principal = principal;
      const paid = Math.max(0, principal - remaining);
      if (paid > 0) { out.opening_principal_paid = paid; out.opening_as_of_date = today; }
    }
    if (has(v.disbursed_date) && !has(v.start_date)) out.start_date = v.disbursed_date;
    if (!has(v.loan_name) && t.autoName) out.loan_name = t.autoName(v);
  }
  if (t.module !== "debt-cards") out.lifecycle_status = draft ? "draft" : "active";
  return out;
}

/** ตรวจค่าก่อนบันทึก → ข้อความภาษาคน (ว่าง = ผ่าน) */
export function validateDebt(t: DebtTypeDef, v: Values, draft: boolean): string {
  const need = draft ? t.required.filter((f) => t.draftMin.includes(f.key)) : t.required;
  const miss = need.filter((f) => !has(v[f.key])).map((f) => f.label);
  if (miss.length) return `ยังไม่ได้กรอก: ${miss.join(" · ")}`;
  for (const f of [...t.required, ...t.later]) {
    if (!has(v[f.key])) continue;
    const x = n(v[f.key]);
    if (["money", "int"].includes(f.kind) && (!Number.isFinite(x) || x < 0)) return `"${f.label}" ต้องเป็นตัวเลขไม่ติดลบ`;
    if (f.kind === "percent" && (!Number.isFinite(x) || x < 0 || x > 100)) return `"${f.label}" ต้องอยู่ระหว่าง 0-100`;
    if (f.kind === "day" && (!Number.isInteger(x) || x < 1 || x > 31)) return `"${f.label}" ต้องเป็นวันที่ 1-31`;
  }
  if (has(v.remaining) && has(v.contracted_principal) && n(v.remaining) > n(v.contracted_principal))
    return "ยอดคงเหลือมากกว่าวงเงินกู้เริ่มต้น — ตรวจตัวเลขอีกครั้ง";
  return "";
}

export function AddDebtModal({ open, onClose, companies, onSaved, onUndone }: {
  open: boolean;
  onClose: () => void;
  companies: { id: string; name: string; code: string }[];
  /** บันทึกแล้ว → หน้าเรียกใช้โหลดใหม่ + เปิด drawer ก้อนนั้น (แนบตารางผ่อน/ใบแจ้งยอด/สัญญา) */
  onSaved: (r: { module: DebtModuleKey; id: string }) => void;
  /** กดย้อนกลับในแจ้งผล (ลบแบบเก็บไว้แล้ว) → หน้าเรียกใช้ปิด drawer + โหลดใหม่ */
  onUndone?: () => void;
}) {
  const toast = useToast();
  const [typeKey, setTypeKey] = useState(DEBT_TYPES[0].key);
  const [values, setValues] = useState<Record<string, Values>>({});
  const [err, setErr] = useState("");
  const [ask, setAsk] = useState<null | "draft" | "save">(null);
  const [saving, setSaving] = useState(false);
  const t = DEBT_TYPES.find((x) => x.key === typeKey) ?? DEBT_TYPES[0];
  const v = values[typeKey] ?? {};
  const dirty = Object.values(values).some((vals) => Object.values(vals).some(has));
  const companyRefs = useMemo(() => companies.map((c) => ({ id: c.id, code: c.code, name: c.name, isDefault: false })), [companies]);

  const set = (k: string, val: string) => { setValues((all) => ({ ...all, [typeKey]: { ...(all[typeKey] ?? {}), [k]: val } })); setErr(""); };
  const reset = () => { setValues({}); setErr(""); setTypeKey(DEBT_TYPES[0].key); };
  const close = () => { reset(); onClose(); };

  const tryAsk = (mode: "draft" | "save") => {
    const e = validateDebt(t, v, mode === "draft");
    if (e) { setErr(e); return; }
    setAsk(mode);
  };

  const save = async () => {
    if (!ask) return;
    const draft = ask === "draft";
    setSaving(true);
    try {
      const r = await apiFetch(`/api/master-v2/${t.module}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(buildDebtPayload(t, v, draft)) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j?.data?.id) { setErr(String(j?.error || "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง")); setAsk(null); return; }
      const id = String(j.data.id), module = t.module;
      setAsk(null);
      toast.undo(draft ? "บันทึกร่างหนี้แล้ว" : "บันทึกหนี้ใหม่แล้ว", async () => {
        const d = await apiFetch(`/api/master-v2/${module}/${id}`, { method: "DELETE" });
        if (d.ok) toast.success("ย้อนกลับแล้ว (ลบแบบเก็บไว้ กู้คืนได้ที่หน้าโมดูล)"); else toast.error("ย้อนกลับไม่สำเร็จ");
        onUndone?.();
      }, { ms: 10000 });
      reset();
      onSaved({ module, id });
    } catch {
      setErr("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"); setAsk(null);
    } finally { setSaving(false); }
  };

  return (
    <ERPModal open={open} onClose={close} size="xl" storageKey="add-debt-v2"
      title="เพิ่มหนี้ใหม่"
      description="เลือกประเภทก่อน แล้วระบบจะถามเฉพาะข้อมูลที่ประเภทนั้นต้องใช้"
      hasUnsavedChanges={dirty}
      footer={
        <div className="flex w-full flex-wrap items-center justify-end gap-2">
          {err && <span className="mr-auto inline-flex items-center gap-1.5 text-xs text-red-600"><Icon name="alert-triangle" />{err}</span>}
          <button type="button" onClick={close} className="h-11 sm:h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50">ยกเลิก</button>
          <button type="button" onClick={() => tryAsk("draft")} disabled={!t.draft || saving}
            title={t.draft ? "บันทึกไว้ก่อน ยังไม่นับเป็นหนี้ที่ใช้งาน" : "บัตรไม่มีสถานะร่าง — กรอกช่องที่ต้องกรอกแล้วกดบันทึกหนี้"}
            className="h-11 sm:h-10 px-4 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-40">บันทึกเป็นร่าง</button>
          <button type="button" onClick={() => tryAsk("save")} disabled={saving}
            className="h-11 sm:h-10 px-5 rounded-lg bg-[#1F4E79] text-sm font-semibold text-white hover:bg-[#183f62] disabled:opacity-50">บันทึกหนี้</button>
        </div>
      }>
      <div className="-mx-6 -my-5 grid grid-cols-1 md:grid-cols-[300px_1fr] md:min-h-[460px]">
        {/* 1. ประเภทหนี้ */}
        <div className="border-b md:border-b-0 md:border-r border-slate-200 px-4 py-4">
          <div className="mb-3 text-xs font-semibold text-slate-600">1. ประเภทหนี้</div>
          <div className="grid grid-cols-2 md:grid-cols-1 gap-2">
            {DEBT_TYPES.map((x) => {
              const on = x.key === typeKey;
              return (
                <button key={x.key} type="button" onClick={() => { setTypeKey(x.key); setErr(""); }} aria-pressed={on}
                  className={`min-h-[44px] text-left rounded-xl border-2 px-3 py-2.5 transition ${on ? "border-[#1F4E79] bg-slate-50" : "border-[#ECE7DA] bg-white hover:border-slate-300"}`}>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.dot }} />{x.label}
                  </div>
                  <div className="mt-0.5 pl-[18px] text-xs text-slate-500">{x.desc}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 2. ข้อมูลของประเภทที่เลือก */}
        <div className="px-5 py-4 md:max-h-[62vh] md:overflow-y-auto">
          <div className="mb-3 text-xs font-semibold text-slate-600">2. ข้อมูลของ &quot;{t.label}&quot;</div>
          <div className="mb-2 text-sm font-semibold text-slate-900">ต้องกรอก</div>
          <FieldGrid fields={t.required} v={v} set={set} companies={companyRefs} />
          <div className="mb-2 mt-5 text-sm font-semibold text-slate-900">กรอกทีหลังได้</div>
          <FieldGrid fields={t.later} v={v} set={set} companies={companyRefs} />
          <div className="mt-5 flex items-start gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
            <Icon name="paperclip" className="mt-0.5 shrink-0" />
            <span>แนบไฟล์ (ตารางผ่อน · ใบแจ้งยอด · สัญญา) — กดบันทึกแล้วระบบเปิดหน้ารายละเอียดของก้อนนี้ให้ แนบในส่วน &quot;เอกสาร&quot; ได้ทันที{t.module === "loan-contracts" ? " · นำเข้าตารางผ่อนจากรูป/ไฟล์ได้ในกล่อง \"ในหน้ากระแสเงินสด\"" : ""}</span>
          </div>
        </div>
      </div>

      <ConfirmDialog open={!!ask} onClose={() => setAsk(null)} onConfirm={save} loading={saving}
        title={ask === "draft" ? "บันทึกเป็นร่าง?" : "บันทึกหนี้ใหม่?"}
        message={`${t.label} · ${v.card_name || v.lender_name || ""}${ask === "draft" ? " — เก็บเป็นร่างไว้ก่อน แก้/ยืนยันทีหลังได้" : " — ขึ้นในหน้าหนี้ทันที (ยอดงวดเข้ากระแสเงินสดเมื่อมีตารางผ่อน)"} · ย้อนกลับได้ในแจ้งผล 10 วินาที`}
        confirmText={ask === "draft" ? "บันทึกเป็นร่าง" : "บันทึกหนี้"} />
    </ERPModal>
  );
}

function FieldGrid({ fields, v, set, companies }: {
  fields: Field[]; v: Values; set: (k: string, val: string) => void;
  companies: { id: string; code: string; name: string; isDefault: boolean }[];
}) {
  const box = "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F4E79] focus:outline-none";
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-3">
      {fields.map((f) => (
        <label key={f.key} className={`block space-y-1.5 ${f.wide ? "sm:col-span-2" : ""}`}>
          <span className="block text-xs font-semibold text-slate-800">{f.label}</span>
          {f.kind === "money" ? (
            <MoneyInput value={v[f.key] ?? ""} onChange={(raw) => set(f.key, raw)} placeholder={f.placeholder} className={box} />
          ) : f.kind === "date" ? (
            <DateInput value={v[f.key] ?? ""} onChange={(iso) => set(f.key, iso || "")} className={box} />
          ) : f.kind === "company" ? (
            <CompanySelect companies={companies} value={v[f.key] || null} onChange={(id) => set(f.key, id ?? "")} className="!h-11 w-full !border-slate-300" />
          ) : f.kind === "select" ? (
            <select value={v[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} className={box}>
              <option value="">— เลือก —</option>
              {(f.options ?? []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : f.kind === "textarea" ? (
            <textarea value={v[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} rows={2}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1F4E79] focus:outline-none" />
          ) : (
            <input value={v[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder}
              inputMode={f.kind === "percent" ? "decimal" : f.kind === "int" || f.kind === "day" ? "numeric" : undefined}
              className={box} />
          )}
        </label>
      ))}
    </div>
  );
}
