"use client";
/**
 * AddDebtModal — ป๊อปเลือกประเภทหนี้ก่อนกรอก (สเปกข้อ 7.1)
 *
 * 6 ประเภท → แต่ละประเภทชี้ไปโมดูลจริง (เงินกู้ / OD / บัตร) พร้อมค่าตั้งต้นที่เหมาะ
 * แล้วหน้าเรียกใช้เปิด drawer สร้างใหม่ของโมดูลนั้นด้วย createDefaults
 * ฟอร์มแบ่ง: หมวดปกติ = ต้องกรอก · หมวด "กรอกทีหลังได้" (ปิดไว้) = ช่องเสริม · แนบเอกสารได้ในส่วน "เอกสาร" หลังบันทึก
 *
 * ของกลางที่ใช้: ERPModal · Icon · ไม่มีตารางใหม่
 */
import { ERPModal } from "@/components/modal";
import { Icon } from "@/components/icon";

export type DebtModuleKey = "loan-contracts" | "od-facilities" | "debt-cards";

export type DebtTypeDef = {
  key: string;
  label: string;
  desc: string;
  icon: string;
  module: DebtModuleKey;
  defaults: Record<string, unknown>;
  /** ช่องที่ควรกรอกตอนสร้าง (บอกผู้ใช้ก่อนกด) */
  mustFill: string[];
};

export const DEBT_TYPES: DebtTypeDef[] = [
  {
    key: "installment", label: "เงินกู้ผ่อนรายเดือน", desc: "ผ่อนเท่ากันทุกเดือนจนครบ เช่น เงินกู้ธนาคาร สินเชื่อบ้าน",
    icon: "building-bank", module: "loan-contracts",
    defaults: { loan_type: "term", repayment_method: "equal_installment", payment_frequency: "monthly" },
    mustFill: ["ชื่อหนี้", "ผู้ให้กู้", "เงินต้น", "ดอกเบี้ย", "วันเริ่ม", "จำนวนงวด", "วันครบกำหนดแต่ละเดือน"],
  },
  {
    key: "lump_sum", label: "เงินกู้ระยะสั้น คืนก้อนเดียว", desc: "ยืมแล้วคืนทั้งก้อนวันเดียว เช่น ยืมคนรู้จัก ตั๋วเงินระยะสั้น",
    icon: "coins", module: "loan-contracts",
    defaults: { loan_type: "short_term", repayment_method: "custom", payment_frequency: "custom" },
    mustFill: ["ชื่อหนี้", "ผู้ให้กู้", "เงินต้น", "วันครบกำหนดคืนก้อน"],
  },
  {
    key: "od", label: "วงเงิน OD (เบิกเกินบัญชี)", desc: "วงเงินผูกบัญชีกระแสรายวัน จ่ายดอกตามยอดที่ใช้จริง",
    icon: "cash", module: "od-facilities",
    defaults: {},
    mustFill: ["ธนาคาร", "เลขบัญชี", "วงเงิน", "ดอกเบี้ย"],
  },
  {
    key: "credit_card", label: "บัตรเครดิต", desc: "ยอดตามใบแจ้งยอดแต่ละรอบ",
    icon: "credit-card", module: "debt-cards",
    defaults: { card_kind: "credit_card", status: "unpaid" },
    mustFill: ["ชื่อบัตร", "ธนาคาร", "ยอดใบแจ้งยอด", "วันครบกำหนดจ่าย"],
  },
  {
    key: "cash_plus", label: "Cash Plus / บัตรกดเงินสด", desc: "วงเงินกดเงินสด หรือสัญญาผ่อนจากบัตร",
    icon: "wallet", module: "debt-cards",
    defaults: { card_kind: "cash_plus", status: "unpaid" },
    mustFill: ["ชื่อบัตร", "ผู้ให้บริการ", "ยอดที่ต้องจ่ายรอบนี้", "วันครบกำหนดจ่าย"],
  },
  {
    key: "vehicle", label: "สินเชื่อรถ / จำนำทะเบียน", desc: "ผ่อนรถ หรือเอาทะเบียนรถไปค้ำ",
    icon: "car", module: "loan-contracts",
    defaults: { loan_type: "vehicle", repayment_method: "equal_installment", payment_frequency: "monthly" },
    mustFill: ["ชื่อหนี้", "ผู้ให้กู้", "เงินต้น", "วันเริ่ม", "จำนวนงวด", "ทะเบียนรถ (หมวดกรอกทีหลังได้)"],
  },
];

export function AddDebtModal({ open, onClose, onPick }: {
  open: boolean;
  onClose: () => void;
  onPick: (t: DebtTypeDef) => void;
}) {
  return (
    <ERPModal open={open} onClose={onClose} size="lg" storageKey="add-debt-type"
      title="เพิ่มหนี้ใหม่ — เลือกประเภท"
      description="เลือกให้ตรง ระบบจะตั้งค่าเริ่มต้นและนับเข้ากระแสเงินสดถูกแบบ">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {DEBT_TYPES.map((t) => (
          <button key={t.key} type="button" onClick={() => onPick(t)}
            className="text-left rounded-xl border border-slate-200 bg-white p-3 hover:border-teal-500 hover:bg-teal-50/40 focus:outline-none focus:ring-2 focus:ring-teal-500 transition">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 shrink-0 rounded-lg bg-teal-50 text-teal-700 grid place-items-center text-lg"><Icon name={t.icon} /></span>
              <div className="min-w-0">
                <div className="font-semibold text-slate-800">{t.label}</div>
                <div className="text-xs text-slate-500 mt-0.5">{t.desc}</div>
                <div className="text-[11px] text-slate-400 mt-1.5 leading-snug">ต้องกรอก: {t.mustFill.join(" · ")}</div>
              </div>
            </div>
          </button>
        ))}
      </div>
      <p className="mt-3 text-xs text-slate-500 flex items-start gap-1.5">
        <Icon name="info-circle" className="mt-0.5 shrink-0" />
        <span>ช่องอื่น (หลักประกัน · ผู้ค้ำ · ค่าปิดก่อนกำหนด · วันตัดรอบ ฯลฯ) อยู่ในหมวด &quot;กรอกทีหลังได้&quot; · แนบสัญญา/เอกสารได้ในส่วน &quot;เอกสาร&quot; หลังกดบันทึกครั้งแรก</span>
      </p>
    </ERPModal>
  );
}
