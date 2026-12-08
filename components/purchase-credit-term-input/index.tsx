"use client";

/**
 * เครดิต (ของกลาง) — ใช้ทั้งเครดิตร้าน (เงินออก) และเครดิตลูกค้า (เงินเข้า)
 * ค่า = text เดียว (immediate | days:N | months:N | monthday:X[:S] | pool:X[:S] | eom[:S] | monthday_next:N ของเดิม) — กติกาคิดวันอยู่ที่ lib/credit-term
 *   S = เลื่อนเดือน 0/+1/+2 (ใช้กับ ทุกวันที่ X · รวบยอด · สิ้นเดือน)
 *
 *   <PurchaseCreditTermInput value onChange />   เลือกแบบ + ใส่ตัวเลข X เอง (X วัน · ทุกวันที่ X เดือนที่สั่ง · วันที่ X เดือนถัดไป) + ตัวอย่างวันครบกำหนด
 *       onChange(value, { incomplete })  — เลือกแบบที่ต้องมีตัวเลขแต่ยังไม่ใส่/ใส่ผิด = value null + incomplete true (อย่าเพิ่งบันทึก)
 *       size="sm" = ตัวเล็กสำหรับแถวในตาราง
 *   <CreditRuleEditor value onChange />          ตัวตั้งกติกาแบบชิป 6 ชนิด + เลื่อนเดือน + ตัวอย่างวันได้เงิน 3 ตัวอย่าง (ใส่ในป๊อปอัปกลางจอ)
 *   <CreditTermView value onEdit />              แบบอ่านอย่างเดียว (🔒 ข้อความ + ตัวอย่างวัน) + ปุ่ม "แก้ไข" — ตั้งแล้วไม่ให้เผลอเปลี่ยน
 *
 * ใช้ที่: ฟอร์มคู่ค้า · ใบวางบิล · ปฏิทินจัดซื้อ · กระดานเงื่อนไขร้าน · ตัวช่วยเพิ่มร้าน · /cashflow/credit-terms · ป๊อปตั้งเครดิตใน /cashflow
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icon";
import { parseCreditTerm, computeDueDate, formatCreditTerm, CREDIT_SHIFT_MAX } from "@/lib/credit-term";

const thDate = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
};
const todayIso = () => {
  const t = new Date();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

const TYPES: { key: string; label: string }[] = [
  { key: "",              label: "— ยังไม่ตั้ง —" },
  { key: "immediate",     label: "ต้องชำระเลย" },
  { key: "days",          label: "X วัน (นับจากวันสั่ง)" },
  { key: "months",        label: "X เดือน (วันที่เดียวกัน)" },
  { key: "monthday",      label: "ทุกวันที่ X (ส่งหลังวัน X → เดือนถัดไป)" },
  { key: "pool",          label: "รวบยอดจ่ายวันที่ X" },
  { key: "eom",           label: "สิ้นเดือน" },
];
/** ของเดิมที่ยังอ่านได้ แต่ไม่มีในตัวเลือกใหม่ — โชว์ในรายการเฉพาะตอนค่าปัจจุบันเป็นแบบนี้ */
const LEGACY_TYPES: { key: string; label: string }[] = [{ key: "monthday_next", label: "วันที่ X เดือนถัดไป (แบบเดิม)" }];
const DEFAULT_NUM: Record<string, number> = { days: 30, months: 1, monthday: 25, pool: 25, monthday_next: 5 };
const NUM_MAX: Record<string, number> = { days: 365, months: 24, monthday: 31, pool: 31, monthday_next: 31 };
const NUM_UNIT: Record<string, string> = { days: "วัน", months: "เดือน", monthday: "(วันที่ 1–31)", pool: "(วันที่ 1–31)", monthday_next: "(วันที่ 1–31)" };
const needsNum = (t: string) => t in NUM_MAX;
/** ชนิดที่เลื่อนเดือนได้ (ไม่เลื่อน / +1 / +2) */
export const SHIFTABLE = new Set(["monthday", "pool", "eom"]);

/** แบบ + ตัวเลข (+ เลื่อนเดือน) → ค่าที่เก็บ (null = ยังไม่ตั้ง หรือยังกรอกไม่ครบ) */
export function composeCreditTerm(type: string, num: string, shift = 0): string | null {
  if (!type) return null;
  const sh = SHIFTABLE.has(type) && Number.isInteger(shift) && shift > 0 && shift <= CREDIT_SHIFT_MAX ? shift : 0;
  if (!needsNum(type)) return type === "eom" && sh ? `eom:${sh}` : type;
  const n = Number(num);
  if (!num.trim() || !Number.isInteger(n) || n < 1 || n > NUM_MAX[type]) return null;
  return sh ? `${type}:${n}:${sh}` : `${type}:${n}`;
}
function split(value: string | null): { type: string; num: string; shift: number } {
  const t = parseCreditTerm(value);
  return { type: t?.type ?? "", num: t && "value" in t ? String(t.value) : "", shift: t && "shift" in t ? t.shift : 0 };
}
const SHIFT_LABEL = (n: number) => (n ? `+${n} เดือน` : "ไม่เลื่อน");

/** ตัวอย่างสด "สั่งวันนี้ → ครบกำหนดวันไหน" */
function DueExample({ value }: { value: string | null }) {
  const today = todayIso();
  const due = value ? computeDueDate(today, value) : null;
  if (!due) return null;
  return (
    <span className="text-[11px] text-slate-500 bg-slate-100 rounded px-1.5 py-0.5 whitespace-nowrap">
      สั่งวันนี้ ({thDate(today)}) → ครบกำหนด <b className="text-slate-700">{thDate(due)}</b>
    </span>
  );
}

export function PurchaseCreditTermInput({ value, onChange, disabled, size = "md" }: {
  value: string | null;
  onChange: (v: string | null, info?: { incomplete: boolean }) => void;
  disabled?: boolean;
  size?: "md" | "sm";
}) {
  // เก็บแบบ/ตัวเลขที่กำลังพิมพ์ไว้ในช่องเอง — ลบตัวเลขจนว่างแล้วแบบไม่เด้งกลับเป็น "ยังไม่ตั้ง"
  const [draft, setDraft] = useState(() => split(value));
  const lastEmit = useRef<string | null>(value);
  useEffect(() => {
    if (value !== lastEmit.current) { lastEmit.current = value; setDraft(split(value)); }   // ค่าเปลี่ยนจากข้างนอก (เช่น ปุ่มเติมทีเดียว / ยกเลิก)
  }, [value]);

  const emit = (type: string, num: string, shift = draft.shift) => {
    setDraft({ type, num, shift });
    const v = composeCreditTerm(type, num, shift);
    lastEmit.current = v;
    onChange(v, { incomplete: !!type && v === null });
  };
  const { type, num, shift } = draft;
  const composed = composeCreditTerm(type, num, shift);
  const bad = needsNum(type) && composed === null;
  const h = size === "sm" ? "h-8" : "h-9";

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <select value={type} disabled={disabled} aria-label="แบบเครดิต"
        onChange={(e) => {
          const t = e.target.value;
          const keep = needsNum(type) && num.trim() !== "" && Number(num) >= 1 && Number(num) <= (NUM_MAX[t] ?? 0);   // สลับแบบ = ใช้ตัวเลขเดิมถ้ายังใช้ได้
          emit(t, needsNum(t) ? (keep ? num : String(DEFAULT_NUM[t])) : "");
        }}
        className={`${h} px-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50`}>
        {TYPES.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        {LEGACY_TYPES.filter((o) => o.key === type).map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
      </select>
      {needsNum(type) && (
        <span className="inline-flex items-center gap-1">
          <input type="number" inputMode="numeric" min={1} max={NUM_MAX[type]} step={1} value={num} disabled={disabled}
            aria-label={type === "days" ? "จำนวนวัน" : type === "months" ? "จำนวนเดือน" : "วันที่"} aria-invalid={bad}
            onChange={(e) => emit(type, e.target.value)}
            className={`${h} w-20 px-2 text-sm text-right border rounded-lg disabled:bg-slate-50 ${bad ? "border-red-300 bg-red-50" : "border-slate-200"}`} />
          <span className="text-xs text-slate-500">{NUM_UNIT[type]}</span>
        </span>
      )}
      {SHIFTABLE.has(type) && (
        <select value={shift} disabled={disabled} aria-label="เลื่อนเดือน" onChange={(e) => emit(type, num, Number(e.target.value))}
          className={`${h} px-2 text-sm border border-slate-200 rounded-lg bg-white disabled:bg-slate-50`}>
          {Array.from({ length: CREDIT_SHIFT_MAX + 1 }, (_, i) => <option key={i} value={i}>{SHIFT_LABEL(i)}</option>)}
        </select>
      )}
      {bad
        ? <span className="text-[11px] text-red-600">ใส่ตัวเลข 1–{NUM_MAX[type]}</span>
        : <DueExample value={composed} />}
    </div>
  );
}

/** แบบอ่านอย่างเดียว — ตั้งแล้วโชว์เป็นข้อความ กด "แก้ไข" ก่อนถึงเปลี่ยนได้ (ไม่ส่ง onEdit = ไม่มีปุ่ม เช่น ไม่มีสิทธิ์แก้) */
export function CreditTermView({ value, onEdit, className = "" }: { value: string | null; onEdit?: () => void; className?: string }) {
  return (
    <div className={`flex items-center gap-2 flex-wrap ${className}`}>
      <Icon value="i:lock" size={13} className="text-slate-400" />
      <span className="text-sm text-slate-700">{formatCreditTerm(value)}</span>
      <DueExample value={value} />
      {onEdit && (
        <button type="button" onClick={onEdit}
          className="h-8 px-2.5 inline-flex items-center gap-1 text-xs text-slate-600 border border-slate-200 rounded-lg hover:bg-slate-50">
          <Icon value="i:edit" size={13} /> แก้ไข
        </button>
      )}
    </div>
  );
}

// ────────────────────────────────────────────────────────────────
// ตัวตั้งกติกาเครดิตแบบชิป (สเปกการเงิน ข้อ 4) — ใส่ในป๊อปอัปกลางจอ ห้ามกางต่อท้ายแถว
// ────────────────────────────────────────────────────────────────
const RULE_CHIPS: { key: string; label: string }[] = [
  { key: "immediate", label: "ต้องชำระเลย" },
  { key: "days",      label: "กี่วัน" },
  { key: "months",    label: "กี่เดือน (วันที่เดียวกัน)" },
  { key: "monthday",  label: "ทุกวันที่ X ของเดือน" },
  { key: "pool",      label: "รวบยอดจ่ายวันที่ X" },
  { key: "eom",       label: "สิ้นเดือน" },
];
const RULE_HINT: Record<string, (n: number, s: number) => string> = {
  immediate: () => "ได้เงิน/จ่ายวันเดียวกับวันที่ส่งหรือสั่ง",
  days:      (n) => `นับจากวันส่ง/สั่งไปอีก ${n} วัน`,
  months:    (n) => `ส่งวันที่ 5 → วันที่ 5 ของอีก ${n} เดือน (เดือนนั้นไม่มีวันที่นั้น ใช้วันสุดท้ายของเดือน)`,
  monthday:  (n, s) => `ส่งไม่เกินวันที่ ${n} → วันที่ ${n} เดือนนั้น · ส่งหลังวันที่ ${n} → เดือนถัดไป${s ? ` · แล้วเลื่อนอีก ${s} เดือน` : ""}`,
  pool:      (n, s) => `ทุกบิลที่ส่งในเดือนเดียวกัน รวบยอดจ่ายวันที่ ${n}${s ? ` ของอีก ${s} เดือน` : " ของเดือนนั้น"}`,
  eom:       (_n, s) => `จ่ายสิ้นเดือนที่ส่ง${s ? ` แล้วเลื่อนไปอีก ${s} เดือน` : ""}`,
};
/** วันตัวอย่าง 3 วันของเดือนนี้ (5 / 10 / 28) — ตามสเปก */
function sampleDates(): string[] {
  const t = new Date();
  const ym = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`;
  return ["05", "10", "28"].map((d) => `${ym}-${d}`);
}

export function CreditRuleEditor({ value, onChange, disabled }: {
  value: string | null;
  /** v = ค่าที่เก็บ · null + incomplete = ตัวเลขยังไม่ครบ ห้ามบันทึก */
  onChange: (v: string | null, info: { incomplete: boolean }) => void;
  disabled?: boolean;
}) {
  const init = split(value);
  const [type, setType] = useState(init.type && init.type !== "monthday_next" ? init.type : (init.type === "monthday_next" ? "monthday" : "days"));
  const [num, setNum] = useState(init.num || String(DEFAULT_NUM[init.type] ?? 30));
  const [shift, setShift] = useState(init.type === "monthday_next" ? 1 : init.shift);
  const composed = composeCreditTerm(type, num, shift);
  useEffect(() => { onChange(composed, { incomplete: composed === null }); }, [composed]);   // eslint-disable-line react-hooks/exhaustive-deps
  const n = Number(num) || 0;
  const bad = needsNum(type) && composed === null;
  const chip = (on: boolean) => `h-9 px-3 rounded-full text-[13px] border transition-colors ${on ? "bg-slate-800 border-slate-800 text-white font-medium" : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="ชนิดเครดิต">
        {RULE_CHIPS.map((c) => (
          <button key={c.key} type="button" role="radio" aria-checked={type === c.key} disabled={disabled} className={chip(type === c.key)}
            onClick={() => { setType(c.key); if (needsNum(c.key) && !needsNum(type)) setNum(String(DEFAULT_NUM[c.key])); if (!SHIFTABLE.has(c.key)) setShift(0); }}>
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {needsNum(type) && (
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            {type === "days" ? "จ่ายภายใน" : type === "months" ? "จ่ายอีก" : type === "pool" ? "รวบยอดจ่ายวันที่" : "จ่ายทุกวันที่"}
            <input type="number" inputMode="numeric" min={1} max={NUM_MAX[type]} step={1} value={num} disabled={disabled} aria-invalid={bad}
              onChange={(e) => setNum(e.target.value)}
              className={`h-9 w-20 px-2 text-sm text-right border rounded-lg ${bad ? "border-red-300 bg-red-50" : "border-slate-200"}`} />
            {type === "days" ? "วัน" : type === "months" ? "เดือน" : ""}
          </label>
        )}
        {SHIFTABLE.has(type) && (
          <span className="inline-flex items-center gap-1.5 text-sm text-slate-700">
            เลื่อนเดือน
            {Array.from({ length: CREDIT_SHIFT_MAX + 1 }, (_, i) => (
              <button key={i} type="button" disabled={disabled} className={chip(shift === i)} onClick={() => setShift(i)}>{SHIFT_LABEL(i)}</button>
            ))}
          </span>
        )}
      </div>
      {bad ? <p className="text-xs text-red-600">ใส่ตัวเลข 1–{NUM_MAX[type]}</p>
        : <p className="text-xs text-slate-500">{RULE_HINT[type]?.(n, shift)}</p>}
      <div className="rounded-lg bg-slate-50 px-3 py-2 space-y-0.5">
        <div className="text-xs font-medium text-slate-500">ตัวอย่างวันได้เงินจริง</div>
        {composed ? sampleDates().map((d) => (
          <div key={d} className="text-sm text-slate-700">ส่ง/สั่ง <b>{thDate(d)}</b> → ได้เงิน <b className="text-emerald-700">{thDate(computeDueDate(d, composed) ?? d)}</b></div>
        )) : <div className="text-sm text-slate-400">ใส่ตัวเลขให้ครบก่อน</div>}
      </div>
    </div>
  );
}
