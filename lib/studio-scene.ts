/**
 * 🎬 เทมเพลตภาพขยับแบบ "ฉากหลายชิ้น" — ฉากเมฆเปิด แพะทอง 2027 (เจ้าของเลือกแบบ A + ข้อ 1–4 · 2027-01-02)
 *   หน่วยบนผืนกว้าง 1080 · ทุกชิ้นมีท่าเข้า + ท่าขยับวน · ตำแหน่งจำแยกขนาดภาพ ส่วนท่า ลำดับ และการซ่อนใช้ทุกขนาด
 *   ท่าขยับวนเป็นคาบลงตัวกับความยาวคลิป + เมฆปิดตอนจบ = เล่นวนแล้วไม่สะดุด · ตัววาด: ps-templates/scene-render.ts
 */
import type { PromoItem } from "@/lib/promo-video/types";
import { OPENER_ART, cleanOpener, isFileKey, openerSet, type Opener } from "@/lib/studio-opener";

export const SCENE_KEY = "goat_clouds";
export type SceneSize = "3x4" | "9x16";
export const SCENE_SIZES: Record<SceneSize, { w: number; h: number; th: string; en: string }> = { "3x4": { w: 1080, h: 1440, th: "โพสต์", en: "Post" }, "9x16": { w: 1080, h: 1920, th: "สตอรี่ / TikTok", en: "Story / TikTok" } };
export const SCENE_KEYS = Object.keys(SCENE_SIZES) as SceneSize[];
export const SCENE_MAX = 40, SCENE_PHOTOS = 6;
export const SCENE_SECONDS: [number, number] = [6, 12];

type Opt<K extends string> = { key: K; label: string; label_en: string };
export type SceneIn = "none" | "rise" | "drop" | "pop" | "left" | "right" | "leap";
export const SCENE_INS: Opt<SceneIn>[] = [
  { key: "none", label: "อยู่ตั้งแต่ต้น", label_en: "Already there" }, { key: "rise", label: "ขึ้นจากล่าง", label_en: "Rises up" }, { key: "drop", label: "หย่อนจากบน", label_en: "Drops down" }, { key: "pop", label: "เด้งออกมา", label_en: "Pops in" },
  { key: "left", label: "เข้าจากซ้าย", label_en: "From the left" }, { key: "right", label: "เข้าจากขวา", label_en: "From the right" }, { key: "leap", label: "กระโดดเข้า", label_en: "Leaps in" }];
export type SceneIdle = "none" | "swing" | "fly" | "drift" | "bob" | "sway" | "spin" | "breathe" | "hop";
export const SCENE_IDLES: Opt<SceneIdle>[] = [
  { key: "none", label: "อยู่นิ่ง", label_en: "Still" }, { key: "swing", label: "แกว่งจากด้านบน", label_en: "Hangs and swings" }, { key: "fly", label: "ลอยขึ้นลง", label_en: "Floats up and down" }, { key: "drift", label: "ลอยซ้ายขวา", label_en: "Drifts sideways" }, { key: "bob", label: "ขยับเบา ๆ", label_en: "Bobs gently" },
  { key: "sway", label: "ไหวตามลม", label_en: "Sways" }, { key: "spin", label: "หมุนช้า", label_en: "Turns slowly" }, { key: "breathe", label: "หายใจ", label_en: "Breathes" }, { key: "hop", label: "กระโดด", label_en: "Hops" }];
export type SceneFont = "brush" | "serif" | "sans";
export const SCENE_FONTS: Opt<SceneFont>[] = [{ key: "brush", label: "ลายมือ", label_en: "Brush" }, { key: "serif", label: "มีหัว", label_en: "Serif" }, { key: "sans", label: "เรียบ", label_en: "Sans" }];
export type SceneInk = "gold" | "cream" | "red";
export const SCENE_INKS: Opt<SceneInk>[] = [{ key: "gold", label: "ทอง", label_en: "Gold" }, { key: "cream", label: "ครีม", label_en: "Cream" }, { key: "red", label: "แดง", label_en: "Red" }];

/** ชิ้นในฉาก · key = "m:<ชื่อ>" (ภาพที่มากับแบบ) หรือ key ในคลังไฟล์ */
export type ScenePos = { x: number; y: number; w: number; rot: number };
export type ScenePiece = { id: string; kind: "art" | "photo" | "text"; key: string; th: string; en: string; at: Record<SceneSize, ScenePos>; in: SceneIn; t: number; idle: SceneIdle; ph: number; flip?: boolean; hide?: boolean; /** สายโคมห้อยจากขอบบน */ string?: boolean; text?: string; font?: SceneFont; ink?: SceneInk; item?: PromoItem };
export type SceneDoc = { seconds: number; /** มีตัวเปิดฉาก (ชื่อเดิมจากรุ่นที่มีแต่เมฆ) */ clouds: boolean; /** ปิดฉากตอนจบ วนต่อไม่สะดุด */ close: boolean; /** ของร่วงในฉาก */ petals: boolean; /** หน้าตาของตัวเปิดฉาก */ opener: Opener; /** ท้ายรายการ = อยู่หน้าสุด */ pieces: ScenePiece[] };

const ART: Record<string, [string, string]> = { "goat-gold": ["แพะทอง", "Golden goat"], "2027-gold": ["ปี 2027", "Year 2027"], medallion: ["เหรียญแพะ", "Goat medallion"], plum: ["กิ่งเหมย", "Plum branch"], "lantern-red": ["โคมแดง", "Red lantern"], "lantern-cream": ["โคมครีม", "Cream lantern"], "pavilion-gold": ["ศาลาทอง", "Golden pavilion"], "pavilion-teal": ["ศาลาเขียว", "Green pavilion"], "wave-hills": ["เนินคลื่น", "Wave hills"], peony: ["ดอกโบตั๋น", "Peony"], "cloud-cream": ["เมฆครีม", "Cream cloud"], "cloud-red": ["เมฆแดง", "Red cloud"] };
export const isSceneArt = (key: string): boolean => key.startsWith("m:") && (Object.hasOwn(ART, key.slice(2)) || Object.hasOwn(OPENER_ART, key.slice(2)));
export const sceneArtUrl = (key: string): string => `/studio/motion/${Object.hasOwn(ART, key.slice(2)) ? "goat2027" : "opener"}/${key.slice(2)}.webp`;

// ตำแหน่งสองขนาด: 9:16 สูงกว่า 480 → ของกลางภาพเลื่อนลงตาม m · b = นับจากขอบล่าง
type Put = { x: number; y?: number; b?: number; w: number; m?: number };
const both = ({ x, y = 0, b, w, m = 1 }: Put): Record<SceneSize, ScenePos> => ({ "3x4": { x, y: b == null ? y : 1440 - b, w, rot: 0 }, "9x16": { x, y: b == null ? Math.round(y + 210 * m) : 1920 - b, w, rot: 0 } });
const art = (id: string, name: string, put: Put, o: Partial<ScenePiece> = {}): ScenePiece => { const [th, en] = ART[name], n = id.match(/\d+$/)?.[0]; return { id, kind: "art", key: `m:${name}`, th: n ? `${th} ${n}` : th, en: n ? `${en} ${n}` : en, at: both(put), in: "none", t: 0, idle: "none", ph: 0, ...o }; };
export const TEXT_TOP = "textTop", TEXT_LOW = "textLow";
export function freshScene(): SceneDoc {
  return { seconds: 7, clouds: true, close: true, petals: true, opener: openerSet("cloud"), pieces: [
    art("float1", "lantern-cream", { x: 390, y: 360, w: 72 }, { th: "โคมลอย 1", en: "Floating lantern 1", idle: "fly", ph: 0.1 }), art("float2", "lantern-red", { x: 640, y: 300, w: 80 }, { th: "โคมลอย 2", en: "Floating lantern 2", idle: "fly", ph: 0.55 }), art("float3", "lantern-cream", { x: 560, y: 520, w: 58 }, { th: "โคมลอย 3", en: "Floating lantern 3", idle: "fly", ph: 0.8 }),
    art("pavGold", "pavilion-gold", { x: 150, b: 470, w: 400 }, { in: "left", t: 1.2 }), art("pavTeal", "pavilion-teal", { x: 940, b: 440, w: 350 }, { in: "right", t: 1.3 }),
    art("medal", "medallion", { x: 150, y: 150, w: 330, m: 0.5 }, { idle: "sway" }), art("plum", "plum", { x: 915, y: 130, w: 420, m: 0.45 }, { idle: "sway", flip: true }),
    art("year", "2027-gold", { x: 540, y: 620, w: 640 }, { in: "pop", t: 2 }), art("goat", "goat-gold", { x: 540, y: 985, w: 470, m: 1.35 }, { in: "rise", t: 1.5, idle: "breathe" }),
    art("lan1", "lantern-red", { x: 215, y: 500, w: 190 }, { in: "drop", t: 1.15, idle: "swing", string: true }), art("lan2", "lantern-cream", { x: 800, y: 400, w: 125 }, { in: "drop", t: 1.3, idle: "swing", ph: 0.35, string: true }), art("lan3", "lantern-red", { x: 955, y: 600, w: 170 }, { in: "drop", t: 1.45, idle: "swing", ph: 0.6, string: true }),
    art("hill1", "wave-hills", { x: 215, b: 95, w: 620 }, { in: "rise", t: 1, idle: "bob" }), art("hill2", "wave-hills", { x: 870, b: 80, w: 620 }, { in: "rise", t: 1.1, idle: "bob", flip: true, ph: 0.5 }), art("peony", "peony", { x: 560, b: 60, w: 300 }, { in: "rise", t: 1.25 }),
    art("cloud1", "cloud-cream", { x: 190, y: 790, w: 300 }, { th: "เมฆลอยซ้าย", en: "Cloud, left", idle: "drift" }), art("cloud2", "cloud-red", { x: 900, y: 860, w: 230 }, { th: "เมฆลอยขวา", en: "Cloud, right", idle: "drift", ph: 0.5 }),
    textPiece(TEXT_TOP, "", { x: 530, y: 330, w: 520, rot: 0 }, { x: 540, y: 420, w: 620, rot: 0 }, { th: "คำบน", en: "Top words" }), textPiece(TEXT_LOW, "", { x: 540, y: 1315, w: 780, rot: 0 }, { x: 540, y: 1690, w: 840, rot: 0 }, { th: "คำล่าง", en: "Bottom words", font: "sans", ink: "cream", t: 2.5 }),
  ] };
}
function textPiece(id: string, text: string, a: ScenePos, b: ScenePos, o: Partial<ScenePiece> = {}): ScenePiece { return { id, kind: "text", key: "", th: "คำ", en: "Words", at: { "3x4": a, "9x16": b }, in: "pop", t: 2.3, idle: "none", ph: 0, text, font: "brush", ink: "gold", ...o }; }

/* ───────── ท่าและเวลา ───────── */
const TAU = Math.PI * 2, c1 = (x: number) => Math.max(0, Math.min(1, x));
const outCubic = (x: number) => 1 - (1 - c1(x)) ** 3, outBack = (x: number) => { const v = c1(x) - 1; return 1 + 2.2 * v ** 3 + 1.2 * v * v; };
const smooth = (x: number) => { const v = c1(x); return v * v * (3 - 2 * v); };
export const ENTER = 0.85;
/** วินาทีของภาพนิ่ง/ตอนเลือกชิ้น: ทุกชิ้นเข้าครบ เมฆยังไม่ปิด */
export const sceneStill = (d: SceneDoc): number => Math.min(d.seconds - (d.close ? 1.4 : 0.1), Math.max(d.clouds ? 2.2 : 0.1, ...d.pieces.filter((p) => !p.hide && p.in !== "none").map((p) => p.t + ENTER + 0.05)));
/** เวลาเริ่มเข้าช้าสุด: เข้าจบก่อนเมฆปิด */
export const maxStart = (d: Pick<SceneDoc, "seconds" | "close">): number => Math.floor((d.seconds - ENTER - (d.close ? 1.4 : 0.3)) * 10) / 10;
export type Pose = { x: number; y: number; rot: number; sx: number; sy: number; alpha: number; /** ระยะจากกลางชิ้นถึงจุดแขวน */ pivot: number | null };
/** ชิ้นอยู่ที่ไหนในวินาที t · h = ความสูงของชิ้น · H = สูงของแผ่น */
export function scenePose(p: ScenePiece, at: ScenePos, h: number, H: number, t: number, sec: number): Pose {
  const a = (TAU * t) / sec, ph = p.ph * TAU, n = (per7: number) => Math.max(1, Math.round((per7 * sec) / 7));
  let { x, y } = at, rot = (at.rot * Math.PI) / 180, sx = 1, sy = 1, alpha = 1, pivot: number | null = null;
  if (p.in !== "none") {
    const e = (t - p.t) / ENTER, b = outBack(e), c = outCubic(e); if (e <= 0) alpha = 0;
    if (p.in === "rise") y += (1 - b) * (H - at.y + h * 0.7); else if (p.in === "drop") y -= (1 - b) * (at.y + h); else if (p.in === "pop") sx = sy = Math.max(0.01, b);
    else if (p.in === "left") x -= (1 - c) * (at.x + at.w); else if (p.in === "right") x += (1 - c) * (1080 - at.x + at.w);
    else { x -= (1 - c) * (at.x + at.w * 0.6); y -= Math.sin(c1(e) * Math.PI) * 230; rot -= (1 - c) * 0.25; }
  }
  const s = (k: number, off = 0) => Math.sin(a * n(k) + ph + off);
  if (p.idle === "swing") { rot += s(2) * 0.075; pivot = -at.y - 20; }
  else if (p.idle === "fly") { y -= s(1) * 55; x += s(2) * 16; rot += s(2, 1) * 0.05; }
  else if (p.idle === "drift") x += s(1) * 38; else if (p.idle === "bob") y += s(2) * 7; else if (p.idle === "sway") rot += s(2) * 0.03; else if (p.idle === "spin") rot += a + ph;
  else if (p.idle === "breathe") { const q = s(3) * 0.012; sy *= 1 + q; sx *= 1 - q * 0.5; y -= h * q * 0.5; }
  else if (p.idle === "hop") { y -= Math.abs(s(2)) * 26; rot += Math.sin(a * n(2) * 2 + ph * 2) * 0.02; }
  return { x, y, rot, sx, sy, alpha, pivot };
}
/** เมฆเปิดไปแล้วเท่าไร (0 = ปิดเต็มจอ · 1 = พ้นจอ) · d = ลำดับของเมฆก้อนนั้น */
export const cloudOpen = (t: number, d: number, doc: Pick<SceneDoc, "seconds" | "close">): number => (t < doc.seconds / 2 ? smooth((t - 0.3 - d) / 1.35) : doc.close ? 1 - outCubic((t - (doc.seconds - 1.15) - (0.5 - d) * 0.35) / 0.85) : 1);
/** พื้นหลังซูมเข้าที่ตอนเปิดฉาก */
export const backOpen = (t: number): number => outCubic((t - 0.35) / 1.7);
export function sceneSounds(d: SceneDoc): { t: number; kind: "whoosh" | "pop" | "ding" | "thud" }[] {
  const out: ReturnType<typeof sceneSounds> = d.clouds ? [{ t: 0.4, kind: "whoosh" }] : []; let last = -1;
  for (const p of d.pieces.filter((x) => !x.hide && x.in !== "none" && (x.kind !== "text" || !!x.text?.trim())).sort((a, b) => a.t - b.t)) { if (p.t - last < 0.25) continue; last = p.t; out.push({ t: p.t + 0.1, kind: p.in === "pop" ? "ding" : p.in === "rise" ? "thud" : "pop" }); }
  if (d.clouds && d.close) out.push({ t: d.seconds - 1.1, kind: "whoosh" });
  return out;
}

/* ───────── จัดการชิ้น ───────── */
let seq = 0;
const newId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;
export const patchPiece = (l: ScenePiece[], id: string, p: Partial<ScenePiece>): ScenePiece[] => l.map((x) => (x.id === id ? { ...x, ...p } : x));
export const movePiece = (l: ScenePiece[], id: string, size: SceneSize, p: Partial<ScenePos>): ScenePiece[] => l.map((x) => (x.id === id ? { ...x, at: { ...x.at, [size]: cleanPos({ ...x.at[size], ...p }, size) } } : x));
export function copyPiece(l: ScenePiece[], id: string): { list: ScenePiece[]; id: string } | null {
  const i = l.findIndex((x) => x.id === id), p = l[i]; if (!p || l.length >= SCENE_MAX || (p.kind === "photo" && photoCount(l) >= SCENE_PHOTOS)) return null;
  const at = Object.fromEntries(SCENE_KEYS.map((s) => [s, cleanPos({ ...p.at[s], x: p.at[s].x + 60, y: p.at[s].y + 60 }, s)])) as ScenePiece["at"], q = { ...p, id: newId(), at, ph: (p.ph + 0.3) % 1 };
  return { list: [...l.slice(0, i + 1), q, ...l.slice(i + 1)], id: q.id };
}
/** d: 1 = หน้าขึ้นหนึ่งชั้น · -1 = หลังลงหนึ่งชั้น */
export function orderPiece(l: ScenePiece[], id: string, d: 1 | -1): ScenePiece[] { const i = l.findIndex((x) => x.id === id), j = i + d; if (i < 0 || j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; }
export const photoCount = (l: ScenePiece[]): number => l.filter((x) => x.kind === "photo").length;
const SPOTS: [number, number, number][] = [[780, 1120, 360], [290, 1130, 340], [540, 1190, 320], [820, 760, 280], [250, 760, 280], [540, 860, 280]];
/** ชิ้นใหม่ · รูปกระเป๋าลงที่ว่างหน้าแพะทีละจุด */
export function addPiece(l: ScenePiece[], src: { kind: "art" | "photo"; key: string; label: string; ratio?: number; item?: PromoItem } | { kind: "text"; text: string }): { list: ScenePiece[]; id: string } | null {
  if (l.length >= SCENE_MAX || (src.kind === "photo" && photoCount(l) >= SCENE_PHOTOS)) return null;
  const id = newId();
  if (src.kind === "text") return { list: [...l, textPiece(id, src.text, { x: 540, y: 1180, w: 560, rot: 0 }, { x: 540, y: 1560, w: 600, rot: 0 })], id };
  const s = src.kind === "photo" ? SPOTS[photoCount(l)] : [540, 760, Math.round(Math.min(360, 360 * (src.ratio ?? 1)))], name = src.label.trim().slice(0, 80) || (src.kind === "photo" ? "รูปกระเป๋า" : "ชิ้นส่วน");
  const p: ScenePiece = { id, kind: src.kind, key: src.key, th: name, en: src.label.trim().slice(0, 80) || (src.kind === "photo" ? "Bag photo" : "Element"), at: { "3x4": { x: s[0], y: s[1], w: s[2], rot: 0 }, "9x16": { x: s[0], y: Math.round(s[1] * 1.27), w: s[2], rot: 0 } }, in: src.kind === "photo" ? "rise" : "pop", t: src.kind === "photo" ? 2.4 : 2, idle: src.kind === "photo" ? "breathe" : "none", ph: 0, ...(src.item ? { item: src.item } : {}) };
  return { list: [...l, p], id };
}

/* ───────── ตรวจก่อนบันทึก (หน้าเว็บและ API ใช้ตัวเดียวกัน) ───────── */
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === "number" && isFinite(v) ? Math.max(a, Math.min(b, v)) : d), r1 = (v: number) => Math.round(v * 10) / 10;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v), str = (v: unknown, n: number) => (typeof v === "string" ? v.slice(0, n) : "");
const one = <K extends string>(l: Opt<K>[], v: unknown, d: K): K => l.find((x) => x.key === v)?.key ?? d;
function cleanPos(v: unknown, size: SceneSize): ScenePos { const o = isObj(v) ? v : {}, H = SCENE_SIZES[size].h; return { x: r1(num(o.x, -300, 1380, 540)), y: r1(num(o.y, -300, H + 300, H / 2)), w: r1(num(o.w, 30, 2200, 300)), rot: r1(num(o.rot, -180, 180, 0)) }; }
const okKey = (k: string) => isSceneArt(k) || isFileKey(k);
function cleanItem(v: unknown): PromoItem | undefined { if (!isObj(v)) return undefined; return { sku_id: str(v.sku_id, 64), code: str(v.code, 80), name: str(v.name, 200), image_key: str(v.image_key, 400) || null, color: str(v.color, 60) || null, cutout_key: str(v.cutout_key, 400) || null }; }
export function cleanScene(v: unknown): SceneDoc {
  const base = freshScene(); if (!isObj(v) || !Array.isArray(v.pieces)) return base;
  const head = { seconds: r1(num(v.seconds, ...SCENE_SECONDS, base.seconds)), clouds: v.clouds !== false, close: v.close !== false, petals: v.petals !== false, opener: cleanOpener(v.opener) }, late = maxStart(head), pieces: ScenePiece[] = [], ids = new Set<string>(); let photos = 0;
  for (const x of v.pieces) {
    if (pieces.length >= SCENE_MAX) break; if (!isObj(x)) continue;
    const kind = x.kind === "photo" || x.kind === "text" ? x.kind : "art", key = kind === "text" ? "" : str(x.key, 400), id = str(x.id, 40);
    if (!id || ids.has(id) || (kind !== "text" && !okKey(key)) || (kind === "photo" && ++photos > SCENE_PHOTOS)) continue;
    ids.add(id); const at = isObj(x.at) ? x.at : {}, th = str(x.th, 80) || "ชิ้นส่วน", item = kind === "photo" ? cleanItem(x.item) : undefined;
    pieces.push({ id, kind, key, th, en: str(x.en, 80) || th, at: { "3x4": cleanPos(at["3x4"], "3x4"), "9x16": cleanPos(at["9x16"], "9x16") }, in: one(SCENE_INS, x.in, "none"), t: Math.round(num(x.t, 0, late, 0) * 100) / 100, idle: one(SCENE_IDLES, x.idle, "none"), ph: num(x.ph, 0, 1, 0),
      ...(x.flip === true ? { flip: true } : {}), ...(x.hide === true ? { hide: true } : {}), ...(x.string === true ? { string: true } : {}), ...(kind === "text" ? { text: str(x.text, 80), font: one(SCENE_FONTS, x.font, "brush"), ink: one(SCENE_INKS, x.ink, "gold") } : {}), ...(item ? { item } : {}) });
  }
  return { ...head, pieces };
}
