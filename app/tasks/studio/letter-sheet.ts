/**
 * 🔤 รูปแผ่น A–Z จาก ChatGPT / Gemini → ชุดตัวอักษร (ทำในเบราว์เซอร์ล้วน ไม่บันทึกอะไร)
 *   ใช้ตัวแยกชิ้นกลางเดิม: lib/vector-split + lib/remove-bg · กติกาอ่านว่าตัวไหนคืออะไร = lib/letter-set
 */
import { tr } from "@/lib/lang";
import { removePlainBackground } from "@/lib/remove-bg";
import { dropChecker } from "@/lib/fake-transparency";
import { backgroundOf } from "@/lib/promo-video/split-image";
import { clearBackgroundSealed, detectPieceMap, inkMask } from "@/lib/vector-split";
import { separateGlyphs } from "@/lib/letter-atlas";
import { readLetters, splitTouching, type LetterSet } from "@/lib/letter-set";

const MAX = 1600;
const canvasOf = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const g2 = (c: HTMLCanvasElement) => { const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error(tr("เบราว์เซอร์นี้แยกชิ้นไม่ได้", "This browser can't split images")); return g; };
export const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => {
  const im = new Image(); im.crossOrigin = "anonymous";
  im.onload = () => ok(im); im.onerror = () => no(new Error(tr("เปิดรูปนี้ไม่ได้", "Couldn't open this image"))); im.src = src;
});
async function fromBlob(b: Blob): Promise<HTMLImageElement> {
  const u = URL.createObjectURL(b);
  try { return await loadImg(u); } finally { URL.revokeObjectURL(u); }
}
function draw(im: HTMLImageElement, max = MAX): HTMLCanvasElement {
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = canvasOf(im.naturalWidth * k, im.naturalHeight * k);
  g2(c).drawImage(im, 0, 0, c.width, c.height);
  return c;
}
/** แผ่น A–Z → ชุดตัวอักษร (พื้นใสแล้ว) · อ่านไม่ออก = null */
async function letterSheet(src: HTMLCanvasElement): Promise<LetterSet | null> {
  let c = canvasOf(src.width, src.height); g2(c).drawImage(src, 0, 0);
  let d = g2(c).getImageData(0, 0, c.width, c.height);
  const kind = backgroundOf(d.data, c.width, c.height);
  if (kind === "other") {
    const cut = await removePlainBackground(c, { maxSide: MAX }).catch(() => null);
    if (!cut) return null;
    c = draw(await fromBlob(cut)); d = g2(c).getImageData(0, 0, c.width, c.height);
  } else if (kind === "white") {
    clearBackgroundSealed(d.data, c.width, c.height, 1);
    // รูใน A B O เหลือสีขาว → เจาะด้วย · ถ้าขาวเยอะ = ตัวอักษรสีขาวมีขอบ ห้ามเจาะ
    let white = 0, ink = 0; const p = d.data, isW = (i: number) => p[i] >= 240 && p[i + 1] >= 240 && p[i + 2] >= 240;
    for (let i = 0; i < p.length; i += 4) if (p[i + 3] > 16) { if (isW(i)) white++; else ink++; }
    if (white < ink * 0.45) for (let i = 0; i < p.length; i += 4) if (isW(i)) p[i + 3] = 0;
    g2(c).putImageData(d, 0, 0);
  }
  const mask = inkMask(d.data, c.width, c.height, "none"), wide = c.width, { pieces: found, map } = detectPieceMap(mask, c.width, c.height, { gap: Math.max(2, Math.round(Math.max(c.width, c.height) * 0.0025)), minFrac: 0.0008 });
  const s = readLetters(found, (b) => splitTouching(mask, wide, b));
  if (!s.g.length) return null;
  const sum = [0, 0, 0]; let n = 0;
  for (const x of s.g.slice(0, 20)) for (let y = x[2]; y < x[2] + x[4]; y += 3) for (let q = x[1]; q < x[1] + x[3]; q += 3) { const i = (Math.floor(y) * c.width + Math.floor(q)) * 4; if (d.data[i + 3] > 200) { for (let k = 0; k < 3; k++) sum[k] += d.data[i + k]; n++; } }
  const ink = n ? "#" + sum.map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join("") : "#1f2937";
  // ตัวเอนที่กรอบซ้อนกัน → วางตัวที่ตัดเศษของตัวข้าง ๆ ออกแล้วไว้ใต้แผ่น
  const sep = separateGlyphs(s.g, found, map, c.width, c.height);
  if (sep.copies.length) {
    const big = canvasOf(c.width, sep.h), g = g2(big); g.drawImage(c, 0, 0);
    for (const k of sep.copies) { const cut = g2(c).getImageData(...k.from); for (let i = 0; i < k.drop.length; i++) if (k.drop[i]) cut.data[i * 4 + 3] = 0; g.putImageData(cut, k.x, k.y); }
    c = big;
  }
  return { src: c.toDataURL("image/png"), w: c.width, h: c.height, ink, ...s, g: sep.g };
}

/** ไฟล์รูป → ชุดตัวอักษร · อ่านไม่ออก = null */
export async function readLetterSheet(file: Blob): Promise<LetterSet | null> {
  const c = draw(await fromBlob(file)), g = g2(c), d = g.getImageData(0, 0, c.width, c.height);
  if (dropChecker(d.data, c.width, c.height)) g.putImageData(d, 0, 0);   // AI วาดลายตารางแทนพื้นใส
  return letterSheet(c);
}
