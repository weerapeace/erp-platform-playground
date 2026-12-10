/**
 * Vector Editor — หน่วยวัดตัวเดียวทั้งตัวแก้ไข (2026-12-10 · เจ้าของเลือกแบบ A + ข้อเสนอ 1-5)
 *   หน่วยตำแหน่ง/ขนาด: มม. · ซม. · นิ้ว · pt · px — เลือกที่หัวหมวด "ตำแหน่ง · ขนาด · จัดชิด" ใช้ทั้งไฟล์
 *     (ช่องในแผง · ไม้บรรทัด · ป้ายขนาดตอนลาก · ระยะทำซ้ำ) · จำไว้กับไฟล์ (data-ve-unit บน <svg>) · ไฟล์ไม่มีค่า = มม.
 *   ความหนาเส้น = pt เสมอ (แบบ Illustrator) — แปลงแค่ตัวเลขที่โชว์ ค่าที่เก็บในไฟล์ไม่เปลี่ยน
 *   px = 96 ต่อนิ้ว (อัตราเดียวกับ SVG/CSS · ซูม 100% · นำเข้า PNG/JPG) — ห้ามมีอัตราที่สอง
 *   พิมพ์หน่วยลงช่องได้ ("3cm" "10มม." "2นิ้ว" "12pt") + คิดเลข ("30+5" "32.14/2") ผ่านตัวคิดเลขกลาง lib/calc-expression (ไม่ใช้ eval)
 */
import { evalExpression } from "@/lib/calc-expression";
import { tr } from "@/lib/lang";

export type DocUnit = "mm" | "cm" | "in" | "pt" | "px";
export const DOC_UNITS: DocUnit[] = ["mm", "cm", "in", "pt", "px"];
/** px ต่อนิ้ว — อัตราเดียวทั้งตัวแก้ไข */
export const PX_PER_IN = 96;
/** มม. ต่อ 1 หน่วย */
export const MM_PER: Record<DocUnit, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, px: 25.4 / PX_PER_IN };
/** ทศนิยมที่โชว์ (ตัดเลข 0 ท้าย) */
export const UNIT_DECIMALS: Record<DocUnit, number> = { mm: 2, cm: 3, in: 3, pt: 2, px: 1 };
/** ขั้นของลูกศร ↑↓ / ลูกกลิ้ง */
export const UNIT_STEP: Record<DocUnit, number> = { mm: 1, cm: 0.1, in: 0.05, pt: 1, px: 1 };
/** ชื่อแอตทริบิวต์บน <svg> ที่จำหน่วยของไฟล์ */
export const UNIT_ATTR = "data-ve-unit";
/** คีย์ค่าตั้งต่อคน (useUserPref) — หน่วยเริ่มต้นของไฟล์ใหม่ */
export const DEFAULT_UNIT_PREF = "vector_default_unit";

export const isDocUnit = (v: unknown): v is DocUnit => typeof v === "string" && (DOC_UNITS as string[]).includes(v);
/** หน่วยของไฟล์จากแอตทริบิวต์ (ไม่มี/ผิด = มม.) */
export const unitOf = (attr: string | null | undefined): DocUnit => (isDocUnit(attr) ? attr : "mm");

/** ป้ายหน่วย (ไทย/อังกฤษตามภาษาที่เลือก) */
export function unitLabel(u: DocUnit): string {
  return u === "mm" ? tr("มม.", "mm") : u === "cm" ? tr("ซม.", "cm") : u === "in" ? tr("นิ้ว", "in") : u;
}
/** ชื่อเต็มในเมนู */
export function unitName(u: DocUnit): string {
  return u === "mm" ? tr("มิลลิเมตร", "Millimeters") : u === "cm" ? tr("เซนติเมตร", "Centimeters") : u === "in" ? tr("นิ้ว", "Inches") : u === "pt" ? tr("พอยต์", "Points") : tr("พิกเซล", "Pixels");
}

const round = (v: number, d: number) => { const k = 10 ** d; return Math.round(v * k) / k + 0; };
/** มม. → ตัวเลขในหน่วย u (ปัดตามทศนิยมของหน่วย) */
export const toUnit = (mm: number, u: DocUnit): number => round(mm / MM_PER[u], UNIT_DECIMALS[u]);
/** ตัวเลขในหน่วย u → มม. */
export const fromUnit = (v: number, u: DocUnit): number => v * MM_PER[u];
/** ข้อความตัวเลข (ตัด 0 ท้าย) */
export const fmtUnit = (mm: number, u: DocUnit): string => String(toUnit(mm, u));
/** ข้อความพร้อมป้าย "12.5 มม." */
export const lenText = (mm: number, u: DocUnit): string => `${fmtUnit(mm, u)} ${unitLabel(u)}`;
/** ป้ายแบบสั้นบนผ้าใบ (ทศนิยมน้อยลงเมื่อเลขใหญ่) */
export function lenShort(mm: number, u: DocUnit): string {
  const v = mm / MM_PER[u], a = Math.abs(v), d = UNIT_DECIMALS[u];
  return String(round(v, a >= 100 ? 0 : a >= 10 ? Math.min(1, d) : d));
}

// ── พิมพ์หน่วย + คิดเลขในช่อง ──
const UNIT_WORDS: [RegExp, DocUnit][] = [
  [/^(mm|มม\.?|มิลลิเมตร|มิล)$/i, "mm"], [/^(cm|ซม\.?|เซนติเมตร|เซน|ซ\.ม\.?)$/i, "cm"],
  [/^(in|inch|inches|"|นิ้ว|น\.)$/i, "in"], [/^(pt|pts|point|points|พอยต์)$/i, "pt"], [/^(px|พิกเซล)$/i, "px"],
];
const unitWord = (w: string): DocUnit | null => UNIT_WORDS.find(([re]) => re.test(w))?.[1] ?? null;
/** ตัวเลข + หน่วยติดท้าย (ไทย/อังกฤษ) */
const NUM_UNIT = /(\d*\.?\d+)\s*(mm|cm|inches|inch|in|pts|pt|px|"|มิลลิเมตร|มม\.?|มิล|เซนติเมตร|ซม\.?|ซ\.ม\.?|เซน|นิ้ว|พอยต์|พิกเซล)/gi;

/**
 * ข้อความที่พิมพ์ → ตัวเลขในหน่วย target · พิมพ์ผิด = null
 *   "12" = 12 target · "3cm" / "3 ซม." → แปลง · "30+5" / "32.14/2" / "1in+2mm" → คิดเลข (ตัวคิดเลขกลาง ไม่ใช้ eval)
 */
export function parseUnitInput(text: string, target: DocUnit): number | null {
  let s = String(text ?? "").trim().replace(/,/g, ".");
  if (!s || s.length > 200) return null;
  let bad = false;
  s = s.replace(NUM_UNIT, (_m, n: string, w: string) => {
    const u = unitWord(w.trim());
    if (!u) { bad = true; return ""; }
    return String((Number(n) * MM_PER[u]) / MM_PER[target]);
  });
  if (bad) return null;
  // ตัวอักษรที่เหลือ (หน่วยแปลก ๆ / ข้อความ) = ปฏิเสธ · x/X ในตัวคิดเลขกลาง = คูณ จึงยอมเฉพาะ x ระหว่างตัวเลข
  if (/[^\d.+\-*/()×÷\sxX]/.test(s) || /[xX](?!\s*[\d(])/.test(s)) return null;
  const v = evalExpression(s);
  return v == null || !Number.isFinite(v) ? null : v;
}
/** ข้อความแจ้งเมื่อพิมพ์ผิด */
export const unitInputError = (): string => tr("อ่านค่าไม่ได้ — พิมพ์ตัวเลข เช่น 12, 3cm, 30+5", "Can't read that — type a number like 12, 3cm or 30+5");
