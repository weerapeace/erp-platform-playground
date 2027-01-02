/**
 * 🔤 วาดตัวหนังสือแต่งแบนเนอร์ในเบราว์เซอร์ (พื้นใส) — กติกาจัดบรรทัด/ฟอนต์/สี อยู่ที่ lib/studio-lettering.ts
 *   วัดจากขอบหมึกจริงของตัวอักษร สระและวรรณยุกต์ไทยจึงไม่ชนบรรทัดอื่น · รอยพู่กันใช้เลขสุ่มชุดเดิมเสมอ วาดใหม่กี่ครั้งก็เหมือนเดิม
 */
import { r2ImageUrl } from "@/lib/r2-image";
import { ART_ROLES, artStyle, decorPic, isMetalDecor, splitDecor } from "@/lib/studio-lettering-styles";
import { drawArt, withDecor } from "./lettering-art";
import { loadMetal, withGlow, withMetalDecor } from "./lettering-metal";
import { GOLD, GOLD_STOPS, LETTERING_CSS, colorHex, cssFontOf, layoutLettering, letteringStyle, type FontRoleKey, type Ink, isGreen, keyGreen } from "@/lib/studio-lettering";

export type LetteringDraft = { line1: string; line2: string; style_key: string; color: string; decor: string | null };
const cssFont = cssFontOf;

const pics = new Map<string, HTMLImageElement>();
/** รูปของทีมที่ใช้เป็นรูปประกอบ (โหลดก่อนวาด) */
async function loadPic(key: string): Promise<boolean> {
  if (pics.has(key)) return true;
  return new Promise((ok) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => { pics.set(key, i); ok(true); }; i.onerror = () => ok(false); i.src = r2ImageUrl(key, 900) ?? ""; });
}
let css: Promise<void> | null = null;
/** โหลดฟอนต์ที่คำนี้ใช้ · false = โหลดไม่ครบ (เน็ตมีปัญหา) ห้ามบันทึก เพราะจะได้ฟอนต์ผิด */
export async function loadLetteringFonts(d: LetteringDraft): Promise<boolean> {
  css ??= new Promise((ok, no) => {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = LETTERING_CSS;
    l.onload = () => ok(); l.onerror = () => { css = null; l.remove(); no(new Error("font css")); };
    document.head.appendChild(l);
  });
  try {
    await css;
    const st = letteringStyle(d.style_key), { base } = splitDecor(d.decor), pic = decorPic(base), metal = artStyle(d.style_key)?.group === "metal" || isMetalDecor(base);
    const want: [FontRoleKey, string][] = artStyle(d.style_key) ? (ART_ROLES[d.style_key] ?? ["heavy"]).flatMap((r): [FontRoleKey, string][] => [[r, d.line1], [r, d.line2]]) : [[st.r1, d.line1], [st.r2, d.line2], [st.r1, d.line2]];
    if (base === "coin") want.push(["heavy", "฿"]);
    if (pic && !(await loadPic(pic))) return false;
    if (metal && !(await loadMetal())) return false;
    const got = await Promise.all(want.filter(([, t]) => t.trim()).map(([r, t]) => document.fonts.load(cssFont(r, t, 60), t)));
    return got.every((f) => f.length > 0);
  } catch { return false; }
}

const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const ctx = (c: HTMLCanvasElement) => { const g = c.getContext("2d"); if (!g) throw new Error("canvas"); return g; };
let probe: CanvasRenderingContext2D | null = null;
function measure(text: string, role: FontRoleKey, size: number): Ink {
  probe ??= ctx(mk(4, 4)); probe.font = cssFont(role, text, size);
  const m = probe.measureText(text);
  return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, u: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
}

/** วาดแล้วตัดขอบใสออก + รูปประกอบ · ไม่มีคำ = null */
export function drawLettering(d: LetteringDraft, W = 1600, H = 940): HTMLCanvasElement | null {
  const raw = artStyle(d.style_key) ? drawArt(d.style_key, d.line1, d.line2, colorHex(d.color), W) : drawClassic(d, W, H), art = raw && trim(raw);
  if (!art || !d.decor) return art;
  const { base, glow } = splitDecor(d.decor), pic = decorPic(base), m = colorHex(d.color);
  const done = isMetalDecor(base) ? withMetalDecor(art, base, m) : base ? withDecor(art, pic ? null : base, pic ? pics.get(pic) : null) : art;
  return trim(glow ? withGlow(done, art) : done);
}
function drawClassic(d: LetteringDraft, W: number, H: number): HTMLCanvasElement | null {
  const st = letteringStyle(d.style_key), { lines, total } = layoutLettering(st, d.line1, d.line2, W, H, measure);
  if (!lines.length) return null;
  const o = mk(W * 1.3, H * 1.5), c = ctx(o);
  c.save(); c.translate(o.width / 2, o.height / 2); c.rotate(st.tilt); c.fillStyle = "#000";
  for (const l of lines) {
    c.save(); c.font = cssFont(l.role, l.text, l.size);
    if (l.lean) { c.translate(l.x + l.w / 2, l.y + l.h / 2); c.rotate(l.lean); c.fillText(l.text, -l.w / 2 + l.l, -l.h / 2 + l.u); }
    else c.fillText(l.text, l.x + l.l, l.y + l.u);
    c.restore();
  }
  if (st.dry) {
    // หางพู่กันใต้คำ
    const y = total / 2; c.beginPath(); c.moveTo(-W * 0.3, y + H * 0.08); c.quadraticCurveTo(W * 0.1, y + H * 0.02, W * 0.45, y + H * 0.01); c.quadraticCurveTo(W * 0.1, y + H * 0.08, -W * 0.3, y + H * 0.08); c.fill();
  }
  c.restore();
  if (st.dry) {
    let seed = 23; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    c.save(); c.globalCompositeOperation = "destination-out"; c.translate(o.width / 2, o.height / 2); c.rotate(-0.24);
    for (let n = 0; n < 46; n++) {
      const X = (R() - 0.5) * W * 1.2, Y = (R() - 0.5) * H * 1.2;
      for (let j = 0; j < 9; j++) { c.globalAlpha = 0.4 + R() * 0.6; c.beginPath(); c.ellipse(X + (R() - 0.3) * W * 0.12, Y + (R() - 0.5) * H * 0.1, W * 0.01 + R() * R() * W * 0.13, W * 0.0005 + R() * W * 0.0024, 0, 0, 7); c.fill(); }
    }
    c.restore();
  }
  c.globalCompositeOperation = "source-in";
  if (d.color === GOLD) { const g = c.createLinearGradient(0, 0, o.width, o.height * 0.5); GOLD_STOPS.forEach((v, i) => g.addColorStop(i / (GOLD_STOPS.length - 1), v)); c.fillStyle = g; } else c.fillStyle = d.color;
  c.fillRect(0, 0, o.width, o.height);
  return o;
}

/** ตัดขอบใส (เหลือขอบ 2 พิกเซลกันขอบตัวอักษรแหว่ง) */
export function trim(c: HTMLCanvasElement): HTMLCanvasElement | null {
  const { width: w, height: h } = c, d = ctx(c).getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 6) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(w - 1, x1 + 2); y1 = Math.min(h - 1, y1 + 2);
  const o = mk(x1 - x0 + 1, y1 - y0 + 1); ctx(o).drawImage(c, -x0, -y0); return o;
}
const rawPng = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("png"))), "image/png"));
/** PNG ไม่เกิน 3.8 MB (ด่านรับ 4 MB) — ผิวโลหะละเอียดมากไฟล์จะหนัก ย่อทีละนิดจนผ่าน */
export async function pngBlob(c: HTMLCanvasElement): Promise<Blob> {
  let b = await rawPng(c);
  for (let i = 0; i < 6 && b.size > 3_800_000; i++) {
    const k = Math.min(0.94, Math.sqrt(3_600_000 / b.size)), o = mk(c.width * k, c.height * k), g = ctx(o); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, o.width, o.height); c = o; b = await rawPng(o);
  }
  return b;
}
/** รูป AI/รูปที่วางมา → ตัดพื้นเขียว + ขอบใส เก็บเป็น PNG ไม่เกิน 1800 พิกเซล · clear = พื้นใสจริงไหม */
export async function heroPng(file: Blob): Promise<{ blob: Blob; clear: boolean }> {
  const im = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(im.width, im.height)), c = mk(im.width * k, im.height * k), g = ctx(c);
  g.imageSmoothingQuality = "high"; g.drawImage(im, 0, 0, c.width, c.height);
  const px = [[1, 1], [c.width - 2, 1], [1, c.height - 2], [c.width - 2, c.height - 2]].map(([x, y]) => g.getImageData(x, y, 1, 1).data);
  let clear = px.every((p) => p[3] < 20);
  if (px.every(isGreen)) { const all = g.getImageData(0, 0, c.width, c.height); keyGreen(all.data, [0, 1, 2].map((k) => px.reduce((s, p) => s + p[k], 0) / 4)); g.putImageData(all, 0, 0); clear = true; }
  return { blob: await pngBlob(trim(c) ?? c), clear };
}

/** ไฟล์เต็มกว้างไม่เกิน 2000 พิกเซล (รูปประกอบทำให้ผืนใหญ่ขึ้น กันไฟล์เกิน 4 MB) */
export function fitWidth(c: HTMLCanvasElement, max = 2000): HTMLCanvasElement {
  const k = Math.min(1, max / Math.max(c.width, c.height)); if (k === 1) return c;
  const o = mk(c.width * k, c.height * k), g = ctx(o); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, o.width, o.height); return o;
}

const STAGE: Record<string, string> = { red: "#a5141b", cream: "#f3eadb" };
/** ฉากลองวาง: แท่นกับกระเป๋าเรียบ ๆ 720×900 ให้เห็นว่าตัวหนังสืออ่านออกไหม */
export function drawStage(out: HTMLCanvasElement, art: CanvasImageSource & { width: number; height: number } | null, back: string) {
  const x = ctx(out); out.width = 720; out.height = 900;
  x.fillStyle = STAGE[back] ?? back; x.fillRect(0, 0, 720, 900);
  x.fillStyle = "rgba(40,10,10,.13)"; x.fillRect(0, 690, 720, 210);
  x.fillStyle = "rgba(255,255,255,.14)"; x.beginPath(); x.ellipse(360, 770, 250, 46, 0, 0, 7); x.fill();
  x.fillStyle = "#5a2c1b"; x.beginPath(); x.roundRect(240, 590, 240, 180, 18); x.fill();
  x.strokeStyle = "#5a2c1b"; x.lineWidth = 14; x.beginPath(); x.arc(360, 596, 66, Math.PI, 0); x.stroke();
  x.fillStyle = "#7a4028"; x.beginPath(); x.roundRect(240, 590, 240, 78, 18); x.fill(); x.fillStyle = "#d9b45f"; x.fillRect(344, 652, 32, 24);
  if (!art) return;
  const k = Math.min(600 / art.width, 400 / art.height), w = art.width * k, h = art.height * k;
  x.imageSmoothingQuality = "high"; x.drawImage(art, 360 - w / 2, 265 - h / 2, w, h);
}
