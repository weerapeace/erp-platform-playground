/**
 * Vector Editor — ตัวคำนวณ "ขนาดภาพ" ในหน้าต่างส่งออก (แบบ Image Size ของ Photoshop) · 2026-12-10
 *   กว้าง × สูง + หน่วย px / มม. / ซม. / นิ้ว · ล็อกสัดส่วน · ความละเอียด dpi · ปุ่มด่วน (1x · 300 dpi · ด้านยาว 1000 px)
 *   แกนกลาง = ขนาดจริงที่จะออก (มม.) + dpi → พิกเซล = มม. ÷ 25.4 × dpi · แก้ dpi = มม. คงเดิม พิกเซลเปลี่ยนตาม
 *   ฟังก์ชันล้วน (ไม่แตะ DOM) — ใช้ที่ components/vector-editor/export-dialog.tsx · เทสต์ lib/__tests__/vector-export-size.test.ts
 */
import { MM_PER } from "./units";

export type SizeUnit = "px" | "mm" | "cm" | "in";
export const SIZE_UNITS: { key: SizeUnit; label: string }[] = [
  { key: "px", label: "px" }, { key: "mm", label: "มม." }, { key: "cm", label: "ซม." }, { key: "in", label: "นิ้ว" },
];
// มม./ซม./นิ้ว ใช้ตัวแปลงหน่วยตัวเดียวของตัวแก้ไข (lib/vector-editor/units) · px ที่นี่ = พิกเซลของไฟล์ที่ออก (ตาม dpi) ไม่ใช่ px บนจอ
const MM_OF: Record<Exclude<SizeUnit, "px">, number> = { mm: MM_PER.mm, cm: MM_PER.cm, in: MM_PER.in };

/** ปุ่มด่วนตามด้านยาว (px) */
export const LONG_SIDE_PRESETS = [500, 1000, 2000] as const;
/** เตือน: ด้านยาวเกินนี้ = แดง (ยังกดได้) */
export const SIZE_WARN_BIG = 10000;
/** เตือน: ด้านยาวต่ำกว่านี้ = เหลือง */
export const SIZE_WARN_SMALL = 300;
/** ขีดจำกัดจริงของ canvas ในเบราว์เซอร์ (Chrome/Edge 16384 ต่อด้าน · Safari ราว 16.7 ล้านพิกเซล) — เกิน = ห้ามกด */
export const CANVAS_MAX_SIDE = 16384;
export const CANVAS_MAX_PIXELS = 16384 * 16384 / 2;

export const pxFromMm = (mm: number, dpi: number): number => (mm / 25.4) * dpi;
export const mmFromPx = (px: number, dpi: number): number => (px / dpi) * 25.4;

/** มม. → ตัวเลขที่โชว์ในช่องตามหน่วย (px ปัดเป็นจำนวนเต็ม · อื่น ๆ ทศนิยม 2 ตำแหน่ง) */
export function toUnit(mm: number, unit: SizeUnit, dpi: number): number {
  if (unit === "px") return Math.max(1, Math.round(pxFromMm(mm, dpi)));
  return Math.round((mm / MM_OF[unit]) * 100) / 100;
}
/** ตัวเลขในช่อง → มม. */
export function fromUnit(v: number, unit: SizeUnit, dpi: number): number {
  return unit === "px" ? mmFromPx(v, dpi) : v * MM_OF[unit];
}

/** ล็อกสัดส่วน: แก้ด้านหนึ่ง อีกด้านคิดตามสัดส่วนของชิ้นงาน (aspect = กว้าง ÷ สูง) */
export function lockedPair(side: "w" | "h", mm: number, aspect: number): { wMm: number; hMm: number } {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  return side === "w" ? { wMm: mm, hMm: mm / a } : { wMm: mm * a, hMm: mm };
}

/** ปุ่มด่วนตามด้านยาว: ด้านที่ยาวกว่าเป็น longPx พอดี อีกด้านตามสัดส่วน (ที่ dpi เดิม) */
export function longSideSize(realWMm: number, realHMm: number, dpi: number, longPx: number): { wMm: number; hMm: number } {
  const long = Math.max(realWMm, realHMm) || 1;
  const k = mmFromPx(longPx, dpi) / long;
  return { wMm: realWMm * k, hMm: realHMm * k };
}

/** ขนาดพิกเซลที่จะออก */
export function outputPx(wMm: number, hMm: number, dpi: number): { w: number; h: number } {
  return { w: Math.max(1, Math.round(pxFromMm(wMm, dpi))), h: Math.max(1, Math.round(pxFromMm(hMm, dpi))) };
}

/** dpi เทียบเท่าที่ขนาดจริงของชิ้นงาน (ใช้ทั้งบรรทัดสรุปและชื่อไฟล์) */
export function effectiveDpi(px: number, realMm: number): number {
  return realMm > 0 ? Math.round(px / (realMm / 25.4)) : 0;
}

/** ขนาดไฟล์โดยประมาณ (ไบต์) — PNG/JPG ของงานกราฟิก (ค่าเฉลี่ยคร่าว ๆ · รูปถ่ายเยอะจะใหญ่กว่านี้) */
export function estimateBytes(w: number, h: number, format: "png" | "jpg"): number {
  const px = w * h;
  return Math.round(format === "jpg" ? px * 0.25 + 2000 : px * 0.8 + 1000);
}
export function formatBytes(b: number): string {
  if (b < 1024 * 1024) return `~${Math.max(1, Math.round(b / 1024)).toLocaleString()} KB`;
  return `~${(b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export type SizeWarn = { level: "block" | "big" | "small"; text: string } | null;
/** เตือนเป็นภาษาคนตามขนาดพิกเซล */
export function sizeWarning(w: number, h: number): SizeWarn {
  const long = Math.max(w, h);
  if (long > CANVAS_MAX_SIDE || w * h > CANVAS_MAX_PIXELS)
    return { level: "block", text: `ใหญ่เกินที่เบราว์เซอร์ทำได้ (ด้านยาวไม่เกิน ${CANVAS_MAX_SIDE.toLocaleString()} px) — ลดขนาดหรือ dpi ก่อน` };
  if (long > SIZE_WARN_BIG) return { level: "big", text: "ใหญ่เกิน เบราว์เซอร์อาจทำไม่ไหว ลองลดขนาด" };
  if (long < SIZE_WARN_SMALL) return { level: "small", text: "เล็กมาก ภาพอาจแตก" };
  return null;
}

/** ค่าที่จำต่อผู้ใช้ (useUserPref vector_export_last.size) */
export type SizePref = { unit: SizeUnit; lock: boolean; preset: string | null };
export const SIZE_PREF_DEFAULT: SizePref = { unit: "cm", lock: true, preset: "dpi:300" };
export function parseSizePref(v: unknown): SizePref {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SizePref>;
  return {
    unit: SIZE_UNITS.some((u) => u.key === o.unit) ? (o.unit as SizeUnit) : "cm",   // ค่าเริ่ม = ซม. (2026-12-11) · คนที่เคยเลือก px ไว้ยังได้ px
    lock: o.lock !== false,
    preset: typeof o.preset === "string" && /^(dpi|long):\d+$/.test(o.preset) ? o.preset : o.preset === null ? null : "dpi:300",
  };
}
