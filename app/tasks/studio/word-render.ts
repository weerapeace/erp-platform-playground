/**
 * 🔤 วาดคำจากชุดตัวอักษร (เบราว์เซอร์) + อัปรูปแผ่น/รูปคำ — กติกาวางตัว = lib/letter-set
 */
import { uploadPng } from "@/components/card-designer/layer-drop";
import { tr } from "@/lib/lang";
import { WORD_FONT, layoutWord, nineSlice, type LetterSet, type WordSpec } from "@/lib/letter-set";
import { loadImg } from "./letter-sheet";

const OUT_MAX = 2000;
/** แผ่นเก็บเป็นรูปเต็มขนาด (ไม่ย่อ) */
export const sheetUrl = (src: string) => (src.startsWith("r2:") ? `/api/r2-image?key=${encodeURIComponent(src.slice(3))}` : src);
const sheets = new Map<string, Promise<HTMLImageElement>>();
function sheetImg(src: string) {
  let p = sheets.get(src);
  if (!p) { if (sheets.size > 12) sheets.clear(); p = loadImg(sheetUrl(src)); sheets.set(src, p); p.catch(() => sheets.delete(src)); }
  return p;
}
const fontOf = (size: number) => `700 ${size}px "${WORD_FONT}", sans-serif`;

export type DrawnWord = { canvas: HTMLCanvasElement; /** ขนาดในหน่วยพิกเซลของแผ่น */ w: number; h: number };
/** ไม่มีตัวอักษรให้วาด = null */
export async function drawWord(s: WordSpec): Promise<DrawnWord | null> {
  const im = await sheetImg(s.src);
  try { await document.fonts.load(fontOf(80), s.text || "ก"); } catch { /* ใช้ฟอนต์สำรอง */ }
  const probe = document.createElement("canvas").getContext("2d")!;
  const lay = layoutWord(s, (text, size) => { probe.font = fontOf(size); const m = probe.measureText(text); return { w: m.width, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent }; });
  if (!lay) return null;
  const k = Math.min(1, OUT_MAX / Math.max(lay.w, lay.h)), fx = im.naturalWidth / s.w, fy = im.naturalHeight / s.h;
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.ceil(lay.w * k)); c.height = Math.max(1, Math.ceil(lay.h * k));
  const g = c.getContext("2d")!; g.imageSmoothingQuality = "high"; g.scale(k, k);
  const put = (r: readonly number[]) => { if (r[2] > 0 && r[3] > 0 && r[6] > 0 && r[7] > 0) g.drawImage(im, r[0] * fx, r[1] * fy, r[2] * fx, r[3] * fy, r[4], r[5], r[6], r[7]); };
  for (const i of lay.items) {
    if (i.t === "font") { g.font = fontOf(i.size); g.fillStyle = s.ink; g.fillText(i.text, i.x, i.base); }
    else if (i.t === "part" && i.k === "box") nineSlice(i.from, i).forEach((r) => {
      // ขอบแต่ละช่องลงพิกเซลเต็ม ไม่งั้นเห็นรอยต่อจาง ๆ
      const at = (v: number) => Math.round(v * k) / k, x = at(r[4]), y = at(r[5]);
      put([r[0], r[1], r[2], r[3], x, y, at(r[4] + r[6]) - x, at(r[5] + r[7]) - y]);
    });
    else put([...i.from, i.x, i.y, i.w, i.h]);
  }
  return { canvas: c, w: lay.w, h: lay.h };
}

const pngOf = (c: HTMLCanvasElement) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error(tr("สร้างรูปคำไม่สำเร็จ", "Couldn't draw the word")))), "image/png"));
const sent = new Map<string, Promise<string>>();
/** แผ่นที่ยังไม่อัป → อัปครั้งเดียวต่อแผ่น */
export async function storedSet<T extends LetterSet>(s: T): Promise<T> {
  if (s.src.startsWith("r2:")) return s;
  let p = sent.get(s.src);
  if (!p) { p = (async () => uploadPng(await (await fetch(s.src)).blob(), "letters.png", "studio"))(); sent.set(s.src, p); p.catch(() => sent.delete(s.src)); }
  return { ...s, src: `r2:${await p}` };
}
export async function storeWord(d: DrawnWord): Promise<string> { return `r2:${await uploadPng(await pngOf(d.canvas), "word.png", "studio")}`; }
