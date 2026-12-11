/**
 * Vector Editor — ตัวช่วยหน้าต่างส่งออก (รอบออกแบบใหม่ 2026-12-11 · แบบ A)
 *   ระดับความละเอียด (PPI) · ความคมของรูปที่ฝังในงาน · สูตรส่งออก (สำเร็จรูป + ของผู้ใช้) · ประมาณขนาด JPG ตามคุณภาพ
 *   ฟังก์ชันล้วน (ไม่แตะ DOM) — ใช้ที่ components/vector-editor/export-dialog.tsx · เทสต์ lib/__tests__/vector-export-plan.test.ts
 *   ขนาด/หน่วย ใช้ lib/vector-editor/export-size + units (ไม่มีตัวแปลงหน่วยตัวที่ 2)
 */
import type { ExportFormat } from "./export";

export const PPI_MIN = 36;
export const PPI_MAX = 1200;
/** ปุ่มความละเอียด 4 ระดับ */
export const PPI_LEVELS: { ppi: number; th: string; en: string }[] = [
  { ppi: 72, th: "ร่าง", en: "Draft" },
  { ppi: 150, th: "เว็บ/แชต", en: "Web/chat" },
  { ppi: 300, th: "พิมพ์", en: "Print" },
  { ppi: 600, th: "คมพิเศษ", en: "Extra sharp" },
];
export const clampPpi = (v: number): number => Math.min(PPI_MAX, Math.max(PPI_MIN, Math.round(v)));

/* ───────── ความคมของรูปที่ฝัง ───────── */

export type Sharpness = "sharp" | "ok" | "pixelated";
/** รูปที่ฝังในงาน: พิกเซลจริงของต้นฉบับ + ขนาดที่วางในงาน (มม. ที่ขนาดชิ้นงานจริง) */
export type PlacedImage = { id: string; vid?: string; name: string; pxW: number; pxH: number; wMm: number; hMm: number };
export type ImageCheck = PlacedImage & { outWMm: number; outHMm: number; effPpi: number; needW: number; needH: number; ratio: number; level: Sharpness };

/** รูปได้ PPI จริงเท่าไหร่ / ควรได้ ≥ เท่าไหร่ → ระดับ (คม ≥ 90% · พอใช้ ≥ 60% · แตก < 60%) */
export const sharpnessOf = (ratio: number): Sharpness => (ratio >= 0.9 ? "sharp" : ratio >= 0.6 ? "ok" : "pixelated");

/** เช็กรูปเดียว: scale = ขนาดที่ส่งออก ÷ ขนาดชิ้นงานจริง (ขยายตอนส่งออก = รูปต้องมีพิกเซลมากขึ้น) */
export function checkImage(img: PlacedImage, scale: number, ppi: number): ImageCheck {
  const k = scale > 0 && Number.isFinite(scale) ? scale : 1;
  const outWMm = img.wMm * k, outHMm = img.hMm * k;
  const needW = Math.max(1, Math.round((outWMm / 25.4) * ppi)), needH = Math.max(1, Math.round((outHMm / 25.4) * ppi));
  const effPpi = outWMm > 0 ? Math.round(img.pxW / (outWMm / 25.4)) : 0;
  const ratio = ppi > 0 ? effPpi / ppi : 1;
  return { ...img, outWMm, outHMm, effPpi, needW, needH, ratio, level: sharpnessOf(ratio) };
}

/** ทั้งงาน: ระดับ = รูปที่แย่สุด · ไม่มีรูป = เวกเตอร์ล้วน คมทุกขนาด */
export function checkImages(imgs: PlacedImage[], scale: number, ppi: number): { list: ImageCheck[]; level: Sharpness; worst: ImageCheck | null } {
  const list = imgs.filter((i) => i.pxW > 0 && i.wMm > 0.5 && i.hMm > 0.5).map((i) => checkImage(i, scale, ppi)).sort((a, b) => a.ratio - b.ratio);
  const worst = list[0] ?? null;
  return { list, level: worst ? worst.level : "sharp", worst };
}

/* ───────── สูตรส่งออก ───────── */

export type ExportPreset = {
  id: string; name: string; nameEn?: string;
  format: ExportFormat; ppi: number; bg: "transparent" | "white";
  outlineStrokes?: boolean; outlineText?: boolean; jpgQuality?: number; margin?: number;
  /** สูตรสำเร็จรูป (ลบ/เปลี่ยนชื่อไม่ได้) */
  builtin?: boolean;
};
export const BUILTIN_PRESETS: ExportPreset[] = [
  { id: "print", name: "ส่งโรงพิมพ์", nameEn: "Print shop", format: "png", ppi: 300, bg: "transparent", builtin: true },
  { id: "web", name: "ลงเว็บ/แชต", nameEn: "Web/chat", format: "png", ppi: 150, bg: "transparent", builtin: true },
  { id: "client", name: "ส่งลูกค้าดู", nameEn: "Client proof", format: "pdf", ppi: 300, bg: "white", builtin: true },
  { id: "laser", name: "งานเลเซอร์", nameEn: "Laser cut", format: "svg", ppi: 300, bg: "transparent", outlineStrokes: true, outlineText: true, builtin: true },
];
export const PRESETS_PREF = "vector_export_presets";
const FORMATS: ExportFormat[] = ["png", "jpg", "svg", "pdf"];

/** อ่านสูตรของผู้ใช้ที่จำไว้ (ผิดรูป = ข้าม) */
export function parsePresets(v: unknown): ExportPreset[] {
  if (!Array.isArray(v)) return [];
  const out: ExportPreset[] = [];
  for (const x of v) {
    if (!x || typeof x !== "object") continue;
    const o = x as Partial<ExportPreset>;
    if (typeof o.id !== "string" || typeof o.name !== "string" || !o.name.trim() || !FORMATS.includes(o.format as ExportFormat)) continue;
    out.push({
      id: o.id, name: o.name.trim().slice(0, 40), format: o.format as ExportFormat,
      ppi: typeof o.ppi === "number" ? clampPpi(o.ppi) : 300, bg: o.bg === "white" ? "white" : "transparent",
      outlineStrokes: o.outlineStrokes === true, outlineText: o.outlineText !== false,
      jpgQuality: typeof o.jpgQuality === "number" ? Math.min(100, Math.max(60, Math.round(o.jpgQuality))) : undefined,
      margin: typeof o.margin === "number" && o.margin >= 0 && o.margin <= 50 ? o.margin : undefined,
    });
  }
  return out.slice(0, 20);
}
/** เพิ่มสูตร (ชื่อซ้ำ = ต่อท้าย 2, 3) */
export function addPreset(list: ExportPreset[], p: Omit<ExportPreset, "id" | "builtin">, id: string): ExportPreset[] {
  const taken = new Set([...list, ...BUILTIN_PRESETS].map((x) => x.name));
  let name = p.name.trim().slice(0, 40) || "สูตรของฉัน", n = 2;
  const base = name;
  while (taken.has(name)) name = `${base} ${n++}`;
  return [...list, { ...p, id, name }];
}
export const renamePreset = (list: ExportPreset[], id: string, name: string): ExportPreset[] =>
  name.trim() ? list.map((x) => (x.id === id ? { ...x, name: name.trim().slice(0, 40) } : x)) : list;
export const removePreset = (list: ExportPreset[], id: string): ExportPreset[] => list.filter((x) => x.id !== id);
/** สูตรไหนตรงกับค่าปัจจุบัน (ไว้ไฮไลต์ชิป) */
export function matchPreset(list: ExportPreset[], cur: { format: ExportFormat; ppi: number; bg: "transparent" | "white"; outlineStrokes: boolean }): string | null {
  const hit = list.find((p) => p.format === cur.format && (p.format === "svg" || p.ppi === cur.ppi)
    && (p.format !== "png" || p.bg === cur.bg) && (!(p.format === "svg" || p.format === "pdf") || !!p.outlineStrokes === cur.outlineStrokes));
  return hit?.id ?? null;
}

/* ───────── ขนาดไฟล์ JPG ตามคุณภาพ ───────── */

/** ไบต์ต่อพิกเซลของ JPG งานกราฟิก (คุณภาพ 92 ≈ 0.25 เท่ากับตัวประมาณเดิม) */
export function jpgBytesPerPx(quality: number): number {
  const q = Math.min(100, Math.max(60, quality)) / 100;
  return 0.06 + 0.19 * Math.pow((q - 0.6) / 0.32, 1.5);
}
export const estimateJpgBytes = (w: number, h: number, quality: number): number => Math.round(w * h * jpgBytesPerPx(quality) + 2000);
