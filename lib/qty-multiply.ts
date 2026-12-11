/**
 * ตัวคูณจำนวน (pure · ใช้กับ components/qty-stepper)
 *   ชุดปุ่มคูณของทีมเก็บที่ ui_config qty_multipliers (เช่น [2, 3, 4]) · ปุ่มหาร = ÷ ตัวเดียวกัน
 */
export const QTY_MULT_KEY = "qty_multipliers";
export const DEFAULT_MULTS = [2, 3, 4];
const r4 = (n: number) => Math.round(n * 10000) / 10000;

export function cleanMults(v: unknown): number[] {
  const arr = Array.isArray(v) ? v : Array.isArray((v as { list?: unknown })?.list) ? (v as { list: unknown[] }).list : null;
  if (!arr) return DEFAULT_MULTS;
  const out = [...new Set(arr.map(Number).filter((n) => isFinite(n) && n > 1 && n <= 1000).map(r4))].sort((a, b) => a - b).slice(0, 8);
  return out.length ? out : DEFAULT_MULTS;
}

/** พิมพ์ "2, 3, 4" → [2,3,4] (ตัดค่าเสีย) */
export const parseMults = (text: string) => cleanMults(text.split(/[\s,]+/).filter(Boolean));

/** คูณ (k>1) / หาร (k<1 ส่งเป็น 1/k) — คืนจำนวนใหม่ + ตัวคูณสะสม */
export function applyMult(value: number, factor: number, k: number): { value: number; factor: number } {
  return { value: r4(value * k), factor: r4((factor || 1) * k) };
}

/** ป้ายตัวคูณ: ×2 · ÷2 · ว่างเมื่อ = 1 */
export function multLabel(factor: number): string {
  const f = r4(factor || 1);
  if (f === 1) return "";
  if (f > 1) return `×${f}`;
  const inv = r4(1 / f);
  return Number.isInteger(inv) ? `÷${inv}` : `×${f}`;
}
