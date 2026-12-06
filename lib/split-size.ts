/**
 * ✂️ ตัวแยกชิ้น — ตั้งขนาด PNG ก่อนบันทึก (px · ซม. ที่ DPI · % ของขนาดจริง) คงสัดส่วนเสมอ (กำหนด "ด้านยาว")
 *   ล้วนตรรกะ มีเทสต์ (lib/__tests__/split-size.test.ts) · ใช้ที่ components/vector-splitter
 *   หมายเหตุ: ตัวย่อรูปในคลัง (รอบ 2 "ย่อไซส์") เป็นอีกงาน — ย่อรูปที่มีอยู่แล้ว ส่วนตัวนี้ "วาดใหม่จากเวกเตอร์" ตามขนาดที่ตั้ง (คมกว่า)
 */
export type SizeUnit = "px" | "cm" | "pct";
export type SplitSizeSpec = { unit: SizeUnit; value: number; dpi: number };
export type SizePreset = { id: string; label: string; spec: SplitSizeSpec; custom?: boolean };

export const DPI_OPTIONS = [72, 150, 200, 300, 600] as const;
export const MAX_PIECE_PX = 6000;

/** แบบตั้งต้น (ขนาดพิมพ์ที่ใช้บ่อย + เว็บ) */
export const SIZE_PRESETS: SizePreset[] = [
  { id: "logo5", label: "โลโก้ 5 ซม.", spec: { unit: "cm", value: 5, dpi: 300 } },
  { id: "sticker10", label: "สติกเกอร์ 10 ซม.", spec: { unit: "cm", value: 10, dpi: 300 } },
  { id: "a5", label: "A5 (21 ซม.)", spec: { unit: "cm", value: 21, dpi: 300 } },
  { id: "a4", label: "A4 (29.7 ซม.)", spec: { unit: "cm", value: 29.7, dpi: 300 } },
  { id: "web1024", label: "เว็บ 1024", spec: { unit: "px", value: 1024, dpi: 72 } },
  { id: "web2048", label: "ใหญ่ 2048", spec: { unit: "px", value: 2048, dpi: 72 } },
  { id: "actual", label: "เท่าจริง", spec: { unit: "pct", value: 100, dpi: 300 } },
];
export const DEFAULT_SIZE: SplitSizeSpec = { unit: "px", value: 1024, dpi: 300 };

/** ด้านยาวของ PNG (px) ที่จะได้ · boxLongUnits = ด้านยาวของชิ้นในหน่วยไฟล์ · unitsPerInch = หน่วยไฟล์ต่อนิ้ว (PDF = 72) */
export function targetLongPx(spec: SplitSizeSpec, boxLongUnits: number, unitsPerInch = 72): number {
  const v = Number.isFinite(spec.value) && spec.value > 0 ? spec.value : 0;
  const dpi = spec.dpi > 0 ? spec.dpi : 300;
  let px: number;
  if (spec.unit === "px") px = v;
  else if (spec.unit === "cm") px = (v / 2.54) * dpi;
  else px = ((boxLongUnits / (unitsPerInch || 72)) * dpi * v) / 100;
  return Math.max(16, Math.min(MAX_PIECE_PX, Math.round(px || 1024)));
}

/** สเกลที่ใช้วาด (px ต่อหน่วยไฟล์) */
export function pieceScale(spec: SplitSizeSpec, box: { w: number; h: number }, unitsPerInch = 72): number {
  const long = Math.max(box.w, box.h) || 1;
  return targetLongPx(spec, long, unitsPerInch) / long;
}

/** ข้อความสั้นบอกขนาด เช่น "10 ซม. @300 DPI ≈ 1181 px" */
export function sizeLabel(spec: SplitSizeSpec): string {
  if (spec.unit === "px") return `${Math.round(spec.value)} px`;
  if (spec.unit === "cm") return `${spec.value} ซม. @${spec.dpi} DPI ≈ ${Math.round((spec.value / 2.54) * spec.dpi)} px`;
  return `${spec.value}% ของขนาดจริง @${spec.dpi} DPI`;
}

/** แปลงค่าตอนสลับหน่วย ให้ขนาดเท่าเดิมโดยประมาณ (อิงชิ้นแรก) */
export function convertSpec(spec: SplitSizeSpec, to: SizeUnit, boxLongUnits: number, unitsPerInch = 72): SplitSizeSpec {
  if (spec.unit === to) return spec;
  const px = targetLongPx(spec, boxLongUnits, unitsPerInch);
  const nativePx = (boxLongUnits / (unitsPerInch || 72)) * spec.dpi;
  const value = to === "px" ? px : to === "cm" ? Math.round(((px / spec.dpi) * 2.54) * 10) / 10 : Math.max(1, Math.round((px / (nativePx || 1)) * 100));
  return { ...spec, unit: to, value };
}

export function isValidSpec(x: unknown): x is SplitSizeSpec {
  const s = x as SplitSizeSpec;
  return !!s && (s.unit === "px" || s.unit === "cm" || s.unit === "pct") && Number.isFinite(s.value) && s.value > 0 && Number.isFinite(s.dpi) && s.dpi > 0;
}
