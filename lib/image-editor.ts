/**
 * ตรรกะตัวแต่งรูปกลาง (ของกลาง · pure ไม่แตะ DOM) — ใช้คู่ components/image-editor (ImageEditor)
 *   - Geo / geoMatrix   แปลงรูป: หมุน 90 · กลับซ้าย-ขวา/บน-ล่าง · ยืดกว้าง/สูง · หมุนองศาอิสระ → เมทริกซ์ (a b c d e f แบบ canvas)
 *   - contentSize       ขนาด "รูปหลังแปลง" ที่ใช้จัดกรอบ (ซ่อนมุมที่หมุน = กรอบในสุดสัดส่วนเดิม)
 *   - editorLayout      กรอบผลลัพธ์ (สัดส่วน/ซูม/ขยับ ใช้ frameLayout เดิม · หรือกรอบอิสระ) + เมทริกซ์ วาดรูปต้นฉบับลงกรอบ
 *   - lineToAngle       ตั้งตรงด้วยการลากเส้น → มุมที่ต้องหมุนเพิ่ม
 *   - FILL_METHODS      รายการ "วิธีเติม" ของยางลบ — เพิ่มวิธีใหม่ (เช่น AI ในเบราว์เซอร์) ด้วย registerFillMethod
 *   - bakeFilterSvg     ค่าแต่งสี (PhotoLook ของ lib/photo-fx) → ฟิลเตอร์ SVG ล้วน ใช้ทั้งจอตัวอย่างและอบลงไฟล์ (ผลตรงกัน)
 * คู่มือ docs/image-editor.md
 */
import { frameLayout, inpaint, type AspectKey } from "@/lib/image-edit";
import { hasFx, renderPieces, resolveLook, type FxFields, type FxPiece, type PhotoLook } from "@/lib/photo-fx";

// ─── แปลงรูป ───
export interface Geo {
  /** หมุนตามเข็ม 90° กี่ครั้ง (0-3) */
  turns: number;
  flipX: boolean;
  flipY: boolean;
  /** หมุนองศาอิสระ (−45…45) */
  angle: number;
  /** ยืดกว้าง/สูง (1 = เดิม) */
  sx: number;
  sy: number;
}
export const GEO0: Geo = { turns: 0, flipX: false, flipY: false, angle: 0, sx: 1, sy: 1 };
export const ANGLE_MAX = 45;
export const STRETCH_MIN = 0.5, STRETCH_MAX = 1.5;
export const isGeo0 = (g: Geo) => !g.turns && !g.flipX && !g.flipY && !g.angle && g.sx === 1 && g.sy === 1;

/** เมทริกซ์ 2 มิติแบบ canvas: x' = a·x + c·y + e · y' = b·x + d·y + f */
export type Mat = [number, number, number, number, number, number];
export const IDENT: Mat = [1, 0, 0, 1, 0, 0];
/** m1 · m2 (ทำ m2 ก่อนแล้วค่อย m1) */
export function mul(m1: Mat, m2: Mat): Mat {
  const [a, b, c, d, e, f] = m1, [A, B, C, D, E, F] = m2;
  return [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
}
export function inv(m: Mat): Mat {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c || 1e-12;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}
export const apply = (m: Mat, p: { x: number; y: number }) => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });
const T = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
const S = (x: number, y: number): Mat => [x, 0, 0, y, 0, 0];
const R = (rad: number): Mat => { const c = Math.cos(rad), s = Math.sin(rad); return [c, s, -s, c, 0, 0]; };

/** ขนาดหลังหมุน 90 + ยืด (ก่อนหมุนองศา) */
export function baseSize(w: number, h: number, g: Geo) {
  const odd = g.turns % 2 === 1;
  return { w: (odd ? h : w) * g.sx, h: (odd ? w : h) * g.sy };
}

/** ขนาดใช้จัดกรอบ: กรอบนอกสุดของรูปที่หมุนแล้ว · hide = กรอบในสุดสัดส่วนเดิม (มุมที่หมุนไม่โผล่) */
export function contentSize(w: number, h: number, g: Geo, hide: boolean) {
  const b = baseSize(w, h, g);
  const rad = (g.angle * Math.PI) / 180, c = Math.abs(Math.cos(rad)), s = Math.abs(Math.sin(rad));
  if (hide) {
    const k = Math.min(b.w / (b.w * c + b.h * s), b.h / (b.w * s + b.h * c));
    return { w: b.w * k, h: b.h * k };
  }
  return { w: b.w * c + b.h * s, h: b.w * s + b.h * c };
}

/** เมทริกซ์: พิกัดรูปต้นฉบับ → พิกัดรอบจุดกึ่งกลาง (0,0) หลังแปลง (หน่วย px ต้นฉบับ) */
export function geoMatrix(w: number, h: number, g: Geo): Mat {
  const rad = (g.angle * Math.PI) / 180;
  let m = T(-w / 2, -h / 2);
  m = mul(R((((g.turns % 4) + 4) % 4) * Math.PI / 2), m);
  m = mul(S(g.flipX ? -1 : 1, g.flipY ? -1 : 1), m);
  m = mul(S(g.sx, g.sy), m);
  return mul(R(rad), m);
}

// ─── กรอบผลลัพธ์ ───
export type EditAspect = AspectKey | "free";
/** กรอบอิสระ (% ของรูปหลังแปลง 0-100) — แบบเดียวกับ ImageFreeCropModal */
export type Rect = { x: number; y: number; w: number; h: number };
export const FULL_RECT: Rect = { x: 0, y: 0, w: 100, h: 100 };

export interface EditorLayout {
  frameW: number; frameH: number;
  outW: number; outH: number;
  /** พิกัดรูปต้นฉบับ → พิกัดกรอบ (หน่วยเดียวกับ frameW) */
  m: Mat;
  /** ขนาด/ตำแหน่ง "รูปหลังแปลง" ในกรอบ (กรอบอิสระใช้วาดเส้นครอป) */
  cx: number; cy: number; cw: number; ch: number;
}

export function aspectNum(a: AspectKey, cw: number, ch: number): number {
  if (a === "1:1") return 1;
  if (a === "4:5") return 4 / 5;
  if (a === "3:4") return 3 / 4;
  return cw / Math.max(1e-6, ch);
}

/**
 * กรอบ + เมทริกซ์วาด · aspect "free" = ตัดตาม rect (ซูม/ขยับไม่ใช้) · อื่น ๆ = frameLayout เดิม (ซูม < 1 เกินขอบ = เติมสี)
 * lockAspect = บังคับสัดส่วน (ผู้เรียกกำหนด เช่น บล็อกรูปหน้าเว็บ)
 */
export function editorLayout(o: {
  imgW: number; imgH: number; geo: Geo; hide: boolean; aspect: EditAspect; lockAspect?: number | null;
  zoom: number; ox: number; oy: number; rect: Rect; maxSide: number;
}): EditorLayout {
  const cs = contentSize(o.imgW, o.imgH, o.geo, o.hide && !!o.geo.angle);
  const g = geoMatrix(o.imgW, o.imgH, o.geo);
  if (o.aspect === "free" && !o.lockAspect) {
    const r = o.rect;
    const fw = Math.max(1, (cs.w * r.w) / 100), fh = Math.max(1, (cs.h * r.h) / 100);
    const left = (cs.w * r.x) / 100, top = (cs.h * r.y) / 100;
    // กึ่งกลางรูปหลังแปลง อยู่ที่ (cs.w/2 − left, cs.h/2 − top) ของกรอบ
    const m = mul(T(cs.w / 2 - left, cs.h / 2 - top), g);
    const k = Math.min(1, o.maxSide / Math.max(fw, fh));
    return { frameW: fw, frameH: fh, outW: Math.max(1, Math.round(fw * k)), outH: Math.max(1, Math.round(fh * k)), m, cx: -left, cy: -top, cw: cs.w, ch: cs.h };
  }
  const a = o.lockAspect && o.lockAspect > 0 ? o.lockAspect : aspectNum(o.aspect === "free" ? "orig" : o.aspect, cs.w, cs.h);
  const L = frameLayout({ imgW: cs.w, imgH: cs.h, aspect: a, zoom: o.zoom, ox: o.ox, oy: o.oy, maxSide: o.maxSide });
  const z = L.drawW / cs.w;
  const m = mul(T(L.drawX + L.drawW / 2, L.drawY + L.drawH / 2), mul(S(z, z), g));
  return { frameW: L.frameW, frameH: L.frameH, outW: L.outW, outH: L.outH, m, cx: L.drawX, cy: L.drawY, cw: L.drawW, ch: L.drawH };
}

/** ตั้งตรงด้วยเส้น: เส้นที่ลาก (พิกัดจอ) ควรเป็นแนวนอนหรือแนวตั้ง (ใกล้อันไหนใช้อันนั้น) → องศาที่ต้องหมุนเพิ่ม */
export function lineToAngle(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const deg = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const target = Math.round(deg / 90) * 90;
  return Math.round((target - deg) * 10) / 10;
}
export const clampAngle = (v: number) => Math.max(-ANGLE_MAX, Math.min(ANGLE_MAX, Math.round(v * 10) / 10));

// ─── วิธีเติมของยางลบ (เพิ่มได้) ───
export interface FillMethod {
  key: string;
  th: string; en: string;
  hintTh: string; hintEn: string;
  /** ใช้ได้ในเครื่องนี้ไหม (เช่น AI ต้องมี WebGPU) · ไม่ใส่ = ได้เสมอ */
  available?: () => boolean;
  /** ขอบรอบส่วนที่ลบที่ส่งให้ (เท่าของด้านยาวส่วนที่ลบ) — AI ต้องเห็นของรอบข้าง · ไม่ใส่ = ขอบนิดเดียว */
  context?: number;
  /** เติมพิกเซลที่ mask=1 ใน data (RGBA ของกรอบย่อย) แก้ในที่ · progress = บอกความคืบหน้า (โหลดโมเดล/กำลังคิด) */
  run: (data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, progress?: (p: FillProgress) => void) => void | Promise<void>;
}
/** ความคืบหน้าของวิธีเติม (ข้อความ 2 ภาษา + % ถ้ารู้) */
export type FillProgress = { th: string; en: string; pct?: number };
/** กรอบที่ส่งให้วิธีเติม: ส่วนที่ลบ + ขอบ (context × ด้านยาว) ไม่เกินรูป */
export function fillBox(b: { x: number; y: number; w: number; h: number }, imgW: number, imgH: number, context = 0, pad = 6) {
  const side = context > 0 ? Math.max(256, Math.round(Math.max(b.w, b.h) * context) + 64) : 0;
  const w = Math.min(imgW, Math.max(b.w + pad * 2, side)), h = Math.min(imgH, Math.max(b.h + pad * 2, side));
  const x = Math.round(Math.max(0, Math.min(imgW - w, b.x + b.w / 2 - w / 2))), y = Math.round(Math.max(0, Math.min(imgH - h, b.y + b.h / 2 - h / 2)));
  return { x, y, w: Math.round(w), h: Math.round(h) };
}
const methods: FillMethod[] = [{
  key: "smooth", th: "เกลี่ยจากรอบข้าง", en: "Blend from surroundings",
  hintTh: "ฟรี · ทำในเครื่อง · ดีบนพื้นเรียบ/ไล่สี · พื้นลายผ้า/ไม้จะเห็นรอย", hintEn: "Free · on this device · best on plain backgrounds",
  run: (d, w, h, m) => { inpaint(d, w, h, m); },
}];
const subs = new Set<() => void>();
/** เพิ่ม/แทนวิธีเติม (key ซ้ำ = แทน) — งาน AI ในเบราว์เซอร์มาเสียบที่นี่ */
export function registerFillMethod(m: FillMethod) {
  const i = methods.findIndex((x) => x.key === m.key);
  if (i >= 0) methods[i] = m; else methods.push(m);
  snapshot = methods.slice();
  subs.forEach((f) => f());
}
let snapshot: FillMethod[] = methods.slice();
export const fillMethods = () => snapshot;
export function subscribeFillMethods(f: () => void) { subs.add(f); return () => { subs.delete(f); }; }

// ─── แต่งสี → ฟิลเตอร์ SVG ───
/** หน่วย "มม." ของค่าแต่ง (เบลอ/เงา) = ความกว้างรูป ÷ 100 */
export const lookPxPerMm = (widthPx: number) => Math.max(0.01, widthPx / 100);
/** ค่าแต่งทั้งก้อน (ชั้นหลัก + ชิ้นซ้อน) → <filter> SVG ล้วน (ไม่ใช้ CSS filter → อบลงไฟล์ได้ผลเดียวกับจอ) · ไม่มีค่าแต่ง = null */
/** sizePx = ขนาดรูปที่วาด (px) — ส่งมา = ใช้มาสก์ของชิ้นปรับ (ข้อ 9 · ปรับเฉพาะส่วน) · มาสก์ต้องเป็น data URL (อบลงไฟล์ผ่าน SVG โหลดลิงก์นอกไม่ได้) */
export function bakeFilterSvg(look: PhotoLook | undefined, uid: string, widthPx: number, sizePx?: { w: number; h: number }): { defs: string; filter: string } | null {
  if (!look) return null;
  // เงา/เรือง/โหมดผสม/กลับด้าน = ค่าของชิ้นบนแผ่นงาน ไม่ใช่ของไฟล์รูป (กลับด้านใช้แท็บแปลงรูป)
  const { shadow: _s, glow: _g, blend: _b, flipY: _f, ...main } = resolveLook(look);
  const pieces: FxPiece[] = [];
  if (hasFx(main)) pieces.push({ id: "main", kind: "hueSat", fx: main });
  for (const pc of look.pieces ?? []) {
    if (pc.hidden) continue;
    const { shadow: _ps, glow: _pg, blend: _pb, flipY: _pf, ...fx } = pc.fx;
    const mask = sizePx && pc.mask && isDataMask(pc.mask.src) ? pc.mask : undefined;
    if (hasFx(fx)) pieces.push({ ...pc, fx, mask });
  }
  if (!pieces.length) return null;
  const r = renderPieces(pieces, uid, lookPxPerMm(widthPx), sizePx ? { sizePx, maskHref: (m) => (isDataMask(m.src) ? m.src : null) } : {});
  return r.filter ? { defs: r.defs, filter: r.filter } : null;
}

/** มาสก์ชิ้นปรับในตัวแต่งรูป = รูป PNG ในตัว (data URL) ไม่อัปโหลด · ลิงก์อื่น (r2:) = ของแผ่นงานการ์ด ใช้ที่นี่ไม่ได้ */
export const isDataMask = (s: string | undefined) => !!s && s.startsWith("data:image/");

// ─── แต่งหลายรูป: ใช้ค่ากับรูปอื่น (ข้อ 3 · เจ้าของเลือก 2026-12-17) ───
/** ส่วนที่คัดลอกไปรูปอื่น · ยางลบ/โคลน/ลบพื้น ไม่คัดลอก (เป็นพิกเซลของรูปนั้น) */
export type CopyParts = { crop: boolean; light: boolean; color: boolean };
export const COPY_ALL: CopyParts = { crop: true, light: true, color: true };
export const isCopyParts = (v: unknown): CopyParts | null => {
  const o = v as Partial<CopyParts> | null;
  return o && typeof o === "object" && typeof o.crop === "boolean" && typeof o.light === "boolean" && typeof o.color === "boolean" ? { crop: o.crop, light: o.light, color: o.color } : null;
};
/** ช่องแสง (ที่เหลือในค่าแต่ง = สี) */
export const LIGHT_KEYS = ["light", "bright", "contrast", "curve", "levels"] as const;
/** เอาค่าแต่งของรูปต้นทางทับรูปปลายทาง เฉพาะส่วนที่เลือก (แสง / สี+ชุดสำเร็จ+ชิ้นปรับ) · ชิ้นปรับไม่เอามาสก์ (มาสก์ตรงกรอบของรูปต้นทาง) */
export function mergeLook(dst: PhotoLook | undefined, src: PhotoLook | undefined, p: { light: boolean; color: boolean }): PhotoLook | undefined {
  if (!p.light && !p.color) return dst;
  const d: PhotoLook = { ...(dst ?? {}) }, s = src ?? {};
  const adj: Record<string, unknown> = { ...(d.adj ?? {}) }, sAdj = (s.adj ?? {}) as Record<string, unknown>;
  const light = (k: string) => (LIGHT_KEYS as readonly string[]).includes(k);
  for (const k of new Set([...Object.keys(adj), ...Object.keys(sAdj)])) {
    if (light(k) ? !p.light : !p.color) continue;
    if (sAdj[k] === undefined) delete adj[k]; else adj[k] = sAdj[k];
  }
  if (Object.keys(adj).length) d.adj = adj as FxFields; else delete d.adj;
  if (p.color) {
    if (s.preset) d.preset = s.preset; else delete d.preset;
    if (s.amt != null) d.amt = s.amt; else delete d.amt;
    const pcs = (s.pieces ?? []).map(({ mask: _m, ...pc }) => { void _m; return pc; });
    if (pcs.length) d.pieces = pcs; else delete d.pieces;
  }
  return Object.keys(d).length ? d : undefined;
}

// ─── ตั้งขนาด/คุณภาพไฟล์ตอนบันทึก (เจ้าของเลือกข้อ 2 · 2026-12-16) ───
export type ExportType = "image/jpeg" | "image/png" | "image/webp";
export type ExportPreset = "orig" | "shopee" | "ig" | "web" | "custom";
/** ค่าที่จำต่อคน · type "auto" = ตามไฟล์เดิม (png → png · อื่น ๆ → jpg) · width 0 = ไม่ย่อ · maxMB 0 = ไม่จำกัด */
export type ExportCfg = { preset: ExportPreset; width: number; type: ExportType | "auto"; quality: number; maxMB: number };
export const EXPORT0: ExportCfg = { preset: "orig", width: 0, type: "auto", quality: 0.92, maxMB: 0 };
/** ชุดสำเร็จรูป: ด้านยาว (px) · ชนิดไฟล์ · คุณภาพ · square = บังคับสัดส่วน 1:1 */
export const EXPORT_PRESETS: { key: ExportPreset; th: string; en: string; long: number; type: ExportType | "auto"; quality: number; maxMB: number; square?: boolean }[] = [
  { key: "orig", th: "ตามรูป", en: "As is", long: 0, type: "auto", quality: 0.92, maxMB: 0 },
  { key: "shopee", th: "Shopee 1:1", en: "Shopee 1:1", long: 1024, type: "image/jpeg", quality: 0.9, maxMB: 2, square: true },
  { key: "ig", th: "IG 1080", en: "IG 1080", long: 1080, type: "image/jpeg", quality: 0.9, maxMB: 0 },
  { key: "web", th: "เว็บ", en: "Web", long: 1600, type: "image/webp", quality: 0.85, maxMB: 0.5 },
];
export function isExportCfg(v: unknown): ExportCfg | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<ExportCfg>;
  const preset = (["orig", "shopee", "ig", "web", "custom"] as const).includes(o.preset as ExportPreset) ? (o.preset as ExportPreset) : "orig";
  const type = (["auto", "image/jpeg", "image/png", "image/webp"] as const).includes(o.type as ExportType) ? (o.type as ExportCfg["type"]) : "auto";
  const num = (x: unknown, lo: number, hi: number, d: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d);
  return { preset, type, width: Math.round(num(o.width, 0, 8000, 0)), quality: num(o.quality, 0.4, 1, 0.92), maxMB: num(o.maxMB, 0, 50, 0) };
}
/** ขนาดไฟล์ผลลัพธ์จากขนาดรูปที่แต่งแล้ว: width = ด้านยาวสุด (ไม่ขยายเกินรูปจริง) */
export function exportSize(w: number, h: number, long: number): { w: number; h: number } {
  if (!(long > 0) || Math.max(w, h) <= long) return { w, h };
  const k = long / Math.max(w, h);
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}
/**
 * เข้ารหัสให้ไม่เกิน maxBytes: ลดคุณภาพทีละขั้น (jpg/webp ถึง 0.5) แล้วค่อยย่อรูปทีละ 15% (สูงสุด 8 ครั้ง)
 * encode(q, scale) = ไฟล์ที่คุณภาพ q ขนาด scale × เดิม · คืนไฟล์ + ขั้นที่ใช้ · ทำไม่ได้ = ไฟล์เล็กสุดที่ได้ + fit:false
 */
export async function encodeUnder(encode: (q: number, scale: number) => Promise<Blob>, opt: { quality: number; maxBytes: number; lossy: boolean }): Promise<{ blob: Blob; q: number; scale: number; fit: boolean }> {
  let q = opt.quality, scale = 1;
  let blob = await encode(q, scale);
  if (!(opt.maxBytes > 0) || blob.size <= opt.maxBytes) return { blob, q, scale, fit: true };
  if (opt.lossy) {
    while (q > 0.5 + 1e-6) {
      q = Math.max(0.5, Math.round((q - 0.08) * 100) / 100);
      blob = await encode(q, scale);
      if (blob.size <= opt.maxBytes) return { blob, q, scale, fit: true };
    }
  }
  for (let i = 0; i < 8; i++) {
    scale = Math.round(scale * 0.85 * 1000) / 1000;
    blob = await encode(q, scale);
    if (blob.size <= opt.maxBytes) return { blob, q, scale, fit: true };
  }
  return { blob, q, scale, fit: false };
}

// ── แปรงโคลน (ข้อ 6) ──
export type CloneMode = "copy" | "blend";
export const isCloneMode = (v: unknown): CloneMode | null => (v === "copy" || v === "blend" ? v : null);

/** เบลอแบบกล่อง (ผลรวม · ขอบนอก = 0) · ใช้คู่กับน้ำหนัก แล้วหารกันเอง */
function boxSum(a: Float32Array, w: number, h: number, r: number): Float32Array {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let y = 0; y < h; y++) {
    let s = 0;
    const row = y * w;
    for (let x = -r; x < w + r; x++) {
      if (x + r < w) s += a[row + x + r];
      if (x - r - 1 >= 0) s -= a[row + x - r - 1];
      if (x >= 0 && x < w) t[row + x] = s;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let y = -r; y < h + r; y++) {
      if (y + r < h) s += t[(y + r) * w + x];
      if (y - r - 1 >= 0) s -= t[(y - r - 1) * w + x];
      if (y >= 0 && y < h) o[y * w + x] = s;
    }
  }
  return o;
}

/**
 * แปรงโคลน: คัดลอกพิกเซลจากจุดต้นแบบ (x+dx, y+dy) มาวางในส่วนที่ระบาย (mask 0..1 ขอบนุ่มได้)
 * · "copy" = คัดลอกตรง ๆ · "blend" = คัดลอกลาย แต่ปรับสี/แสงให้เข้ากับพื้นรอบ ๆ จุดที่วาง (แบบ healing)
 * แก้ data ในที่ · อ่านจากสำเนาก่อนแก้ (ไม่คัดลอกของที่เพิ่งวาง) · r = รัศมีที่ใช้ดูสีรอบ ๆ (≈ ขนาดแปรง)
 */
export function cloneStamp(data: Uint8ClampedArray, w: number, h: number, mask: Float32Array, dx: number, dy: number, mode: CloneMode, r = 8) {
  const n = w * h, orig = new Uint8ClampedArray(data);
  dx = Math.round(dx); dy = Math.round(dy);
  const srcAt = (i: number) => { const x = (i % w) + dx, y = ((i / w) | 0) + dy; return x < 0 || y < 0 || x >= w || y >= h ? -1 : y * w + x; };
  let diff: Float32Array[] | null = null;
  if (mode === "blend") {
    // ส่วนต่างสี (จุดวาง − ต้นแบบ) วัดจากพื้นรอบ ๆ ที่ไม่ได้ระบาย แล้วเกลี่ยเข้าไปข้างใน
    const wt = new Float32Array(n);
    for (let i = 0; i < n; i++) wt[i] = mask[i] > 0.01 || srcAt(i) < 0 ? 0 : 1;
    const den = boxSum(boxSum(wt, w, h, r), w, h, r);
    diff = [0, 1, 2].map((c) => {
      const e = new Float32Array(n);
      for (let i = 0; i < n; i++) { const s = srcAt(i); if (wt[i]) e[i] = orig[i * 4 + c] - orig[s * 4 + c]; }
      const num = boxSum(boxSum(e, w, h, r), w, h, r);
      for (let i = 0; i < n; i++) num[i] = den[i] > 1e-3 ? num[i] / den[i] : 0;
      return num;
    });
  }
  for (let i = 0; i < n; i++) {
    const a = mask[i];
    if (a <= 0) continue;
    const s = srcAt(i);
    if (s < 0) continue;
    for (let c = 0; c < 4; c++) {
      const v = orig[s * 4 + c] + (diff && c < 3 ? diff[c][i] : 0);
      data[i * 4 + c] = orig[i * 4 + c] * (1 - a) + v * a;
    }
  }
}

// ── ลบพื้นหลัง (ข้อ 1): แก้ขอบหน้ากาก ──
/**
 * หน้ากากตัวสินค้า (0..255) → ปรับขอบ · shrink 0..10 = ตัดขอบที่จาง ๆ ทิ้ง (ลบเงา/ขอบพื้นติดมา) · feather px = ขอบนุ่ม
 * คืนอาร์เรย์ใหม่ (ไม่แตะของเดิม)
 */
export function refineMask(raw: Uint8ClampedArray, w: number, h: number, shrink: number, feather: number): Uint8ClampedArray {
  const n = w * h, out = new Uint8ClampedArray(n), t = Math.max(0, Math.min(10, shrink)) * 0.06;
  for (let i = 0; i < n; i++) out[i] = t > 0 ? Math.max(0, Math.min(1, (raw[i] / 255 - t) / (1 - t))) * 255 : raw[i];
  const r = Math.round(Math.max(0, feather));
  if (!r) return out;
  const a = new Float32Array(n), one = new Float32Array(n).fill(1);
  for (let i = 0; i < n; i++) a[i] = out[i];
  const num = boxSum(a, w, h, r), den = boxSum(one, w, h, r);
  for (let i = 0; i < n; i++) out[i] = num[i] / den[i];
  return out;
}

/** แปรงแก้หน้ากาก: keep = ทาให้ทึบ (เก็บไว้) · erase = ทาให้ใส (ลบออก) · stroke = ความทึบของเส้น 0..255 (ช่อง sw×sh ที่ x0,y0) · คืนอาร์เรย์ใหม่ */
export function paintMask(raw: Uint8ClampedArray, w: number, stroke: Uint8ClampedArray, sw: number, sh: number, x0: number, y0: number, mode: "keep" | "erase"): Uint8ClampedArray {
  const out = new Uint8ClampedArray(raw), h = raw.length / w;
  for (let y = 0; y < sh; y++) {
    const Y = y + y0;
    if (Y < 0 || Y >= h) continue;
    for (let x = 0; x < sw; x++) {
      const X = x + x0, a = stroke[y * sw + x] / 255;
      if (!a || X < 0 || X >= w) continue;
      const i = Y * w + X;
      out[i] = mode === "keep" ? Math.max(out[i], a * 255) : out[i] * (1 - a);
    }
  }
  return out;
}
