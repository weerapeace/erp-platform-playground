/**
 * ชิ้นอิสระในฉาก (แบบ Canva · เจ้าของเลือก 2026-12-16 เรื่อง ง + ข้อเสนอ 1-6) — pure ยกเว้นแคชรูป (ใช้ในเบราว์เซอร์)
 *   ชนิด: text ข้อความ · shape รูปทรง · sticker สติกเกอร์ (ชุดไอคอนกลาง lib/erp-icons) · badge ป้าย (รูปทรง + ข้อความ) · image รูป (r2 key)
 *   เก็บใน PromoSceneData.elements (ลำดับในอาร์เรย์ = ชั้น · ตัวท้าย = บนสุด) · API ตรวจด้วย cleanElements
 *   ตัววาด drawElements เรียกจาก render.ts drawPromoFrame (บนสุดของฉาก) → จอ ไฟล์ส่งออก ทำหลายคลิป เหมือนกันหมด
 *   พิกัด: x,y = จุดกลาง (สัดส่วน 0-1 ของกว้าง/สูง) · w = กว้าง (สัดส่วนของความกว้างจอ) · h = สูง (สัดส่วนของความสูงจอ · ข้อความคิดเอง)
 *   ขนาดตัวอักษร fs = สัดส่วนของความกว้างจอ (0.06 ≈ 43px บนจอ 720)
 */
import { erpIconDef } from "@/lib/erp-icons";
import type { TextStyle } from "@/lib/text-style";

export type ElKind = "text" | "shape" | "sticker" | "badge" | "image";
export type ElShape = "rect" | "round" | "circle" | "star" | "heart" | "burst" | "ribbon";
export type ElAnim = "none" | "fade" | "pop" | "up" | "left" | "zoom";
/** ท่าขยับวนตลอดฉาก (หลังโผล่แล้ว) — ภาพขยับได้ในวิดีโอ ส่งออกได้ทุกแบบ (แท็บสร้าง ข้อเสนอ 5) */
export type ElLoop = "none" | "pulse" | "wiggle" | "float" | "spin" | "blink" | "swing";
export type ElOutline = { color: string; width: number };

export type PromoElement = {
  id: string; kind: ElKind; name?: string;
  x: number; y: number; w: number; h: number; rot?: number; opacity?: number;
  hidden?: boolean; locked?: boolean;
  /** ข้อความ (text / badge) */
  text?: string; fs?: number; style?: TextStyle;
  /** รูปทรง (shape / badge) */
  shape?: ElShape; fill?: string; outline?: ElOutline | null;
  /** สติกเกอร์ = ค่าแบบ IconField "i:<key>#<hex>" */
  icon?: string;
  /** รูป = r2 key */
  image_key?: string;
  /** รูปนี้เป็นแผ่นภาพขยับ (หลายเฟรมเรียงเป็นตาราง · จากสตูดิโอขยับรูปวาด /marketing/puppet) — cols ช่องต่อแถว · n จำนวนเฟรม · fps */
  sprite?: { cols: number; n: number; fps: number };
  /** เงา */
  shadow?: boolean;
  /** โผล่: ท่า · วินาทีในฉาก · ยาว */
  anim?: ElAnim; at?: number; dur?: number;
  loop?: ElLoop;
};

export const EL_MAX = 30;
export const EL_SHAPES: ElShape[] = ["rect", "round", "circle", "star", "heart", "burst", "ribbon"];
export const EL_ANIMS: ElAnim[] = ["none", "fade", "pop", "up", "left", "zoom"];
export const EL_LOOPS: readonly ElLoop[] = ["none", "pulse", "wiggle", "float", "spin", "blink", "swing"];
export const EL_LOOP_LABEL: Record<ElLoop, [string, string]> = {
  none: ["ไม่ขยับ", "Still"], pulse: ["เต้นตุบ", "Pulse"], wiggle: ["ส่าย", "Wiggle"], float: ["ลอยขึ้นลง", "Float"],
  spin: ["หมุน", "Spin"], blink: ["วิบวับ", "Twinkle"], swing: ["แกว่ง", "Swing"],
};
export const EL_KIND_LABEL: Record<ElKind, [string, string]> = {
  text: ["ข้อความ", "Text"], shape: ["รูปทรง", "Shape"], sticker: ["สติกเกอร์", "Sticker"], badge: ["ป้าย", "Badge"], image: ["รูป", "Image"],
};
export const EL_SHAPE_LABEL: Record<ElShape, [string, string]> = {
  rect: ["สี่เหลี่ยม", "Square"], round: ["สี่เหลี่ยมมน", "Rounded"], circle: ["วงกลม", "Circle"], star: ["ดาว", "Star"],
  heart: ["หัวใจ", "Heart"], burst: ["ระเบิดแสง", "Burst"], ribbon: ["ริบบิ้น", "Ribbon"],
};
export const EL_ANIM_LABEL: Record<ElAnim, [string, string]> = {
  none: ["อยู่ตลอด", "Always"], fade: ["จางเข้า", "Fade in"], pop: ["เด้ง", "Pop"], up: ["ลอยขึ้น", "Rise"], left: ["เลื่อนเข้า", "Slide in"], zoom: ["ซูมเข้า", "Zoom in"],
};

const HEX = /^#[0-9a-f]{6}$/i;
const ICON_RE = /^i:([a-z0-9-]{1,40})(?:#([0-9a-f]{6}))?$/i;
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
const num = (v: unknown, a: number, b: number, d: number) => (typeof v === "number" && isFinite(v) ? clamp(v, a, b) : d);
const r3 = (x: number) => Math.round(x * 1000) / 1000;
let elSeq = 0;
export const newElId = () => `e${Date.now().toString(36)}${(elSeq++ % 1296).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** "i:gift#E11D48" → { key, color } */
export function parseIcon(v: string | undefined | null): { key: string; color: string } | null {
  const m = (v ?? "").match(ICON_RE);
  return m ? { key: m[1], color: m[2] ? `#${m[2]}` : "#111111" } : null;
}

/** ตรวจค่าจากที่เก็บ/คำขอ (API) · ผิดรูป = ทิ้งชิ้นนั้น */
export function cleanElements(raw: unknown): PromoElement[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: PromoElement[] = [];
  for (const r of raw.slice(0, EL_MAX)) {
    if (!r || typeof r !== "object") continue;
    const x = r as Record<string, unknown>;
    const kind = x.kind as ElKind;
    if (!["text", "shape", "sticker", "badge", "image"].includes(kind)) continue;
    const el: PromoElement = {
      id: typeof x.id === "string" && x.id ? x.id.slice(0, 40) : newElId(), kind,
      x: r3(num(x.x, -0.5, 1.5, 0.5)), y: r3(num(x.y, -0.5, 1.5, 0.5)), w: r3(num(x.w, 0.01, 3, 0.3)), h: r3(num(x.h, 0.005, 3, 0.1)),
    };
    if (typeof x.name === "string" && x.name.trim()) el.name = x.name.trim().slice(0, 60);
    const rot = num(x.rot, -360, 360, 0); if (rot) el.rot = Math.round(rot);
    const op = num(x.opacity, 0, 1, 1); if (op < 1) el.opacity = r3(op);
    if (x.hidden === true) el.hidden = true;
    if (x.locked === true) el.locked = true;
    if (x.shadow === true) el.shadow = true;
    if (typeof x.text === "string") el.text = x.text.slice(0, 300);
    if (x.fs != null) el.fs = r3(num(x.fs, 0.01, 0.4, 0.06));
    if (x.style && typeof x.style === "object") {
      const s = x.style as Record<string, unknown>; const st: TextStyle = {};
      if (typeof s.color === "string" && HEX.test(s.color)) st.color = s.color;
      if (typeof s.highlight === "string" && HEX.test(s.highlight)) st.highlight = s.highlight;
      for (const k of ["bold", "italic", "underline", "strike", "light"] as const) if (s[k] === true) st[k] = true;
      if (s.align === "left" || s.align === "center" || s.align === "right") st.align = s.align;
      if (typeof s.font === "string" && s.font) st.font = s.font.slice(0, 60);
      if (Object.keys(st).length) el.style = st;
    }
    if (typeof x.shape === "string" && (EL_SHAPES as string[]).includes(x.shape)) el.shape = x.shape as ElShape;
    if (typeof x.fill === "string" && HEX.test(x.fill)) el.fill = x.fill;
    if (x.outline && typeof x.outline === "object") {
      const o = x.outline as Record<string, unknown>;
      if (typeof o.color === "string" && HEX.test(o.color)) el.outline = { color: o.color, width: num(o.width, 0, 0.05, 0.006) };
    }
    if (typeof x.icon === "string" && ICON_RE.test(x.icon)) el.icon = x.icon;
    if (typeof x.image_key === "string" && x.image_key) el.image_key = x.image_key.slice(0, 400);
    if (kind === "image" && x.sprite && typeof x.sprite === "object") {
      const q = x.sprite as Record<string, unknown>;
      const n = Math.round(num(q.n, 1, 120, 1)), cols = Math.round(num(q.cols, 1, 60, 1));
      if (n > 1) el.sprite = { cols, n, fps: r3(num(q.fps, 1, 60, 12)) };
    }
    if (typeof x.anim === "string" && (EL_ANIMS as string[]).includes(x.anim) && x.anim !== "none") el.anim = x.anim as ElAnim;
    if (x.at != null) el.at = Math.round(num(x.at, 0, 120, 0) * 100) / 100;
    if (x.dur != null) el.dur = Math.round(num(x.dur, 0.1, 3, 0.4) * 100) / 100;
    if (typeof x.loop === "string" && (EL_LOOPS as readonly string[]).includes(x.loop) && x.loop !== "none") el.loop = x.loop as ElLoop;
    out.push(el);
  }
  return out;
}

/* ───────── ของพร้อมใช้ในแผงซ้าย (คำค้น kw = ค้นหาของแต่ง ข้อเสนอ 6) ───────── */
export type ElPreset = { key: string; tab: "text" | "shape" | "sticker" | "badge"; label: [string, string]; kw: string; make: () => Omit<PromoElement, "id"> };

const txt = (label: [string, string], kw: string, text: string, fs: number, style: TextStyle, extra: Partial<PromoElement> = {}): ElPreset => ({
  key: `t:${label[1]}`, tab: "text", label, kw, make: () => ({ kind: "text", x: 0.5, y: 0.3, w: 0.8, h: 0.1, text, fs, style, anim: "up", at: 0.2, ...extra }),
});
const shp = (shape: ElShape, fill: string, kw: string, w = 0.3, h?: number): ElPreset => ({
  key: `s:${shape}`, tab: "shape", label: EL_SHAPE_LABEL[shape], kw, make: () => ({ kind: "shape", shape, fill, x: 0.5, y: 0.5, w, h: h ?? w * (9 / 16), anim: "pop", at: 0.1 }),
});
const stk = (key: string, color: string, label: [string, string], kw: string): ElPreset => ({
  key: `k:${key}`, tab: "sticker", label, kw, make: () => ({ kind: "sticker", icon: `i:${key}${color}`, x: 0.78, y: 0.2, w: 0.18, h: 0.1, anim: "pop", at: 0.3 }),
});
const bdg = (text: string, shape: ElShape, fill: string, color: string, label: [string, string], kw: string, rot = 0): ElPreset => ({
  key: `b:${label[1]}`, tab: "badge", label, kw,
  make: () => ({ kind: "badge", text, shape, fill, style: { color, bold: true }, fs: 0.055, x: 0.78, y: 0.16, w: 0.3, h: 0.17, rot, anim: "pop", at: 0.4 }),
});

export const EL_PRESETS: ElPreset[] = [
  txt(["หัวข้อใหญ่", "Big heading"], "หัวข้อ title heading ใหญ่", "หัวข้อใหญ่", 0.09, { bold: true, color: "#111111", align: "center" }),
  txt(["ข้อความรอง", "Subheading"], "ข้อความรอง subtitle รอง", "ข้อความรอง", 0.055, { color: "#333333", align: "center" }, { y: 0.38 }),
  txt(["ตัวเล็ก", "Small text"], "ตัวเล็ก small เล็ก รายละเอียด", "รายละเอียดสั้น ๆ", 0.038, { color: "#444444", align: "center" }, { y: 0.45 }),
  txt(["ตัวเอียงหวาน", "Italic script"], "เอียง italic หวาน หรู", "Special for you", 0.07, { italic: true, color: "#993556", align: "center" }, { y: 0.22 }),
  txt(["ไฮไลต์", "Highlight"], "ไฮไลต์ highlight ลดราคา โปร", "โปรวันนี้", 0.06, { bold: true, color: "#FFFFFF", highlight: "#E11D48", align: "center" }, { y: 0.62 }),
  txt(["นับถอยหลัง", "Countdown"], "นับถอยหลัง countdown เวลา ด่วน", "เหลือ 3 วันเท่านั้น!", 0.05, { bold: true, color: "#B91C1C", align: "center" }, { y: 0.7 }),
  shp("rect", "#FFFFFF", "สี่เหลี่ยม rect กล่อง พื้น", 0.9, 0.2),
  shp("round", "#FFF1F2", "มน rounded การ์ด card", 0.6, 0.25),
  shp("circle", "#FDE68A", "วงกลม circle จุด", 0.35, 0.35 * (9 / 16)),
  shp("star", "#FACC15", "ดาว star", 0.3, 0.3 * (9 / 16)),
  shp("heart", "#F43F5E", "หัวใจ heart รัก วาเลนไทน์ น่ารัก", 0.28, 0.28 * (9 / 16)),
  shp("burst", "#EF4444", "ระเบิด burst ลดราคา sale ป้าย", 0.36, 0.36 * (9 / 16)),
  shp("ribbon", "#E11D48", "ริบบิ้น ribbon แถบ banner", 0.8, 0.09),
  stk("gift", "#E11D48", ["ของขวัญ", "Gift"], "ของขวัญ gift เทศกาล คริสต์มาส"),
  stk("sparkles", "#F59E0B", ["ประกาย", "Sparkles"], "ประกาย sparkle วิบวับ ใหม่"),
  stk("heart", "#F43F5E", ["หัวใจ", "Heart"], "หัวใจ heart รัก น่ารัก"),
  stk("star", "#FACC15", ["ดาว", "Star"], "ดาว star รีวิว"),
  stk("flame", "#F97316", ["ไฟลุก", "Hot"], "ไฟ hot ขายดี ร้อนแรง ลดราคา"),
  stk("tag", "#DC2626", ["ป้ายราคา", "Price tag"], "ป้าย ราคา tag ลดราคา"),
  stk("discount", "#DC2626", ["ส่วนลด", "Discount"], "ส่วนลด discount ลดราคา โปร"),
  stk("percentage", "#DC2626", ["เปอร์เซ็นต์", "Percent"], "เปอร์เซ็นต์ percent ลดราคา"),
  stk("truck", "#2563EB", ["ส่งฟรี", "Free shipping"], "ส่งฟรี ขนส่ง truck shipping"),
  stk("crown", "#CA8A04", ["มงกุฎ", "Crown"], "มงกุฎ crown หรู premium"),
  stk("confetti", "#DB2777", ["คอนเฟตตี", "Confetti"], "คอนเฟตตี confetti ฉลอง เทศกาล"),
  stk("bolt", "#EAB308", ["สายฟ้า", "Flash"], "สายฟ้า flash ด่วน เร็ว"),
  stk("shopping-bag", "#111111", ["ถุงช้อป", "Bag"], "ถุง bag ช้อป shop"),
  stk("snowflake", "#38BDF8", ["เกล็ดหิมะ", "Snowflake"], "หิมะ snow คริสต์มาส หนาว"),
  stk("balloon", "#EC4899", ["ลูกโป่ง", "Balloon"], "ลูกโป่ง balloon ฉลอง วันเกิด"),
  stk("diamond", "#0EA5E9", ["เพชร", "Diamond"], "เพชร diamond หรู premium"),
  stk("hand-finger", "#111111", ["นิ้วชี้", "Pointer"], "นิ้ว ชี้ กด คลิก"),
  bdg("ลด 50%", "burst", "#DC2626", "#FFFFFF", ["ลด 50%", "50% off"], "ลด 50 ลดราคา sale ส่วนลด", -8),
  bdg("ราคาพิเศษ", "round", "#111111", "#FACC15", ["ราคาพิเศษ", "Special price"], "ราคาพิเศษ โปร special"),
  bdg("ใหม่", "circle", "#16A34A", "#FFFFFF", ["ใหม่", "New"], "ใหม่ new มาใหม่"),
  bdg("ขายดี", "ribbon", "#E11D48", "#FFFFFF", ["ขายดี", "Best seller"], "ขายดี best seller hot"),
  bdg("ส่งฟรี", "round", "#2563EB", "#FFFFFF", ["ส่งฟรี", "Free ship"], "ส่งฟรี free shipping"),
  bdg("1 แถม 1", "star", "#F59E0B", "#7C2D12", ["1 แถม 1", "Buy 1 get 1"], "แถม ฟรี buy get"),
];

/** ค้นของแต่ง (ข้อเสนอ 6) — ไม่สนตัวพิมพ์ · คำว่าง = ทั้งหมด */
export function searchPresets(q: string, list: ElPreset[] = EL_PRESETS): ElPreset[] {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  return list.filter((p) => `${p.label[0]} ${p.label[1]} ${p.kw}`.toLowerCase().includes(s));
}

/* ───────── จังหวะโผล่ ───────── */
/** ท่า ณ เวลา t → { alpha, dx, dy, scale } (ยังไม่ถึงเวลา = alpha 0) */
export function elPose(el: PromoElement, t: number): { alpha: number; dx: number; dy: number; scale: number; rot: number } {
  const base = enterPose(el, t);
  const lp = el.loop ?? "none";
  if (lp === "none") return { ...base, rot: 0 };
  // ขยับวนเริ่มหลังโผล่เสร็จ (ไม่ทับท่าโผล่) · รอบละ ~1.2 วิ
  const lt = Math.max(0, t - (el.at ?? 0) - (el.anim && el.anim !== "none" ? (el.dur ?? 0.4) : 0));
  const w = Math.sin(lt * Math.PI * 2 / 1.2);
  if (lp === "pulse") return { ...base, scale: base.scale * (1 + 0.06 * (1 - Math.cos(lt * Math.PI * 2 / 1.2)) / 2), rot: 0 };
  if (lp === "wiggle") return { ...base, rot: 6 * Math.sin(lt * Math.PI * 2 / 0.5) * (lt % 2.4 < 0.6 ? 1 : 0) };
  if (lp === "float") return { ...base, dy: base.dy + 0.012 * w, rot: 0 };
  if (lp === "spin") return { ...base, rot: (lt * 90) % 360 };
  if (lp === "blink") return { ...base, alpha: base.alpha * (0.55 + 0.45 * (0.5 + 0.5 * Math.cos(lt * Math.PI * 2 / 0.9))), rot: 0 };
  return { ...base, rot: 10 * w };   // swing
}
function enterPose(el: PromoElement, t: number): { alpha: number; dx: number; dy: number; scale: number } {
  const a = el.anim ?? "none";
  if (a === "none") return { alpha: 1, dx: 0, dy: 0, scale: 1 };
  const p = clamp((t - (el.at ?? 0)) / (el.dur ?? 0.4), 0, 1);
  const e = 1 - Math.pow(1 - p, 3);
  if (a === "fade") return { alpha: e, dx: 0, dy: 0, scale: 1 };
  if (a === "up") return { alpha: e, dx: 0, dy: (1 - e) * 0.06, scale: 1 };
  if (a === "left") return { alpha: e, dx: (1 - e) * 0.25, dy: 0, scale: 1 };
  if (a === "zoom") return { alpha: e, dx: 0, dy: 0, scale: 0.6 + 0.4 * e };
  const c = 1.70158; const back = p <= 0 ? 0 : 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
  return { alpha: Math.min(1, p * 3), dx: 0, dy: 0, scale: Math.max(0, back) };
}

/* ───────── รูปของชิ้น (แคชในเบราว์เซอร์ · โหลดก่อนวาด) ───────── */
const IMGS = new Map<string, HTMLImageElement>();
export const elementImage = (key: string | undefined) => (key ? IMGS.get(key) ?? null : null);
/** โหลดรูปของชิ้นทั้งหมดไว้ก่อน (จอ/ส่งออก/ทำหลายคลิป) · loader = loadPromoImage (ส่งเข้ามา กัน import วน) */
export async function preloadElementImages(keys: string[], loader: (k: string) => Promise<{ img: HTMLImageElement | null }>): Promise<boolean> {
  let added = false;
  await Promise.all([...new Set(keys)].filter((k) => k && !IMGS.has(k)).map(async (k) => {
    const r = await loader(k); if (r.img) { IMGS.set(k, r.img); added = true; }
  }));
  return added;
}
/** แผ่นภาพขยับอัปไว้โฟลเดอร์นี้ → โหลดขนาดจริง (ย่อแล้วเฟรมจะเบลอ) · รูปอื่น 1200 */
export const SPRITE_FOLDER = "promo-video-sprite";
export const elementLoadWidth = (key: string) => (key.startsWith(`${SPRITE_FOLDER}/`) ? 0 : 1200);
/** ช่องของเฟรม ณ เวลา t ในแผ่นภาพขยับ (วนไม่จบ) */
export function spriteCell(s: { cols: number; n: number; fps: number }, W: number, H: number, t: number) {
  const f = ((Math.floor(t * s.fps + 1e-6) % s.n) + s.n) % s.n, sw = W / s.cols, sh = H / Math.ceil(s.n / s.cols);
  return { sx: (f % s.cols) * sw, sy: Math.floor(f / s.cols) * sh, sw, sh };
}
export const elementImageKeys = (els: PromoElement[] | undefined) => (els ?? []).filter((e) => e.kind === "image" && e.image_key).map((e) => e.image_key!);

/* ───────── วาด ───────── */
function pathShape(ctx: CanvasRenderingContext2D, shape: ElShape, w: number, h: number) {
  const hw = w / 2, hh = h / 2;
  ctx.beginPath();
  if (shape === "rect") { ctx.rect(-hw, -hh, w, h); return; }
  if (shape === "round") { const r = Math.min(w, h) * 0.22; ctx.roundRect(-hw, -hh, w, h, r); return; }
  if (shape === "circle") { ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2); return; }
  if (shape === "star" || shape === "burst") {
    const n = shape === "star" ? 5 : 14, inner = shape === "star" ? 0.45 : 0.78;
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n, k = i % 2 ? inner : 1;
      const px = Math.cos(a) * hw * k, py = Math.sin(a) * hh * k;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath(); return;
  }
  if (shape === "heart") {
    ctx.moveTo(0, hh * 0.9);
    ctx.bezierCurveTo(-hw * 1.1, hh * 0.1, -hw * 0.75, -hh * 1.05, 0, -hh * 0.4);
    ctx.bezierCurveTo(hw * 0.75, -hh * 1.05, hw * 1.1, hh * 0.1, 0, hh * 0.9);
    ctx.closePath(); return;
  }
  const n = Math.min(hh * 0.9, hw * 0.12);   // ribbon: แถบหางเว้า
  ctx.moveTo(-hw, -hh); ctx.lineTo(hw, -hh); ctx.lineTo(hw - n, 0); ctx.lineTo(hw, hh); ctx.lineTo(-hw, hh); ctx.lineTo(-hw + n, 0); ctx.closePath();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/); let line = "";
    for (const wd of words) {
      const test = line + wd;
      if (line && ctx.measureText(test).width > maxW) {
        if (/\s/.test(line) || ctx.measureText(wd).width <= maxW) { out.push(line.trimEnd()); line = wd.trimStart(); }
        else { // ไทยไม่มีช่องว่าง → ตัดตามตัวอักษร
          let cur = line; for (const ch of wd) { if (ctx.measureText(cur + ch).width > maxW && cur) { out.push(cur); cur = ch; } else cur += ch; } line = cur;
        }
      } else line = test;
    }
    out.push(line);
  }
  return out;
}

function fontOf(el: PromoElement, px: number, family: string) {
  const s = el.style ?? {};
  const weight = s.bold ? 800 : s.light ? 300 : 500;
  return `${s.italic ? "italic " : ""}${weight} ${Math.round(px)}px ${family}`;
}

/** กล่องข้อความ (สูง = ตามจำนวนบรรทัด) — ใช้ทั้งตอนวาดและกรอบเลือกบนจอ */
export function measureText(ctx: CanvasRenderingContext2D, el: PromoElement, W: number, family: string): { lines: string[]; px: number; lh: number; h: number } {
  const px = (el.fs ?? 0.06) * W;
  ctx.font = fontOf(el, px, family);
  const lines = wrap(ctx, el.text ?? "", el.w * W);
  const lh = px * 1.25;
  return { lines, px, lh, h: lines.length * lh };
}

function drawText(ctx: CanvasRenderingContext2D, el: PromoElement, W: number, family: string, boxW: number) {
  const s = el.style ?? {};
  const m = measureText(ctx, el, W, family);
  const align = s.align ?? "center";
  ctx.textAlign = align; ctx.textBaseline = "middle";
  const x = align === "left" ? -boxW / 2 : align === "right" ? boxW / 2 : 0;
  m.lines.forEach((ln, i) => {
    const y = -m.h / 2 + m.lh * (i + 0.5);
    const tw = ctx.measureText(ln).width;
    const left = align === "left" ? x : align === "right" ? x - tw : x - tw / 2;
    if (s.highlight) { ctx.fillStyle = s.highlight; ctx.beginPath(); ctx.roundRect(left - m.px * 0.25, y - m.lh / 2, tw + m.px * 0.5, m.lh, m.px * 0.2); ctx.fill(); }
    if (el.outline && el.outline.width > 0) { ctx.lineJoin = "round"; ctx.strokeStyle = el.outline.color; ctx.lineWidth = el.outline.width * W * 2; ctx.strokeText(ln, x, y); }
    ctx.fillStyle = s.color ?? "#111111";
    ctx.fillText(ln, x, y);
    if (s.underline || s.strike) {
      ctx.fillRect(left, s.strike ? y - m.px * 0.05 : y + m.px * 0.42, tw, Math.max(1, m.px * 0.07));
    }
  });
  return m.h;
}

/** วาดชิ้นทั้งหมดของฉาก ณ เวลา t (วินาทีในฉาก) · boxes = กรอบจริง (พิกเซลเฟรม) สำหรับกรอบเลือกบนจอ */
export function drawElements(ctx: CanvasRenderingContext2D, W: number, H: number, t: number, els: PromoElement[] | undefined, family: string, boxes?: Record<string, { x: number; y: number; w: number; h: number }>) {
  if (!els?.length) return;
  for (const el of els) {
    if (el.hidden) continue;
    const pose = elPose(el, t);
    const bw = el.w * W;
    let bh = el.h * H;
    if (el.kind === "text") bh = measureText(ctx, el, W, family).h;
    boxes && (boxes[el.id] = { x: el.x - el.w / 2, y: el.y - bh / H / 2, w: el.w, h: bh / H });
    if (pose.alpha <= 0) continue;
    ctx.save();
    ctx.globalAlpha *= pose.alpha * (el.opacity ?? 1);
    ctx.translate((el.x + pose.dx) * W, (el.y + pose.dy) * H);
    if (el.rot || pose.rot) ctx.rotate((((el.rot ?? 0) + pose.rot) * Math.PI) / 180);
    if (pose.scale !== 1) ctx.scale(pose.scale, pose.scale);
    if (el.shadow) { ctx.shadowColor = "rgba(0,0,0,0.28)"; ctx.shadowBlur = W * 0.02; ctx.shadowOffsetY = W * 0.008; }
    if (el.kind === "shape" || el.kind === "badge") {
      pathShape(ctx, el.shape ?? "round", bw, bh);
      ctx.fillStyle = el.fill ?? "#E11D48"; ctx.fill();
      ctx.shadowColor = "transparent";
      if (el.outline && el.outline.width > 0) { ctx.strokeStyle = el.outline.color; ctx.lineWidth = el.outline.width * W; ctx.stroke(); }
      if (el.kind === "badge" && el.text) drawText(ctx, { ...el, outline: null, w: el.w * 0.82 }, W, family, bw * 0.82);
    } else if (el.kind === "text") {
      drawText(ctx, el, W, family, bw);
    } else if (el.kind === "sticker") {
      const ic = parseIcon(el.icon); const def = ic ? erpIconDef(ic.key) : null;
      if (def) {
        const s = Math.min(bw, bh) / 24;
        ctx.scale(s, s); ctx.translate(-12, -12);
        ctx.strokeStyle = ic!.color; ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.lineJoin = "round";
        for (const d of def.d) ctx.stroke(new Path2D(d));
      }
    } else if (el.kind === "image") {
      const img = elementImage(el.image_key);
      if (img && el.sprite) {
        const { sx, sy, sw, sh } = spriteCell(el.sprite, img.naturalWidth, img.naturalHeight, t);
        const r = Math.min(bw / sw, bh / sh);
        ctx.drawImage(img, sx, sy, sw, sh, (-sw * r) / 2, (-sh * r) / 2, sw * r, sh * r);
      } else if (img) {
        const r = Math.min(bw / img.naturalWidth, bh / img.naturalHeight);
        const dw = img.naturalWidth * r, dh = img.naturalHeight * r;
        ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      } else { ctx.fillStyle = "rgba(0,0,0,0.08)"; ctx.fillRect(-bw / 2, -bh / 2, bw, bh); }
    }
    ctx.restore();
  }
}

/* ───────── จัดวาง (ข้อเสนอ 4) ───────── */
export type AlignCmd = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
/** จัดชิ้นเทียบจอ (ชิ้นเดียว) หรือเทียบกันเอง (หลายชิ้น) · boxH = ความสูงจริงของแต่ละชิ้น (สัดส่วน) */
export function alignElements(els: PromoElement[], ids: string[], cmd: AlignCmd, boxH: (el: PromoElement) => number): PromoElement[] {
  const sel = els.filter((e) => ids.includes(e.id) && !e.locked);
  if (!sel.length) return els;
  const ref = sel.length === 1
    ? { l: 0, r: 1, t: 0, b: 1 }
    : { l: Math.min(...sel.map((e) => e.x - e.w / 2)), r: Math.max(...sel.map((e) => e.x + e.w / 2)), t: Math.min(...sel.map((e) => e.y - boxH(e) / 2)), b: Math.max(...sel.map((e) => e.y + boxH(e) / 2)) };
  return els.map((e) => {
    if (!sel.includes(e)) return e;
    const hh = boxH(e) / 2;
    const p = { ...e };
    if (cmd === "left") p.x = ref.l + e.w / 2;
    if (cmd === "right") p.x = ref.r - e.w / 2;
    if (cmd === "hcenter") p.x = (ref.l + ref.r) / 2;
    if (cmd === "top") p.y = ref.t + hh;
    if (cmd === "bottom") p.y = ref.b - hh;
    if (cmd === "vcenter") p.y = (ref.t + ref.b) / 2;
    p.x = r3(p.x); p.y = r3(p.y);
    return p;
  });
}

/** เว้นระยะเท่ากัน (≥3 ชิ้น) แนวนอน/แนวตั้ง */
export function distributeElements(els: PromoElement[], ids: string[], axis: "x" | "y"): PromoElement[] {
  const sel = els.filter((e) => ids.includes(e.id) && !e.locked).sort((a, b) => a[axis] - b[axis]);
  if (sel.length < 3) return els;
  const a = sel[0][axis], b = sel[sel.length - 1][axis], step = (b - a) / (sel.length - 1);
  const pos = new Map(sel.map((e, i) => [e.id, r3(a + step * i)]));
  return els.map((e) => (pos.has(e.id) ? { ...e, [axis]: pos.get(e.id)! } : e));
}

/** ย้ายชั้น: +1 ขึ้น · -1 ลง · "top" / "bottom" */
export function moveLayer(els: PromoElement[], id: string, to: 1 | -1 | "top" | "bottom"): PromoElement[] {
  const i = els.findIndex((e) => e.id === id); if (i < 0) return els;
  const list = els.slice(); const [el] = list.splice(i, 1);
  const j = to === "top" ? list.length : to === "bottom" ? 0 : clamp(i + to, 0, list.length);
  list.splice(j, 0, el);
  return list;
}

/** ทำซ้ำ (เลื่อนออกนิดหน่อย · ชื่อ id ใหม่) */
export function duplicateElement(els: PromoElement[], id: string): { els: PromoElement[]; id: string | null } {
  const i = els.findIndex((e) => e.id === id); if (i < 0 || els.length >= EL_MAX) return { els, id: null };
  const nid = newElId();
  const copy: PromoElement = { ...els[i], id: nid, x: r3(els[i].x + 0.03), y: r3(els[i].y + 0.03), locked: false };
  const list = els.slice(); list.splice(i + 1, 0, copy);
  return { els: list, id: nid };
}

/* ───────── ชุดของฉาก "ของฉัน" (ข้อเสนอ 3 · เก็บรายคนใน user_ui_prefs ไม่ต้องเพิ่มตาราง) ───────── */
export type MyElementSet = { id: string; name: string; elements: PromoElement[]; at: string };
export const MY_SETS_MAX = 30;
export function parseMySets(raw: unknown): MyElementSet[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MY_SETS_MAX).flatMap((r) => {
    if (!r || typeof r !== "object") return [];
    const x = r as Record<string, unknown>;
    const els = cleanElements(x.elements);
    if (typeof x.id !== "string" || !els?.length) return [];
    return [{ id: x.id, name: typeof x.name === "string" && x.name.trim() ? x.name.trim().slice(0, 60) : "—", elements: els, at: typeof x.at === "string" ? x.at : "" }];
  });
}
/** ใส่ชุดลงฉาก = ชิ้นใหม่ทั้งหมด (id ใหม่) ต่อท้ายชั้นบน · ไม่เกิน EL_MAX */
export function cloneSet(els: PromoElement[], room: number): PromoElement[] {
  return els.slice(0, Math.max(0, room)).map((e) => ({ ...e, id: newElId() }));
}
