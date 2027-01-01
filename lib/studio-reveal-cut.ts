"use client";
/**
 * ✂️ เตรียมรูปกระเป๋าให้เทมเพลตภาพขยับ: ตัดพื้นหลัง (ของกลาง lib/remove-bg) แล้วเก็บงาน
 *   1) ทิ้งของที่ลอยแยกจากตัวกระเป๋า (โลโก้ร้านมุมรูปหน้าร้าน)  2) เจาะช่องว่างในหูหิ้ว/สายที่ยังเป็นสีพื้น
 */
import { productMask, productMaskAvailable, removePlainBackground } from "@/lib/remove-bg";

/** แก้ความทึบใน d (RGBA) ตรง ๆ · bg = สีพื้นเดิมของรูป (null = ไม่เจาะช่อง) */
export function tidyCut(d: Uint8ClampedArray, w: number, h: number, bg: [number, number, number] | null): void {
  const label = new Int32Array(w * h), q = new Int32Array(w * h);
  type Comp = { id: number; n: number; x0: number; y0: number; x1: number; y1: number };
  const walk = (ok: (p: number) => boolean): Comp[] => {
    label.fill(0); const out: Comp[] = [];
    for (let s = 0; s < w * h; s++) {
      if (label[s] || !ok(s)) continue;
      const c: Comp = { id: out.length + 1, n: 0, x0: w, y0: h, x1: 0, y1: 0 }; let a = 0, b = 0;
      q[b++] = s; label[s] = c.id;
      while (a < b) {
        const p = q[a++], x = p % w, y = (p / w) | 0; c.n++;
        if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
        if (x > 0 && !label[p - 1] && ok(p - 1)) { label[p - 1] = c.id; q[b++] = p - 1; }
        if (x < w - 1 && !label[p + 1] && ok(p + 1)) { label[p + 1] = c.id; q[b++] = p + 1; }
        if (y > 0 && !label[p - w] && ok(p - w)) { label[p - w] = c.id; q[b++] = p - w; }
        if (y < h - 1 && !label[p + w] && ok(p + w)) { label[p + w] = c.id; q[b++] = p + w; }
      }
      out.push(c);
    }
    return out;
  };
  // 1) ชิ้นใหญ่สุด = กระเป๋า · ชิ้นเล็กที่อยู่นอกกรอบกระเป๋า = ทิ้ง (สาย/พวงกุญแจที่ทับกรอบ = เก็บ)
  const parts = walk((p) => d[p * 4 + 3] > 24);
  if (!parts.length) return;
  const main = parts.reduce((a, b) => (b.n > a.n ? b : a)), pad = Math.max(main.x1 - main.x0, main.y1 - main.y0) * 0.03;
  const drop = new Set(parts.filter((c) => c !== main && (c.n < 12 || (c.n < main.n * 0.12 && (c.x1 < main.x0 - pad || c.x0 > main.x1 + pad || c.y1 < main.y0 - pad || c.y0 > main.y1 + pad)))).map((c) => c.id));
  for (let p = 0; p < w * h; p++) if (drop.has(label[p])) d[p * 4 + 3] = 0;
  if (!bg) return;
  // 2) บริเวณปิดที่สีเท่าพื้นเป๊ะและเรียบสนิท = ช่องว่าง (หนัง/ผ้าสีขาวมีผิว จึงไม่โดน)
  const near = (p: number) => Math.abs(d[p * 4] - bg[0]) + Math.abs(d[p * 4 + 1] - bg[1]) + Math.abs(d[p * 4 + 2] - bg[2]);
  const holes = walk((p) => d[p * 4 + 3] > 24 && near(p) <= 9).filter((c) => c.n > w * h * 0.0006);
  if (!holes.length) return;
  const sum = new Map(holes.map((c) => [c.id, 0]));
  for (let p = 0; p < w * h; p++) { const s = sum.get(label[p]); if (s !== undefined) sum.set(label[p], s + near(p)); }
  const open = new Set(holes.filter((c) => (sum.get(c.id) ?? 0) / c.n < 1.5).map((c) => c.id));
  if (!open.size) return;
  for (let p = 0; p < w * h; p++) {
    if (open.has(label[p])) { d[p * 4 + 3] = 0; continue; }
    const x = p % w, by = (x > 0 && open.has(label[p - 1])) || (x < w - 1 && open.has(label[p + 1])) || (p >= w && open.has(label[p - w])) || (p < w * (h - 1) && open.has(label[p + w]));
    if (by && d[p * 4 + 3]) d[p * 4 + 3] = Math.min(d[p * 4 + 3], Math.round(255 * Math.min(1, near(p) / 120)));
  }
}

/** กรอบของส่วนที่มองเห็น · ไม่เหลืออะไรเลย = โยน Error (ให้ใช้รูปเดิมแทนรูปว่าง) */
export function alphaBox(d: Uint8ClampedArray, w: number, h: number): { x: number; y: number; w: number; h: number } {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error("empty cut");
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => ok(i); i.onerror = () => no(new Error("image")); i.src = src; });
const draw = (im: HTMLImageElement, max: number) => {
  const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
  const g = c.getContext("2d", { willReadFrequently: true }); if (!g) throw new Error("canvas");
  g.drawImage(im, 0, 0, c.width, c.height); return { c, g };
};

/** รูปกระเป๋า → ไฟล์พื้นใส · พื้นเรียบตัดเองเร็ว · พื้นรกใช้ AI ในเครื่อง (ฟรี) */
export async function cutBag(src: string): Promise<File> {
  const im = await loadImg(src), raw = draw(im, 1400);
  const corner = (() => { const { width: w, height: h } = raw.c, pts = [[w - 3, 2], [2, h - 3], [w - 3, h - 3]].map(([x, y]) => raw.g.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data); return [0, 1, 2].map((k) => pts.map((p) => p[k]).sort((a, b) => a - b)[1]) as [number, number, number]; })();
  let cut: { c: HTMLCanvasElement; g: CanvasRenderingContext2D };
  let bg: [number, number, number] | null = corner;
  try {
    const url = URL.createObjectURL(await removePlainBackground(im, { maxSide: 1400 }));
    try { cut = draw(await loadImg(url), 1400); } finally { URL.revokeObjectURL(url); }
  } catch (e) {
    if (!productMaskAvailable()) throw e;
    const { width: w, height: h } = raw.c, m = await productMask(raw.c, w, h), px = raw.g.getImageData(0, 0, w, h);
    for (let i = 0; i < m.length; i++) px.data[i * 4 + 3] = m[i];
    raw.g.putImageData(px, 0, 0); cut = raw; bg = null;
  }
  const px = cut.g.getImageData(0, 0, cut.c.width, cut.c.height);
  tidyCut(px.data, cut.c.width, cut.c.height, bg);
  cut.g.putImageData(px, 0, 0);
  const o = alphaBox(px.data, cut.c.width, cut.c.height), out = document.createElement("canvas"); out.width = o.w; out.height = o.h;
  out.getContext("2d")!.drawImage(cut.c, -o.x, -o.y);
  const blob = await new Promise<Blob | null>((r) => out.toBlob(r, "image/webp", 0.92)) ?? await new Promise<Blob | null>((r) => out.toBlob(r, "image/png"));
  if (!blob) throw new Error("cut");
  return new File([blob], `bag-${Date.now()}.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type });
}
