/**
 * 🖼 ประกอบภาพตัวอย่างเทมเพลต Photoshop บนเว็บ จากชิ้นส่วนที่ส่งออกจาก PSD จริง (PreviewDoc)
 *   รูป = วางตามมุมช่องจริง + ตารางสี (LUT) จากชั้นปรับสีใน PSD · คำที่แก้ = วาดใหม่ด้วยฟอนต์เว็บในกรอบเดิม · สีหลัก = ย้อมชิ้นที่ชื่อมี {สีหลัก}
 *   ใกล้เคียง ไม่เหมือนเป๊ะ — ไฟล์จริงทำใน Photoshop
 */
import { matchCut, type SceneLit } from "@/lib/photo-harmonize";
import { arrange, shiftQuad, type Move, type PieceLooks, type TplPiece } from "@/lib/studio-tpl-pieces";
import { uploadFontFamily } from "@/lib/gift-card-design";
import { applyTone, colorRole, fontRole, googleCss, hasTone, sceneInk, type AppliedTheme, type ThemeFont } from "@/lib/studio-themes";
import { EDGE_COLORS, EDGE_SIZE, headBox, isHeadText, type Edge, type Rect01 } from "@/lib/studio-lettering";
import { legibility, type Legibility } from "@/lib/studio-legibility";
import { applyGrade, gradeOf, inkOf, type DraftLook, type TextLook } from "@/lib/studio-tpl-look";
import type { JobElement } from "@/lib/studio-tpl-elements";
import { coverRect, type PreviewDoc, type PvPart, type PvText } from "@/lib/studio-psd-templates";

const imgs = new Map<string, Promise<HTMLImageElement>>();
function loadImg(src: string): Promise<HTMLImageElement> {
  let p = imgs.get(src);
  if (!p) {
    if (imgs.size > 160) imgs.clear();
    p = new Promise((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => { imgs.delete(src); no(new Error("image")); }; i.src = src; });
    imgs.set(src, p);
  }
  return p;
}
function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  const g = c.getContext("2d", { willReadFrequently: false });
  if (!g) throw new Error("canvas");
  return [c, g];
}
let fontsLoaded = new Set<string>();
async function loadFonts(css: string | null, texts: PvText[], wordOf: (t: PvText) => string = () => "") {
  if (!css?.startsWith("https://fonts.googleapis.com/")) return;
  if (!fontsLoaded.has(css)) {
    fontsLoaded = new Set(fontsLoaded).add(css);
    await new Promise<void>((ok) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = css; l.onload = () => ok(); l.onerror = () => ok(); document.head.appendChild(l); });
  }
  await Promise.all(texts.map((t) => document.fonts.load(fontOf(t, 60), `${t.sample || "A"}${wordOf(t)}`).catch(() => null)));
}
/** ฟอนต์ของธีม: Google Fonts หรือฟอนต์จากคลังของทีม · คืนชื่อตระกูลที่ใช้วาด */
async function loadThemeFont(f: ThemeFont): Promise<void> {
  if (f.font_id) { const { loadBrandFont } = await import("@/lib/brand-font-loader"); await loadBrandFont(f.font_id, { weight: f.weight }); return; }
  const fake = { font: f.family, weight: f.weight, sample: "AaBb123" } as PvText;
  await loadFonts(googleCss([f]), [fake]);
}
const themed = (t: PvText, f: ThemeFont): PvText => ({ ...t, font: f.font_id ? uploadFontFamily(f.font_id) : f.family, weight: f.weight, italic: false });
const fontOf = (t: PvText, size: number) => `${t.weight} ${size}px "${t.font}", "Kanit", "Noto Serif SC", serif`;

/** ตารางสี 16×16×16 (แผ่น 4×4) แบบไล่ระดับนุ่ม */
export function applyLut(px: Uint8ClampedArray, lut: Uint8ClampedArray): void {
  const at = (r: number, g: number, b: number) => (((b >> 2) * 16 + g) * 64 + (b & 3) * 16 + r) * 4;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 17, g = px[i + 1] / 17, b = px[i + 2] / 17;
    const r0 = r | 0, g0 = g | 0, b0 = b | 0, r1 = Math.min(15, r0 + 1), g1 = Math.min(15, g0 + 1), b1 = Math.min(15, b0 + 1);
    const fr = r - r0, fg = g - g0, fb = b - b0;
    const a = at(r0, g0, b0), c1 = at(r1, g0, b0), c2 = at(r0, g1, b0), c3 = at(r1, g1, b0), c4 = at(r0, g0, b1), c5 = at(r1, g0, b1), c6 = at(r0, g1, b1), c7 = at(r1, g1, b1);
    for (let k = 0; k < 3; k++) {
      const x0 = lut[a + k] * (1 - fr) + lut[c1 + k] * fr, x1 = lut[c2 + k] * (1 - fr) + lut[c3 + k] * fr;
      const y0 = lut[c4 + k] * (1 - fr) + lut[c5 + k] * fr, y1 = lut[c6 + k] * (1 - fr) + lut[c7 + k] * fr;
      px[i + k] = (x0 * (1 - fg) + x1 * fg) * (1 - fb) + (y0 * (1 - fg) + y1 * fg) * fb;
    }
  }
}

/** ตัวเอียงใน PSD คือ "ตัวตรงที่ถูกดันเอียง" (faux italic) ไม่ใช่ฟอนต์ italic จริง — ใช้ฟอนต์ italic แล้วทรงตัวเลขเพี้ยน */
const SKEW = 0.21;
/** ตัวหนังสือที่แก้คำ → วาดในกรอบเดิม: สูงตัวอักษรเท่าเดิม · หัวเรื่อง/สติกเกอร์ยืดหดให้พอดีความกว้างเดิม (เหมือนสคริปต์ใน Photoshop) */
function drawText(g: CanvasRenderingContext2D, t: PvText, words: string, color: string, bare: boolean, nt: PvText = t, themeTrack = 0, lk: TextLook = {}, sheet: [number, number] = [720, 960]): TextBoxAt {
  const track = lk.track ?? themeTrack, sz = (lk.size ?? 100) / 100, align = lk.align ?? t.align, anchor = lk.align ?? t.anchor, skew = lk.italic ?? nt.italic ? SKEW : 0;
  const th = (t.rot * Math.PI) / 180, cos = Math.abs(Math.cos(th)), sin = Math.abs(Math.sin(th)), det = cos * cos - sin * sin;
  const [bx, by, bw, bh] = t.box;
  const w = Math.abs(det) < 0.2 ? bw : (bw * cos - bh * sin) / det, h = Math.abs(det) < 0.2 ? bh : (bh * cos - bw * sin) / det;
  const spaced = (px: number) => { (g as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${px}px`; };
  const meas = (str: string, f: PvText) => {
    g.font = fontOf(f, 100); g.textAlign = "left"; g.textBaseline = "alphabetic";
    const ls = str.split("\n").map((l) => ({ l, m: g.measureText(l || " ") }));
    const sk = f === t ? (t.italic ? SKEW : 0) : skew;
    const wid = Math.max(...ls.map((x) => x.m.actualBoundingBoxRight + x.m.actualBoundingBoxLeft + sk * (x.m.actualBoundingBoxAscent + x.m.actualBoundingBoxDescent)));
    return { ls, wid, up: ls[0].m.actualBoundingBoxAscent, down: ls[ls.length - 1].m.actualBoundingBoxDescent, cap: g.measureText("H").actualBoundingBoxAscent };
  };
  spaced(0); const a = meas(t.sample, t), ntx = nt === t ? { ...t } : nt; spaced(track); const b = meas(words, ntx);
  // ขนาดจากความกว้างของคำเดิม (แม่นกว่าความสูง) · ความสูงบรรทัดจากกรอบเดิม
  const size = a.wid > 0 ? w / a.wid : 1;
  const sy = t.lines === 1 && a.up + a.down > 0 ? Math.min(2.2, h / (a.up + a.down)) : size;
  const lead = (t.lines > 1 ? (h / sy - a.up - a.down) / (t.lines - 1) : 110) * ((lk.leading ?? 100) / 100);
  let kx = size, ky = sy;
  if (t.max && b.wid > 0) { const k = Math.min(t.max / (b.wid * size), 1); kx *= k; ky *= k; }
  else if (t.fit && b.wid > 0) { const k = Math.min(w / (b.wid * size), /หัวเรื่อง/.test(t.id) ? 1.35 : 1); kx *= k; ky *= k; }
  // ฟอนต์ของธีมกว้างกว่าเดิมมาก → ย่อไม่ให้ชนชิ้นข้าง ๆ (กติกาเดียวกับ setText ใน throw.jsx)
  else if (nt !== t && b.wid * size > w * 1.12 && words === t.sample) { const k = (w * 1.12) / (b.wid * size); kx *= k; ky *= k; }
  const H0 = (b.up + b.down + lead * (b.ls.length - 1)) * ky;
  kx *= sz; ky *= sz;
  const W = b.wid * kx, H = H0 * sz, ox = bx + bw / 2 + (lk.x ?? 0) * sheet[0], oy = by + bh / 2 + (lk.y ?? 0) * sheet[1], turn = ((lk.rot ?? 0) * Math.PI) / 180;
  g.save();
  g.translate(ox, oy); g.rotate(th);
  const x0 = anchor === "center" ? -W / 2 : anchor === "right" ? w / 2 - W : -w / 2, y1 = t.lines > 1 || b.ls.length > 1 ? -h / 2
    // กติกาเดียวกับ fill ใน throw.jsx: หัวเรื่องบนยึดขอบล่าง · หัวเรื่องล่าง/สติกเกอร์ยึดขอบบน
    : t.fit ? (/บน/.test(t.id) ? h / 2 - H0 : -h / 2) : -H0 / 2, y0 = y1 + (H0 - H) / 2;
  const mx = x0 + W / 2, my = y0 + H / 2;
  if (turn) { g.translate(mx, my); g.rotate(turn); g.translate(-mx, -my); }
  const stroke = lk.stroke === undefined ? t.stroke : lk.stroke > 0 ? { w: (lk.stroke / 1000) * sheet[0], color: lk.strokeColor ?? "#ffffff" } : undefined, unit = sheet[0] / 720;
  g.translate(x0, y0); g.scale(kx, ky); g.font = fontOf(nt, 100);
  b.ls.forEach(({ l, m }, i) => {
    const lw = m.actualBoundingBoxRight + m.actualBoundingBoxLeft, x = (align === "center" ? (b.wid - lw) / 2 : align === "right" ? b.wid - lw : 0) + m.actualBoundingBoxLeft, y = b.up + i * lead;
    g.save();
    if (skew) g.transform(1, 0, -skew, 1, skew * (y + m.actualBoundingBoxDescent), 0);
    if (!bare && lk.shadow) { g.shadowColor = "rgba(0,0,0,.5)"; g.shadowBlur = lk.shadow * 1.4 * unit; g.shadowOffsetY = lk.shadow * 0.5 * unit; }
    else if (!bare && t.shadow && lk.shadow === undefined) { g.shadowColor = "rgba(0,0,0,.35)"; g.shadowBlur = 14; g.shadowOffsetY = 5; }
    if (!bare && stroke) { g.lineJoin = "round"; g.strokeStyle = t.outline && lk.color && !lk.strokeColor ? lk.color : stroke.color; g.lineWidth = (stroke.w * (t.outline ? 1 : 2)) / Math.sqrt(Math.abs(kx * ky)); g.strokeText(l, x, y); g.shadowColor = "transparent"; }
    if (bare || !t.outline) { g.fillStyle = color; g.fillText(l, x, y);
      // ตัวหนาแบบเดียวกับ Faux Bold: ขยายเส้นออกด้วยสีเดียวกัน
      if (lk.bold) { g.shadowColor = "transparent"; g.lineJoin = "round"; g.strokeStyle = color; g.lineWidth = 3.4; g.strokeText(l, x, y); }
      if (lk.underline) { g.shadowColor = "transparent"; g.fillRect(x - m.actualBoundingBoxLeft, y + 9, lw, 5); } }
    g.restore();
  });
  g.restore();
  return { x: (ox + mx * Math.cos(th) - my * Math.sin(th)) / sheet[0], y: (oy + mx * Math.sin(th) + my * Math.cos(th)) / sheet[1], w: W / sheet[0], h: H / sheet[1], rot: t.rot + (lk.rot ?? 0) };
}
/** คำที่วาดใหม่อยู่ตรงไหนจริง (สัดส่วนของแผ่น · จุดกลาง) */
export type TextBoxAt = { x: number; y: number; w: number; h: number; rot: number };

/** ช่องไดคัต: รูปพื้นใสวางชิดล่างกลางช่อง + เบลอเคลื่อนไหวแนวนอน — ตัวเลขต้องตรงกับ putCut/motion ใน throw.jsx (CUTW · CUTH · BLURW) */
export const CUT_W = 0.66, CUT_H = 0.8, BLUR_W = 0.13;
export function cutRect(iw: number, ih: number, W: number, H: number, zoom: number): { x: number; y: number; w: number; h: number } {
  const k = (Math.min((W * CUT_W) / iw, (H * CUT_H) / ih) * zoom) / 100, w = iw * k, h = ih * k;
  return { x: (W - w) / 2, y: H - h, w, h };
}
/** ตัดขอบใสออกก่อนวัดขนาด (Photoshop ทำเหมือนกัน) — หาจากภาพย่อ พอสำหรับภาพตัวอย่าง */
export function opaqueBox(im: HTMLImageElement): { x: number; y: number; w: number; h: number } {
  const iw = im.naturalWidth, ih = im.naturalHeight, k = Math.min(1, 300 / Math.max(iw, ih)), w = Math.max(1, Math.round(iw * k)), h = Math.max(1, Math.round(ih * k));
  const [, g] = canvas(w, h); g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? { x: 0, y: 0, w: iw, h: ih } : { x: x0 / k, y: y0 / k, w: (x1 - x0 + 1) / k, h: (y1 - y0 + 1) / k };
}
/** รูปที่โยนเข้ามาในช่องของฉาก 3 มิติ → เข้าแสงและสีของฉาก (จำผลไว้ พิมพ์คำแล้วไม่ต้องคำนวณใหม่) */
const litDone = new Map<string, ImageData>();
function lightUp(c: HTMLCanvasElement, g: CanvasRenderingContext2D, src: string, color: string, lit: SceneLit) {
  const key = [src, color, lit, c.width, c.height].join("|"), had = litDone.get(key);
  if (had) { g.putImageData(had, 0, 0); return; }
  const d = g.getImageData(0, 0, c.width, c.height), r = matchCut({ data: d.data, w: c.width, h: c.height }, color, lit);
  if (!r) return;
  d.data.set(r); g.putImageData(d, 0, 0);
  if (litDone.size > 24) litDone.clear();
  litDone.set(key, d);
}
function drawCut(g: CanvasRenderingContext2D, im: HTMLImageElement, W: number, H: number, zoom: number, blur: number, light?: (c: HTMLCanvasElement, k: CanvasRenderingContext2D) => void) {
  const o = opaqueBox(im), r = cutRect(o.w, o.h, W, H, zoom), a = Math.max(0, Math.min(100, blur)) / 100;
  const [pc, pg] = canvas(W, H); pg.drawImage(im, o.x, o.y, o.w, o.h, r.x, r.y, r.w, r.h); light?.(pc, pg);
  if (a >= 0.02) {
    const dist = a * BLUR_W * W, n = Math.max(6, Math.min(28, Math.round(dist / 2))), [mc, mk] = canvas(W, H);
    mk.globalCompositeOperation = "lighter"; mk.globalAlpha = 1 / n;
    for (let i = 0; i < n; i++) mk.drawImage(pc, (i / (n - 1) - 0.5) * dist, 0);
    g.drawImage(mc, 0, 0); g.globalAlpha = 1 - 0.75 * a;
  }
  g.drawImage(pc, 0, 0); g.globalAlpha = 1;
}

/** วาดแบบเบลอ: ใช้ตัวกรองของเบราว์เซอร์ · Safari ไม่มี → ย่อแล้วขยาย */
function softDraw(g: CanvasRenderingContext2D, c: HTMLCanvasElement, r: number) {
  if (r < 0.5) { g.drawImage(c, 0, 0); return; }
  if (typeof g.filter === "string") { g.filter = `blur(${r}px)`; g.drawImage(c, 0, 0); g.filter = "none"; return; }
  const k = Math.max(0.04, 1 / (1 + r)), [sc, sg] = canvas(c.width * k, c.height * k);
  sg.imageSmoothingQuality = "high"; sg.drawImage(c, 0, 0, sc.width, sc.height); g.imageSmoothingQuality = "high"; g.drawImage(sc, 0, 0, c.width, c.height);
}

export type CutInput = { blur?: number; zoom?: number };
/** ชั้นเดียวของแผ่นอัลบั้ม: z = พื้น/คน/ตัวหนังสือ · pad = เนื้อที่เผื่อซ้ายขวาให้คนล้นไปแผ่นข้าง ๆ (พิกเซลของภาพตัวอย่าง) */
export type RenderLayerOnly = { z: "bg" | "people" | "text"; pad: number };
/** ชิ้นส่วนที่วางเพิ่ม เรียงหลัง → หน้า */
export type ElementArt = Pick<JobElement, "x" | "y" | "w" | "rot" | "ratio" | "opacity" | "flip" | "back"> & { src: string };
/** หน้าตาคำของขนาดนี้ + สีต่อส่วน + โทนทั้งภาพ (อัลบั้มไม่ส่ง = กติกาเดิม) */
export type RenderLook = Pick<DraftLook, "colors" | "tone" | "lut" | "photoOnly"> & { texts: Record<string, TextLook>; /** ชิ้นตกแต่งของแบบที่ย้าย/ซ่อน */ pieces?: PieceLooks; /** เพชรสีที่เปลี่ยน */ swatches?: Record<string, string> };
export const photoBoxKey = (slot: string) => `รูป:${slot}`;
/** กรอบพอดีเนื้อรูปที่มองเห็น (ช่องของคนตัดพื้นใหญ่กว่าตัวคนมาก) · ย่อก่อนนับ = ละเอียดราว 1/300 ของแผ่น */
function tightBox(c: HTMLCanvasElement, pad: number, w: number, h: number): TextBoxAt | null {
  const W = 300, H = Math.max(1, Math.round((W * h) / w)), [, g] = canvas(W, H);
  g.drawImage(c, pad, 0, w, h, 0, 0, W, H);
  const a = g.getImageData(0, 0, W, H).data; let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a[(y * W + x) * 4 + 3] > 60) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; }
  return x1 < 0 ? null : { x: (x0 + x1 + 1) / 2 / W, y: (y0 + y1 + 1) / 2 / H, w: (x1 + 1 - x0) / W, h: (y1 + 1 - y0) / H, rot: 0 };
}
export type RenderInput = { /** ชิ้นตกแต่งของขนาดนี้ (มากับเทมเพลต) */ pieces?: readonly TplPiece[]; elements?: ElementArt[]; look?: RenderLook | null; /** กรอบจริงของคำที่วาดใหม่ และของรูปตัดพื้น/รูปในกรอบ (key = photoBoxKey) */ onTexts?: (b: Record<string, TextBoxAt>) => void; photos: Record<string, string>; words: Record<string, string>; color: string | null; defaultColor: string | null; theme?: AppliedTheme | null; cuts?: Record<string, CutInput>; /** ตัวหนังสือแต่งแทนหัวเรื่อง */ lettering?: { src: string; rect: Rect01; front: boolean; edge?: Edge | null } | null; /** ตัวหนังสือแต่งอ่านออกไหมบนพื้นจริงใต้มัน */ onLook?: (x: Legibility | null) => void };
/** ตัวหนังสือแต่งพร้อมขอบ (ถ้าเลือก) บนผืนขนาดเท่าแผ่น · ขอบหนาเท่ากับที่แผงใส่ใน Photoshop */
function letterSheet(art: HTMLImageElement, l: NonNullable<RenderInput["lettering"]>, W: number, H: number): HTMLCanvasElement {
  const [c, g] = canvas(W, H), at = [l.rect.x * W, l.rect.y * H, l.rect.w * W, l.rect.h * H] as const; g.imageSmoothingQuality = "high";
  if (l.edge) {
    const [s, k] = canvas(W, H), r = EDGE_SIZE * Math.min(W, H); k.drawImage(art, ...at); k.globalCompositeOperation = "source-in"; k.fillStyle = EDGE_COLORS[l.edge]; k.fillRect(0, 0, W, H);
    for (const q of [r, r / 2]) for (let i = 0; i < 24; i++) g.drawImage(s, Math.cos((i * Math.PI) / 12) * q, Math.sin((i * Math.PI) / 12) * q);
  }
  g.drawImage(art, ...at);
  return c;
}
/** ย่อเฉพาะกรอบตัวหนังสือของทั้งสองผืน (ขนาดเท่ากัน) มาเทียบสี */
export function lookAt(art: HTMLCanvasElement, bg: HTMLCanvasElement, r: Rect01): Legibility | null {
  const W = art.width, H = art.height, x = Math.max(0, r.x * W), y = Math.max(0, r.y * H), w = Math.min(W, (r.x + r.w) * W) - x, h = Math.min(H, (r.y + r.h) * H) - y;
  if (w < 4 || h < 4) return null;
  const k = Math.min(1, 200 / Math.max(w, h)), px = (c: HTMLCanvasElement) => { const [o, g] = canvas(w * k, h * k); g.imageSmoothingQuality = "high"; g.drawImage(c, x, y, w, h, 0, 0, o.width, o.height); return g.getImageData(0, 0, o.width, o.height); };
  return legibility(px(art), px(bg));
}
/** กรอบหัวเรื่องเดิมของแบบ (พิกเซลของภาพตัวอย่าง) · ไม่มีหัวเรื่อง = null */
export const headBoxOf = (doc: PreviewDoc) => headBox(doc.layers.flatMap((l) => (l.t === "art" && l.text && /หัวเรื่อง/.test(l.text.id) ? [l.text.box] : [])), doc.h);

/** วาดลงผืนผ้าใบ out · เรียกซ้ำได้ (ส่ง alive = false เมื่อมีรอบใหม่) · คืนเลขช่องรูปที่โหลดไม่ได้ */
export async function renderPreview(out: HTMLCanvasElement, doc: PreviewDoc, v: RenderInput, alive: () => boolean, only?: RenderLayerOnly): Promise<string[]> {
  const rows = arrange(only ? doc.layers.filter((l) => l.t !== "tint" && (l.z ?? "bg") === only.z) : doc.layers, v.pieces, v.look?.pieces), lt = only && only.z !== "text" ? null : v.lettering ?? null;
  const isHead = (l: PreviewDoc["layers"][number]) => isHeadText((l.t === "art" ? l.text?.id : l.mask?.text?.id) ?? "");
  // ตัวหนังสือแต่งอยู่ชั้นเดียวกับหัวเรื่องบนสุด (หรือหน้าสุดถ้าเลือก) — กติกาเดียวกับ isgLettering ใน host.jsx
  const base = rows.map((r) => r.l), topHead = base.reduce((m, l, i) => (l.t === "art" && /หัวเรื่อง/.test(l.text?.id ?? "") ? i : m), -1), under = lt && !lt.front && topHead >= 0 ? base.slice(0, topHead).filter((l) => !isHead(l)).length : null;
  const shown = lt ? rows.filter((r) => !isHead(r.l)) : rows, layers = shown.map((r) => r.l), pad = only?.pad ?? 0, full = doc.w + pad * 2;
  const sheet = () => { const r = canvas(full, doc.h); r[1].translate(pad, 0); return r; };
  const texts = layers.flatMap((l) => (l.t === "art" ? [l.text] : [l.mask?.text])).filter((x): x is PvText => !!x);
  const th = v.theme ?? null;
  const L = v.look ?? null, at: Record<string, TextBoxAt> = {}, sheetSize: [number, number] = [doc.w, doc.h];
  const lkOf = (x?: PvText): TextLook => (x && L?.texts[x.id]) || {};
  const fontFor = (x: PvText): PvText => { const own = lkOf(x).font; if (own) return themed(x, own); const r = th && fontRole(x.id, x.font); return r ? themed(x, th[r]) : x; };
  const trackFor = (x: PvText) => (th && fontRole(x.id, x.font) === "head" ? th.spacing : 0);
  // สีของชิ้น: สีที่เลือกเอง > สีของธีม > สีของแบบ
  const main0 = v.color ?? th?.colors.main ?? null;
  const colorOf = (id: string | undefined, isMain?: boolean): string | null => { const r = id ? colorRole(id) : isMain ? "main" : null; return !r ? null : r === "main" ? main0 : th?.colors[r] ?? (isMain ? main0 : null); };
  // {ตัดพื้น}: เปลี่ยนเฉพาะเมื่อฉากข้ามจากเข้มเป็นสว่าง (หรือกลับกัน)
  const ink = main0 && (!v.defaultColor || sceneInk(main0) !== sceneInk(v.defaultColor)) ? sceneInk(main0) : null;
  const inkFor = (x: PvText, con?: boolean) => (L ? inkOf({ id: x.id, color: x.color, con }, L.texts[x.id], { theme: th, color: v.color, defaultColor: v.defaultColor, colors: L.colors }) : null);
  // ตั้งอะไรที่ไม่ใช่แค่สี = ต้องวาดคำใหม่ · คำที่มีขอบอยู่แล้วและเปลี่ยนสี ก็ต้องวาดใหม่ (ย้อมทั้งชิ้นขอบจะเปลี่ยนสีตาม)
  const restyled = (x: PvText) => Object.keys(lkOf(x)).some((k) => k !== "color" && k !== "role" && k !== "opacity" && k !== "hide") || (!!x.stroke && !!inkFor(x));
  const wordOf = (x: PvText) => v.words[x.id] ?? x.sample;
  // มีธีม = วาดตัวหนังสือที่เปลี่ยนฟอนต์/สีคำกลางใหม่ทั้งหมด
  const changed = (x?: PvText) => !!x && (restyled(x) || (v.words[x.id] != null && v.words[x.id] !== x.sample) || (!!th && (!!fontRole(x.id, x.font) || colorRole(x.id) === "mid")));
  if (texts.some(changed)) await loadFonts(doc.fontsCss, texts.filter(changed), wordOf);
  if (th) await Promise.all([loadThemeFont(th.head), loadThemeFont(th.script)]);
  await Promise.all([...new Map(texts.flatMap((x) => { const f = lkOf(x).font; return f ? [[`${f.font_id}|${f.family}|${f.weight}`, f] as const] : []; })).values()].map((f) => loadThemeFont(f).catch(() => {})));
  const bad: string[] = [];
  const parts = layers.flatMap((l) => (l.t === "swatch" ? [] : l.t === "art" ? [l.src] : [l.mask?.src, l.t === "photo" ? l.lut : undefined])).filter((x): x is string => !!x);
  await Promise.all(parts.map(loadImg));
  const photo = new Map<string, HTMLImageElement>();
  await Promise.all([...new Set(layers.filter((l) => l.t === "photo").map((l) => (l as { slot: string }).slot))].map(async (n) => {
    try { photo.set(n, await loadImg(v.photos[n] || doc.samples[n])); } catch { bad.push(n); photo.set(n, await loadImg(doc.samples[n])); }
  }));
  const art = lt ? await loadImg(lt.src) : null;
  // ชิ้นส่วน: "หลังรูป" อยู่ใต้รูปช่องล่างสุดพอดี · ที่เหลืออยู่หน้าสุด — กติกาเดียวกับ isgElements ใน host.jsx · โหลดไม่ได้ = ข้ามชิ้นนั้น
  const els = only ? [] : await Promise.all((v.elements ?? []).map(async (e) => ({ e, im: await loadImg(e.src).catch(() => null) })));
  const firstPhoto = layers.findIndex((l) => l.t === "photo" && l.shadow == null);
  if (!alive()) return bad;
  const [buf, g] = canvas(full, doc.h);
  const putArt = () => { if (!art || !lt) return; const s = letterSheet(art, lt, doc.w, doc.h); if (!only) v.onLook?.(lookAt(s, buf, lt.rect)); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.drawImage(s, 0, 0); };
  const putEls = (back: boolean) => { for (const { e, im } of els) {
    if (!im || e.back !== back) continue;
    const w = e.w * doc.w, h = w / e.ratio;
    g.save(); g.globalCompositeOperation = "source-over"; g.globalAlpha = e.opacity / 100; g.imageSmoothingQuality = "high"; g.translate(e.x * doc.w, e.y * doc.h); g.rotate((e.rot * Math.PI) / 180); if (e.flip) g.scale(-1, 1); g.drawImage(im, -w / 2, -h / 2, w, h); g.restore();
  } };
  if (!only) { g.fillStyle = "#fff"; g.fillRect(0, 0, doc.w, doc.h); }
  const grade = gradeOf(L), graded = new Map<string, HTMLCanvasElement>(), placed = new Map<string, HTMLCanvasElement>();
  const shape = async (c: CanvasRenderingContext2D, p: PvPart) => { if (changed(p.text)) drawText(c, p.text as PvText, wordOf(p.text as PvText), "#000", true, fontFor(p.text as PvText), trackFor(p.text as PvText), lkOf(p.text), sheetSize); else c.drawImage(await loadImg(p.src), p.x, p.y, p.w, p.h); };
  // ชิ้นที่ย้าย/ย่อขยาย: เลื่อนทั้งชั้นรอบจุดยึด (รูปบนแท่นเลื่อนตามแต่ไม่เปลี่ยนขนาด)
  const shift = (k: CanvasRenderingContext2D, m?: Move) => { if (m) { k.translate((m.ax * (1 - m.k) + m.dx) * doc.w, (m.ay * (1 - m.k) + m.dy) * doc.h); k.scale(m.k, m.k); } };
  for (const [idx, { l, m: mv }] of shown.entries()) {
    if (under === idx) putArt();
    if (idx === firstPhoto) putEls(true);
    // คำที่ลบออก: ไม่วาดทั้งคำและรูปที่อยู่ในตัวอักษร (ใน Photoshop = ปิดตาเลเยอร์คำ)
    if (lkOf(l.t === "art" ? l.text : l.mask?.text).hide) continue;
    if (l.t === "swatch") {
      // สี่เหลี่ยมมนหมุน 45° (มุมมน 13% ของด้าน เท่ากับใน PSD) · กรอบนอก = 1.3066 เท่าของด้าน
      const q = l.w / 1.3066; g.save(); g.globalAlpha = l.opacity; g.globalCompositeOperation = "source-over"; g.fillStyle = L?.swatches?.[l.id] ?? l.color; g.translate(l.x + l.w / 2, l.y + l.h / 2); g.rotate(Math.PI / 4); g.beginPath(); g.roundRect(-q / 2, -q / 2, q, q, q * 0.13); g.fill(); g.restore();
      continue;
    }
    if (l.t === "art") {
      const [c, k] = sheet();
      const fix = l.text ? inkFor(l.text, l.con) : null, own = colorOf(l.text?.id, l.main), color = fix ?? (l.con ? ink : own && own !== v.defaultColor ? own : null), tx = l.text as PvText;
      if (changed(l.text)) at[tx.id] = drawText(k, tx, wordOf(tx), color || tx.color, false, fontFor(tx), trackFor(tx), lkOf(tx), sheetSize);
      else {
        k.save(); k.imageSmoothingQuality = "high"; if (!l.over) shift(k, mv); k.drawImage(await loadImg(l.src), l.x, l.y, l.w, l.h); k.restore();
        // ตัวอักษรที่มีขอบสติกเกอร์ ข้างในถูกรูปทับอยู่แล้ว ไม่ต้องย้อม (ไม่งั้นขอบขาวเปลี่ยนสี)
        if ((l.main || l.con || fix) && color && !l.text?.stroke) { k.globalCompositeOperation = "source-in"; k.fillStyle = color; k.fillRect(-pad, 0, full, doc.h); }
      }
      if (l.over) { const m = placed.get(l.over); if (!m) continue; k.globalCompositeOperation = "destination-in"; k.drawImage(m, -pad, 0); }
      g.globalAlpha = l.opacity * ((lkOf(l.text).opacity ?? 100) / 100); g.globalCompositeOperation = l.blend; g.drawImage(c, 0, 0);
    } else if (l.t === "photo") {
      const q = shiftQuad(mv, l.quad, doc.w, doc.h), cw = Math.hypot(q[2] - q[0], q[3] - q[1]), ch = Math.hypot(q[6] - q[0], q[7] - q[1]);
      // เงา = รูปเดียวกับช่องจริง ถูกกด/เอียง → ใช้สัดส่วนของช่องจริงตอนจัดรูป แล้วค่อยบิดตามมุม
      const real = l.shadow != null ? layers.find((x) => x.t === "photo" && x.slot === l.slot && x.shadow == null) : null, rq = real && real.t === "photo" ? real.quad : null;
      const w = rq ? Math.hypot(rq[2] - rq[0], rq[3] - rq[1]) : cw, h = rq ? Math.hypot(rq[6] - rq[0], rq[7] - rq[1]) : ch;
      const key = `${l.slot}|${l.lut ? l.lut.length + l.lut.slice(-80) : ""}`;
      let src = graded.get(key);
      if (!src) {
        const im = photo.get(l.slot) as HTMLImageElement, W = Math.min(1100, Math.round(w)), H = Math.round((W * h) / w);
        const [pc, pg] = canvas(W, H);
        if (l.cut != null) {
          // ภาพตัวอย่างของแบบเข้าแสงมาแล้ว · ปรับเฉพาะรูปที่โยนเข้ามา
          const c = v.cuts?.[l.slot], lit = l.lit ?? (real?.t === "photo" ? real.lit : undefined), own = bad.includes(l.slot) ? null : v.photos[l.slot];
          drawCut(pg, im, W, H, c?.zoom ?? 100, c?.blur ?? l.cut, lit && own ? (x, k) => lightUp(x, k, `${own}|${c?.zoom ?? 100}`, main0 || v.defaultColor || "#b3121b", lit) : undefined); }
        else { const r = coverRect(im.naturalWidth, im.naturalHeight, W, H); pg.drawImage(im, r.sx, r.sy, r.sw, r.sh, 0, 0, W, H); }
        // โทนของธีมอยู่ในช่องรูป ก่อนชั้นเกรดสีของแบบ (ลำดับเดียวกับใน PSD)
        if (grade?.photoOnly) { const d = pg.getImageData(0, 0, W, H); applyGrade(d.data, grade); pg.putImageData(d, 0, 0); }
        else if (th && hasTone(th.tone) && !grade) { const d = pg.getImageData(0, 0, W, H); applyTone(d.data, th.tone); pg.putImageData(d, 0, 0); }
        if (l.lut) {
          const [, lg] = canvas(64, 64); lg.drawImage(await loadImg(l.lut), 0, 0);
          const d = pg.getImageData(0, 0, W, H); applyLut(d.data, lg.getImageData(0, 0, 64, 64).data); pg.putImageData(d, 0, 0);
        }
        src = pc; graded.set(key, pc);
      }
      const [c, k] = sheet();
      k.setTransform((q[2] - q[0]) / src.width, (q[3] - q[1]) / src.width, (q[6] - q[0]) / src.height, (q[7] - q[1]) / src.height, q[0] + pad, q[1]);
      k.drawImage(src, 0, 0); k.setTransform(1, 0, 0, 1, 0, 0);
      if (l.mask) { const [mc, mk] = sheet(); if (l.pc) shift(mk, mv); await shape(mk, l.mask); k.globalCompositeOperation = "destination-in"; k.drawImage(mc, 0, 0); }
      if (l.shadow != null) {
        k.globalCompositeOperation = "source-in"; k.fillStyle = l.tint ?? "#5a3a30"; k.fillRect(0, 0, c.width, c.height);
        g.globalAlpha = l.opacity; g.globalCompositeOperation = "multiply"; softDraw(g, c, l.shadow);
      } else {
        placed.set(l.slot, c);
        if (v.onTexts && (l.cut != null || l.mask) && !(l.pc && at[photoBoxKey(l.slot)])) { const b = tightBox(c, pad, doc.w, doc.h); if (b) at[photoBoxKey(l.slot)] = b; }
        g.globalAlpha = l.opacity; g.globalCompositeOperation = "source-over"; g.drawImage(c, 0, 0);
      }
    } else {
      const [c, k] = sheet();
      await shape(k, l.mask); k.globalCompositeOperation = "source-in"; k.fillStyle = main0 || v.defaultColor || "#1e6fe0"; k.fillRect(-pad, 0, full, doc.h);
      g.globalAlpha = l.opacity; g.globalCompositeOperation = l.blend; g.drawImage(c, 0, 0);
    }
    if (!alive()) return bad;
  }
  if (lt && (under === null || under >= layers.length)) putArt();
  if (firstPhoto < 0) putEls(true);
  // โทนทั้งภาพ: ทับฉาก สินค้า และคำ แต่อยู่ใต้ชิ้นส่วนที่วางเพิ่ม (ลำดับเดียวกับ isgTone ใน host.jsx)
  if (grade && !grade.photoOnly) { const d = g.getImageData(0, 0, buf.width, buf.height); applyGrade(d.data, grade); g.putImageData(d, 0, 0); }
  putEls(false);
  v.onTexts?.(at);
  out.width = full; out.height = doc.h;
  out.getContext("2d")?.drawImage(buf, 0, 0);
  return bad;
}
