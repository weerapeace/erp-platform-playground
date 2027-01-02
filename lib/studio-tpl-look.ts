// ============================================================
// 🎛 หน้าตาคำ + สีของแต่ละส่วน + โทนทั้งภาพ ของงานเทมเพลต Photoshop (เจ้าของเลือกแบบ A + ข้อ 1–7 · 2027-01-02) — กติกาบริสุทธิ์ มีเทสต์
//   ร่างบนเว็บ (DraftLook): all = ทุกขนาด · by = เฉพาะขนาดนั้น (ทับ all) · ตำแหน่ง/หมุนจำแยกขนาดเสมอ
//   ตอนส่งได้ JobLook ของขนาดนั้น: texts = ที่ผู้ใช้ตั้ง · ink = สีสุดท้ายของแต่ละคำที่คิดเสร็จแล้ว → แผง Photoshop ทาตาม ไม่คิดเอง
//   สีของคำ: ตั้งเอง > สีของส่วน (หลัก/รอง/เน้น) ที่เลือกในงาน > สีของธีม > สีของแบบ
//   คำที่แบบไม่ได้ทำไว้ให้เปลี่ยนสี ใช้สีธีมแบบ "ปรับอ่อน/เข้มให้เท่าคำเดิม" จะได้อ่านออกบนพื้นเดิม
// ============================================================
import { applyLutFit, bakeLut, cleanFxLut, type FxLut, type LutFit } from "@/lib/photo-lut";
import { applyTone, cleanFont, cleanTone, colorRole, hasTone, sceneInk, type AppliedTheme, type ThemeColors, type ThemeFont, type ThemeTone } from "@/lib/studio-themes";

import { cleanSwatchColors, type SwatchColors } from "@/lib/studio-tpl-swatches";
import { cleanPieceLooks, piecesOf, type DraftPieces, type PieceLooks } from "@/lib/studio-tpl-pieces";

export type TextRole = keyof ThemeColors | "original";
export type TextAlign3 = "left" | "center" | "right";
/** ไม่มีค่า = ตามแบบ · w ของขอบ = ส่วนในพันของความกว้างแผ่น · x/y = เลื่อนจากที่เดิม (สัดส่วนของแผ่น) */
export type TextLook = {
  font?: ThemeFont; size?: number; bold?: boolean; italic?: boolean; underline?: boolean; align?: TextAlign3; track?: number; leading?: number;
  color?: string; role?: TextRole; opacity?: number; stroke?: number; strokeColor?: string; shadow?: number; x?: number; y?: number; rot?: number;
  /** ลบคำนี้ออกจากภาพ (เอากลับได้) · false = โชว์ในขนาดนี้ ทั้งที่ลบไว้ทุกขนาด */ hide?: boolean;
};
export type PartColors = Partial<ThemeColors>;
/** โทนทั้งภาพ: lut = โทนที่เลือกจากคลังกลาง (ทาก่อน) · tone = ปรับเองเพิ่ม · photoOnly = โดนเฉพาะรูปในช่อง ไม่โดนฉากและคำ */
export type Grade = { tone: ThemeTone | null; lut?: FxLut | null; photoOnly?: boolean };
export type JobLook = { texts: Record<string, TextLook>; colors: PartColors; ink: Record<string, string>; /** ชิ้นตกแต่งของแบบที่ย้าย/ซ่อน/ทำสำเนา */ pieces?: PieceLooks; /** เพชรสีที่ต่างจากแบบ */ swatches?: SwatchColors } & Grade;
export type DraftLook = { all: Record<string, TextLook>; by: Record<string, Record<string, TextLook>>; colors: PartColors; pieces?: DraftPieces; /** เพชรสีที่ต่างจากแบบ ใช้ทุกขนาด */ swatches?: SwatchColors } & Grade;
export const NO_LOOK: DraftLook = { all: {}, by: {}, colors: {}, tone: null };
export const LOOK_RANGE = { size: [30, 300], track: [-5, 30], leading: [70, 200], opacity: [5, 100], stroke: [0, 20], shadow: [0, 12], rot: [-180, 180] } as const;
/** จำแยกแต่ละขนาดเสมอ */
const PLACE: (keyof TextLook)[] = ["x", "y", "rot"];
export const COLOR_PARTS: { key: keyof ThemeColors; th: string; en: string }[] = [{ key: "main", th: "คำหลัก", en: "Main words" }, { key: "second", th: "คำรอง", en: "Supporting words" }, { key: "mid", th: "คำเน้น / วันที่", en: "Accent / date" }];

/** โทนที่ใช้จริง · null = ไม่ได้เลือกอะไร (ใช้โทนของธีมเฉพาะในรูปตามเดิม) */
export type UseGrade = { fit: LutFit | null; tone: ThemeTone | null; photoOnly: boolean };
export const gradeOf = (l: Grade | null | undefined): UseGrade | null => (l && (l.tone || l.lut) ? { fit: bakeLut(l.lut), tone: l.tone && hasTone(l.tone) ? l.tone : null, photoOnly: !!l.photoOnly } : null);
export function applyGrade(px: Uint8ClampedArray, g: UseGrade): void { if (g.fit) applyLutFit(px, g.fit); if (g.tone) applyTone(px, g.tone); }
/** อ่านค่าโทน (ไม่ได้ตั้ง = ไม่มีช่องนั้น ให้เทียบกับของเก่าได้เท่าเดิม) */
export function cleanGrade(raw: unknown): Grade {
  const r = (raw ?? {}) as Record<string, unknown>, tone = r.tone && typeof r.tone === "object" ? cleanTone(r.tone) : null, lut = cleanFxLut(r.lut);
  return { tone, ...(lut ? { lut } : {}), ...(r.photoOnly === true && (lut || tone) ? { photoOnly: true } : {}) };
}

const HEX = /^#[0-9a-f]{6}$/i;
const hex = (v: unknown) => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : undefined);
const num = (v: unknown, [lo, hi]: readonly [number, number], dec = 0) => { if (typeof v !== "number" || !Number.isFinite(v)) return undefined; const k = 10 ** dec; return Math.round(Math.max(lo, Math.min(hi, v)) * k) / k; };
const ROLES: TextRole[] = ["main", "second", "mid", "original"];
export function cleanTextLook(raw: unknown): TextLook {
  const r = (raw ?? {}) as Record<string, unknown>, R = LOOK_RANGE, bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
  const o: TextLook = {
    font: cleanFont(r.font) ?? undefined, size: num(r.size, R.size), bold: bool(r.bold), italic: bool(r.italic), underline: bool(r.underline), align: ["left", "center", "right"].includes(r.align as string) ? (r.align as TextAlign3) : undefined,
    track: num(r.track, R.track), leading: num(r.leading, R.leading), color: hex(r.color), role: ROLES.includes(r.role as TextRole) ? (r.role as TextRole) : undefined, opacity: num(r.opacity, R.opacity),
    stroke: num(r.stroke, R.stroke, 1), strokeColor: hex(r.strokeColor), shadow: num(r.shadow, R.shadow), x: num(r.x, [-1, 1], 5), y: num(r.y, [-1, 1], 5), rot: num(r.rot, R.rot, 1), hide: bool(r.hide),
  };
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as TextLook;
}
const cleanColors = (raw: unknown): PartColors => { const r = (raw ?? {}) as Record<string, unknown>; return Object.fromEntries(COLOR_PARTS.flatMap(({ key }) => { const c = hex(r[key]); return c ? [[key, c]] : []; })); };
/** ตรวจก่อนบันทึก: รับเฉพาะคำที่มีในแบบ · ไม่ได้ตั้งอะไรเลย = null (งานหน้าตาตามแบบ) */
export function cleanJobLook(raw: unknown, textIds: readonly string[], /** ไม่ส่ง = รับทุกรหัสที่ถูกรูปแบบ */ pieceIds?: readonly string[], swatchIds?: readonly string[]): JobLook | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>, rt = (r.texts ?? {}) as Record<string, unknown>, ri = (r.ink ?? {}) as Record<string, unknown>, texts: JobLook["texts"] = {}, ink: JobLook["ink"] = {};
  for (const id of textIds) { const l = Object.hasOwn(rt, id) ? cleanTextLook(rt[id]) : {}, c = Object.hasOwn(ri, id) ? hex(ri[id]) : undefined; if (Object.keys(l).length) texts[id] = l; if (c) ink[id] = c; }
  const colors = cleanColors(r.colors), grade = cleanGrade(r), pieces = cleanPieceLooks(r.pieces, pieceIds), moved = Object.keys(pieces).length > 0, swatches = cleanSwatchColors(r.swatches, swatchIds), gems = Object.keys(swatches).length > 0;
  return Object.keys(texts).length || Object.keys(ink).length || Object.keys(colors).length || grade.tone || grade.lut || moved || gems ? { texts, colors, ink, ...grade, ...(moved ? { pieces } : {}), ...(gems ? { swatches } : {}) } : null;
}
/** อ่านจากฐานข้อมูล (ตรวจชื่อคำตอนเขียนแล้ว) */
export const jobLookFrom = (v: unknown): JobLook | null => { const r = (v ?? {}) as { texts?: object; ink?: object }; return cleanJobLook(v, [...new Set([...Object.keys(r.texts ?? {}), ...Object.keys(r.ink ?? {})])]); };

// ─── ร่างบนหน้าเว็บ ───
export const lookIn = (d: DraftLook, size: string, id: string): TextLook => ({ ...d.all[id], ...d.by[size]?.[id] });
const tidy = (m: Record<string, TextLook>, id: string, l: TextLook) => { const c = cleanTextLook(l), out = { ...m }; if (Object.keys(c).length) out[id] = c; else delete out[id]; return out; };
/** แก้หน้าตาคำ · size = null ตั้งทุกขนาด (ล้างค่าที่เคยตั้งแยกไว้ของช่องเดียวกัน) · ค่า undefined = กลับไปตามแบบ */
export function patchText(d: DraftLook, id: string, size: string | null, p: TextLook, cur: string): DraftLook {
  const keys = Object.keys(p) as (keyof TextLook)[], place = keys.filter((k) => PLACE.includes(k)), rest = keys.filter((k) => !PLACE.includes(k)), take = (ks: (keyof TextLook)[]) => Object.fromEntries(ks.map((k) => [k, p[k]])) as TextLook;
  let { all, by } = d;
  const one = size ?? cur, here = size ? keys : place;
  if (here.length) by = { ...by, [one]: tidy(by[one] ?? {}, id, { ...by[one]?.[id], ...take(here) }) };
  if (size) {
    // "ตามแบบ" เฉพาะขนาดนี้ ทั้งที่ทุกขนาดตั้งไว้: แยกค่าของช่องนั้นไปเก็บรายขนาดไม่ได้ (undefined ถูกตัด) → เอาออกจากทุกขนาด
    const gone = rest.filter((k) => p[k] === undefined && all[id]?.[k] !== undefined);
    if (gone.length) all = tidy(all, id, { ...all[id], ...take(gone) });
  } else if (rest.length) {
    all = tidy(all, id, { ...all[id], ...take(rest) });
    by = Object.fromEntries(Object.entries(by).map(([k, m]) => { if (!m[id]) return [k, m]; const l = { ...m[id] }; for (const x of rest) delete l[x]; return [k, tidy(m, id, l)]; }));
  }
  return { ...d, all, by };
}
/** ลบคำออกจากภาพ / เอากลับ · size = null ทุกขนาด */
export const hideText = (d: DraftLook, id: string, size: string | null, hide: boolean, cur: string): DraftLook => patchText(d, id, size, { hide: hide || (size && d.all[id]?.hide ? false : undefined) }, cur);
/** กลับไปหน้าตาตามแบบ ทุกขนาด */
export function resetText(d: DraftLook, id: string): DraftLook {
  const drop = (m: Record<string, TextLook>) => { const o = { ...m }; delete o[id]; return o; };
  return { ...d, all: drop(d.all), by: Object.fromEntries(Object.entries(d.by).map(([k, m]) => [k, drop(m)])) };
}
/** หน้าตาที่ก๊อปไปวางที่คำอื่นได้ (ไม่รวมตำแหน่งและการลบ) */
export const styleOnly = (l: TextLook): TextLook => Object.fromEntries(Object.entries(l).filter(([k]) => k !== "hide" && !PLACE.includes(k as keyof TextLook))) as TextLook;
/** วางหน้าตา = แทนทั้งชุด ไม่ผสมกับของเดิม */
export const pasteText = (d: DraftLook, id: string, size: string | null, l: TextLook, cur: string): DraftLook => {
  const blank = Object.fromEntries((["font", "size", "bold", "italic", "underline", "align", "track", "leading", "color", "role", "opacity", "stroke", "strokeColor", "shadow"] as const).map((k) => [k, undefined])) as TextLook;
  return patchText(d, id, size, { ...blank, ...styleOnly(l) }, cur);
};
export const textsIn = (d: DraftLook, size: string): Record<string, TextLook> => Object.fromEntries([...new Set([...Object.keys(d.all), ...Object.keys(d.by[size] ?? {})])].map((id) => [id, lookIn(d, size, id)]));
export const draftLookOf = (l: JobLook | null, size: string): DraftLook => (l ? { all: {}, by: { [size]: l.texts }, colors: l.colors, ...cleanGrade(l), ...(l.pieces ? { pieces: { all: Object.fromEntries(Object.entries(l.pieces).map(([k, { x: _x, y: _y, size: _s, ...v }]) => [k, v])), by: { [size]: l.pieces } } } : {}), ...(l.swatches ? { swatches: l.swatches } : {}) } : NO_LOOK);

// ─── สี ───
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const lum = (h: string) => { const [r, g, b] = rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
export const mixHex = (a: string, b: string, k: number) => { const x = rgb(a), y = rgb(b); return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join(""); };
/** คงเฉดสีไว้ แต่ให้อ่อนหรือเข้มพวกเดียวกับคำเดิม */
export function matchShade(color: string, like: string): string {
  const light = lum(like) >= 0.55, ok = (c: string) => (light ? lum(c) >= 0.86 : lum(c) <= 0.32);
  for (let k = 0; k <= 1; k += 0.05) { const c = mixHex(color, light ? "#ffffff" : "#000000", k); if (ok(c)) return c; }
  return like;
}
/** ส่วนของคำเมื่อมีธีม: วันที่/เวลา/ราคา = คำเน้น · ตามที่แบบกำหนด (colorRole) · ที่เหลือเดาจากชื่อช่อง · ตัวอักษรที่ข้างในเป็นรูป และตัวเส้นโปร่ง = คงของแบบ */
export function partOfText(id: string): TextRole {
  if (/ตัวอักษรสติกเกอร์|ตัวเส้น/.test(id)) return "original";
  if (/วันที่|เวลา|ชื่อวัน|ราคา/.test(id)) return "mid";
  return colorRole(id) ?? (/หัวเรื่อง/.test(id) ? "main" : "second");
}
export type InkCtx = { theme: AppliedTheme | null; /** สีฉาก/สีหลักของแบบที่เลือกเอง */ color: string | null; defaultColor: string | null; colors: PartColors };
/** สีสุดท้ายของคำ · null = ไม่ต้องแตะ (ปล่อยตามกติกาเดิมของแบบ) */
export function inkOf(x: { id: string; color: string; con?: boolean }, l: TextLook | undefined, c: InkCtx): string | null {
  if (l?.color) return l.color;
  const themed = !!c.theme || Object.keys(c.colors).length > 0, role = l?.role ?? (themed ? partOfText(x.id) : null);
  if (!role) return null;
  if (role === "original") return l?.role ? x.color : null;
  const picked = c.colors[role]; if (picked) return picked;
  // สีหลักของแบบที่เลือกเอง = สีคำหลักของชิ้นที่แบบทำไว้ให้เปลี่ยนสี
  // (คำเน้นที่แบบทำไว้เป็นสีอื่น เช่น วันที่ในช่องขาว: ยังไม่ได้เลือกสีเน้นเอง = ใช้สีเดิมตามธีม จะได้อ่านออก)
  const made = colorRole(x.id);
  if (made && !l?.role) return made === "main" ? c.color ?? c.theme?.colors.main ?? null : c.theme?.colors[made] ?? null;
  if (made && made === role) return role === "main" ? c.color ?? c.theme?.colors.main ?? null : c.theme?.colors[role] ?? null;
  const base = c.theme?.colors[role]; if (!base) return null;
  const scene = c.color ?? c.theme?.colors.main ?? null, now = x.con && scene && (!c.defaultColor || sceneInk(scene) !== sceneInk(c.defaultColor)) ? sceneInk(scene) : x.color;
  return made ? base : matchShade(base, now);
}
/** ค่าที่ส่งไปกับงาน */
export const jobLook = (d: DraftLook, size: string, texts: { id: string; color: string; con?: boolean }[], c: Omit<InkCtx, "colors">): JobLook | null => {
  const t = textsIn(d, size), ink: Record<string, string> = {};
  for (const x of texts) { const k = inkOf(x, t[x.id], { ...c, colors: d.colors }); if (k) ink[x.id] = k; }
  return cleanJobLook({ texts: t, colors: d.colors, tone: d.tone, lut: d.lut, photoOnly: d.photoOnly, ink, pieces: piecesOf(d.pieces, size), swatches: d.swatches }, texts.map((x) => x.id));
};
