/** 🏮 ตัววาดฉากหลายชิ้น (เมฆเปิดฉาก แพะทอง 2027) — จอตัวอย่าง วิดีโอ GIF และภาพนิ่งใช้ตัวเดียวกัน · กติกา lib/studio-scene.ts
 *   แต่ละชิ้นวาดพร้อมเงาเก็บไว้ครั้งเดียวต่อช่วงขนาด แล้ววางด้วยท่าของวินาทีนั้น → ลากหรือย่อขยายไม่ต้องเตรียมใหม่ทั้งฉาก */
import { loadPromoImage } from "@/lib/promo-video/media";
import { fallKind, liveArt, openerPose, openerSpots, type OpenerSpot } from "@/lib/studio-opener";
import { SCENE_SIZES, backOpen, cloudOpen, isSceneArt, sceneArtUrl, scenePose, type Pose, type SceneDoc, type SceneFont, type SceneInk, type ScenePiece, type ScenePos, type SceneSize } from "@/lib/studio-scene";
import { opaqueBox } from "./preview-render";

const TAU = Math.PI * 2, PAD = 30, STEP = 1.25, EDGE = 26;
const FONT: Record<SceneFont, string> = { brush: `700 100px "Charm", "Ma Shan Zheng", cursive`, serif: `700 100px "Noto Serif Thai", "Noto Serif SC", serif`, sans: `600 100px "Kanit", "Noto Sans SC", sans-serif` };
const CSS = "https://fonts.googleapis.com/css2?family=Charm:wght@700&family=Ma+Shan+Zheng&family=Noto+Serif+Thai:wght@700&family=Noto+Serif+SC:wght@700&family=Kanit:wght@600&family=Noto+Sans+SC:wght@600&display=swap";
const INK: Record<SceneInk, { fill: [string, string, string]; edge: string }> = { gold: { fill: ["#fbe3a2", "#e3b055", "#c68a35"], edge: "#7c0d12" }, cream: { fill: ["#fffaf0", "#fbeedb", "#f0dcc0"], edge: "#7c0d12" }, red: { fill: ["#e2403c", "#c62427", "#a5151a"], edge: "#f7e3c0" } };

let sheet: Promise<void> | null = null;
async function loadFonts(doc: SceneDoc): Promise<void> {
  const words = doc.pieces.filter((p) => p.kind === "text" && p.text?.trim()); if (!words.length) return;
  sheet ??= new Promise<void>((ok) => { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = CSS; l.onload = () => ok(); l.onerror = () => { sheet = null; ok(); }; document.head.appendChild(l); });
  await sheet;
  await Promise.all(words.flatMap((p) => { const [head, a, b] = FONT[p.font ?? "brush"].match(/^(\d+ \d+px) ([^,]+), ([^,]+)/)!.slice(1); return [a, b].map((f) => document.fonts.load(`${head} ${f}`, p.text).catch(() => null)); }));
}
const files = new Map<string, Promise<HTMLImageElement | null>>();
const open = (key: string, w: number): Promise<HTMLImageElement | null> => {
  if (!isSceneArt(key)) return loadPromoImage(key, w).then((x) => x.img);
  let p = files.get(key);
  if (!p) { p = new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { files.delete(key); ok(null); }; i.src = sceneArtUrl(key); }); files.set(key, p); }
  return p;
};
export type SceneArt = Map<string, { im: HTMLImageElement; box: { x: number; y: number; w: number; h: number } }>;
export type BadPiece = Pick<ScenePiece, "kind" | "th" | "en" | "hide" | "text">;
/** โหลดรูปและฟอนต์ที่ฉากใช้ · had = ของที่โหลดแล้ว · bad = ชื่อชิ้นที่โหลดไม่ได้ */
export async function loadScene(doc: SceneDoc, w: number, had: SceneArt = new Map()): Promise<{ art: SceneArt; bad: BadPiece[] }> {
  const keys = [...new Set([...curtainArt(doc).map((x) => x.key), ...doc.pieces.filter((p) => p.kind !== "text").map((p) => p.key)])], art: SceneArt = new Map();
  await Promise.all([loadFonts(doc), ...keys.map(async (k) => {
    const old = had.get(k); if (old) { art.set(k, old); return; }
    const im = await open(k, w); if (im) art.set(k, { im, box: isSceneArt(k) ? { x: 0, y: 0, w: im.naturalWidth, h: im.naturalHeight } : opaqueBox(im) });
  })]);
  return { art, bad: [...doc.pieces.filter((p) => p.kind !== "text" && !art.has(p.key)), ...curtainArt(doc).filter((x) => !art.has(x.key)).map((x) => ({ kind: "art" as const, th: x.th, en: x.en }))] };
}
const curtainArt = (doc: SceneDoc) => (doc.clouds ? liveArt(doc.opener) : []);

const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); const g = c.getContext("2d"); if (!g) throw new Error("canvas"); g.imageSmoothingQuality = "high"; return [c, g]; };
const random = (seed: number) => { let s = seed; const f = () => (s = (s * 16807) % 2147483647) / 2147483647; f(); f(); f(); return f; };
/** พื้นหลัง: กระดาษแดงซ้อนชั้นเป็นช่องถ้ำ */
function backdrop(W: number, H: number, k: number): HTMLCanvasElement[] {
  const tone = ["#7c0d12", "#97141a", "#b01b20", "#c62427", "#d8322f"];
  return tone.map((fill, n) => {
    const [c, g] = canvas(W * k, H * k); g.scale(k, k);
    if (!n) { const q = g.createRadialGradient(W / 2, H * 0.47, 60, W / 2, H * 0.47, H * 0.55); q.addColorStop(0, "#a3141a"); q.addColorStop(1, "#5c070c"); g.fillStyle = q; g.fillRect(0, 0, W, H); return c; }
    const rx = W * (0.27 + n * 0.062), ry = H * (0.27 + n * 0.053), p = new Path2D(); p.rect(-60, -60, W + 120, H + 120);
    for (let i = 0; i <= 90; i++) { const a = (-i / 90) * TAU, w = 1 + 0.055 * Math.sin(a * 5 + n * 1.3) + 0.04 * Math.sin(a * 3 - n) + 0.018 * Math.sin(a * 9 + n * 2), x = W / 2 + Math.cos(a) * rx * w, y = H * 0.49 + Math.sin(a) * ry * w; if (i) p.lineTo(x, y); else p.moveTo(x, y); }
    p.closePath(); g.save(); g.shadowColor = "rgba(40,0,4,.6)"; g.shadowBlur = 34 * k; g.shadowOffsetY = 12 * k; g.fillStyle = fill; g.fill(p, "evenodd"); g.restore();
    g.strokeStyle = n === 4 ? "#dba75a" : "rgba(255,170,140,.16)"; g.lineWidth = n === 4 ? 5 : 2; g.stroke(p);
    if (n === 4) { const r = random(5); g.globalCompositeOperation = "source-atop"; for (let i = 0; i < 5000; i++) { g.fillStyle = r() < 0.5 ? "rgba(255,220,200,.05)" : "rgba(60,0,0,.06)"; g.fillRect(r() * W, r() * H, 2.5, 2.5); } }
    return c;
  });
}
type Sprite = { c: HTMLCanvasElement; /** ขนาดจริงตอนวาดเก็บ (หน่วยฉาก) */ w: number; h: number };
export type LiveScene = { W: number; H: number; /** กรอบและท่าของชิ้นในวินาที t (ไว้กด/ลาก) */ where: (p: ScenePiece, at: ScenePos, t: number, sec: number) => (Pose & { w: number; h: number }) | null; draw: (g: CanvasRenderingContext2D, t: number, doc: SceneDoc, live?: { id: string; at: ScenePos } | null) => void };
/** เตรียมฉากที่มาตราส่วน k (1 = กว้าง 1080) · doc ส่งใหม่ได้ทุกเฟรม */
export function buildScene(size: SceneSize, k: number, art: SceneArt): LiveScene {
  const { w: U, h: V } = SCENE_SIZES[size], W = Math.round(U * k), H = Math.round(V * k), back = backdrop(U, V, k), cache = new Map<string, Sprite>();
  // ขนาดที่เก็บไว้เป็นขั้น ๆ (ห่างกัน 1.25 เท่า) → ลากย่อขยายไม่ต้องวาดใหม่ทุกพิกเซล
  const bucket = (w: number) => STEP ** Math.ceil(Math.log(Math.max(20, w)) / Math.log(STEP) - 1e-6);
  const shade = (g: CanvasRenderingContext2D) => { g.shadowColor = "rgba(50,0,5,.5)"; g.shadowBlur = 16 * k; g.shadowOffsetY = 9 * k; };
  const keep = (id: string, make: () => Sprite) => { let s = cache.get(id); if (!s) { if (cache.size > 160) cache.clear(); s = make(); cache.set(id, s); } return s; };
  const picture = (key: string, w: number): Sprite | null => {
    const a = art.get(key); if (!a) return null; const q = bucket(w);
    return keep(`${key}|${q}`, () => { const h = (q * a.box.h) / a.box.w, [c, g] = canvas((q + PAD * 2) * k, (h + PAD * 2) * k); shade(g); g.drawImage(a.im, a.box.x, a.box.y, a.box.w, a.box.h, PAD * k, PAD * k, q * k, h * k); return { c, w: q, h }; });
  };
  const words = (p: ScenePiece, w: number): Sprite | null => {
    const tx = p.text?.trim(); if (!tx) return null; const q = bucket(w), ink = INK[p.ink ?? "gold"], font = FONT[p.font ?? "brush"];
    return keep(`t:${tx}|${p.ink}|${p.font}|${q}`, () => {
      const m = canvas(1, 1)[1]; m.font = font; const b = m.measureText(tx), tw = Math.max(1, b.actualBoundingBoxLeft + b.actualBoundingBoxRight), th = Math.max(1, b.actualBoundingBoxAscent + b.actualBoundingBoxDescent);
      // คำสั้นไม่โตเกินครึ่งของความกว้างกรอบ
      // ขอบหนาแบบกระดาษตัด EDGE หน่วยรอบตัวอักษรสูง 100
      const z = Math.min(q / (tw + EDGE), (q * 0.24) / (th + EDGE)), h = (th + EDGE) * z, [c, g] = canvas((q + PAD * 2) * k, (h + PAD * 2) * k);
      g.translate((PAD + q / 2 + ((b.actualBoundingBoxLeft - b.actualBoundingBoxRight) / 2) * z) * k, (PAD + (EDGE / 2 + b.actualBoundingBoxAscent) * z) * k); g.scale(z * k, z * k); g.font = font; g.lineJoin = "round";
      const f = g.createLinearGradient(0, -b.actualBoundingBoxAscent, 0, b.actualBoundingBoxDescent); ink.fill.forEach((x, i) => f.addColorStop(i / 2, x));
      g.save(); shade(g); g.lineWidth = EDGE; g.strokeStyle = ink.edge; g.strokeText(tx, 0, 0); g.restore(); g.fillStyle = f; g.fillText(tx, 0, 0);
      return { c, w: q, h };
    });
  };
  const sprite = (p: ScenePiece, w: number) => (p.kind === "text" ? words(p, w) : picture(p.key, w));
  /** รูปกระเป๋าทรงสูงไม่สูงเกิน 1.2 เท่าของกรอบ */
  const width = (p: ScenePiece, at: ScenePos) => { const a = p.kind === "photo" ? art.get(p.key) : null; return a ? Math.min(at.w, (at.w * 1.2 * a.box.w) / a.box.h) : at.w; };
  const where: LiveScene["where"] = (p, at, t, sec) => { const w = width(p, at), s = sprite(p, w); if (!s) return null; const h = (s.h * w) / s.w; return { ...scenePose(p, at, h, V, t, sec), w, h }; };
  const stamp = (g: CanvasRenderingContext2D, s: Sprite, w: number, flip: boolean) => { const z = w / s.w; g.scale(flip ? -z : z, z); g.drawImage(s.c, -s.w / 2 - PAD, -s.h / 2 - PAD, s.w + PAD * 2, s.h + PAD * 2); };
  const petals = Array.from({ length: 22 }, (_, i) => { const r = random(i * 97 + 13); return { x: r() * U, y: r(), s: 9 + r() * 12, n: 1 + (i % 2), a: r() * TAU, c: r() < 0.6 ? "#f6c6b8" : "#e7c27a" }; });

  // จัดเรียงตัวเปิดใหม่เฉพาะตอนค่าเปลี่ยน (doc เดิม = ใช้ของเดิมทุกเฟรม)
  let had: SceneDoc["opener"] | null = null, spots: OpenerSpot[] = [];
  const curtain = (o: SceneDoc["opener"]) => { if (o !== had) { had = o; spots = openerSpots(o, U, V, (key) => { const a = art.get(key); return a ? a.box.w / a.box.h : null; }); } return spots; };
  const LEAF = ["#2f7d5f", "#d3a047", "#6f9f56"];

  return { W, H, where, draw(g, t, doc, live) {
    const sec = doc.seconds, a = (TAU * t) / sec;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.imageSmoothingQuality = "high";
    const open = backOpen(t);
    back.forEach((c, n) => { const z = 1 + (1 - open) * (0.05 + n * 0.05); g.setTransform(z, 0, 0, z, (W / 2) * (1 - z), (H / 2) * (1 - z)); g.drawImage(c, 0, 0); });
    for (const p of doc.pieces) {
      if (p.hide) continue;
      const at = live?.id === p.id ? live.at : p.at[size], q = where(p, at, t, sec); if (!q || q.alpha <= 0) continue;
      const s = sprite(p, q.w)!;
      g.setTransform(k, 0, 0, k, q.x * k, q.y * k);
      if (q.pivot !== null) { g.translate(0, q.pivot); g.rotate(q.rot); g.translate(0, -q.pivot); } else g.rotate(q.rot);
      g.scale(q.sx, q.sy);
      if (p.string) { g.strokeStyle = "#d9a654"; g.lineWidth = 3; g.beginPath(); g.moveTo(0, -V * 1.2); g.lineTo(0, -q.h / 2 + 6); g.stroke(); }
      stamp(g, s, q.w, !!p.flip);
    }
    const leafy = fallKind(doc.opener) === "leaf";
    if (doc.petals) petals.forEach((f, i) => {
      const y = ((f.y + (t / sec) * f.n) % 1) * (V + 80) - 40, x = f.x + Math.sin(a * 2 + f.a) * 34; g.setTransform(k, 0, 0, k, x * k, y * k); g.rotate(f.a + a * f.n); g.beginPath();
      if (leafy) { const s = f.s * 1.5; g.moveTo(-s, 0); g.quadraticCurveTo(0, -s * 0.8, s, 0); g.quadraticCurveTo(0, s * 0.8, -s, 0); g.fillStyle = LEAF[i % 3]; g.fill(); g.strokeStyle = "rgba(255,236,190,.75)"; g.lineWidth = 1.6; g.beginPath(); g.moveTo(-s, 0); g.lineTo(s, 0); g.stroke(); }
      else { g.ellipse(0, 0, f.s, f.s * 0.55, 0, 0, TAU); g.fillStyle = f.c; g.fill(); }
    });
    if (doc.clouds) for (const c of curtain(doc.opener)) {
      const u = cloudOpen(t, c.d, doc); if (u >= 1) continue; const s = picture(c.key, c.w); if (!s) continue;
      const q = openerPose(c, doc.opener.move, u, U, V); g.setTransform(k, 0, 0, k, q.x * k, (q.y + Math.sin(a * 2 + c.ph) * 6) * k); g.rotate(q.rot); stamp(g, s, c.w, c.flip);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  } };
}
