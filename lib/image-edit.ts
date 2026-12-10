/**
 * ตรรกะตัวแต่งรูป (ของกลาง · pure ไม่แตะ DOM) — ใช้คู่ components/image-edit-modal
 *   - edgeColor     ดูดสีพื้นจากขอบรูป (ค่ากลางของพิกเซลขอบ) → ใช้เติมส่วนที่ครอปเกินรูป
 *   - frameLayout   กรอบผลลัพธ์ตามสัดส่วน + ซูม + ขยับ → วาดรูปตรงไหน ผลลัพธ์กี่ px
 *   - inpaint       ยางลบ: เติมพิกเซลที่ระบายจากรอบข้างเข้าไปทีละชั้น (เหมาะเชือกเส้นบางบนพื้นเรียบ · ฟรี ทำในเครื่อง)
 *   - contentBox    หากรอบสินค้า (พิกเซลที่ต่างจากสีพื้น) → ปุ่ม "จัดกลาง"
 * คู่มือ docs/image-edit-modal.md
 */

export type Rgb = [number, number, number];

export const toHex = ([r, g, b]: Rgb) => "#" + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
export function fromHex(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return [255, 255, 255];
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const median = (a: number[]) => { if (!a.length) return 255; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

/** สีพื้นจากขอบรูป: ค่ากลาง (median) ของพิกเซลรอบขอบหนา band px — ทนเงา/สินค้าที่ล้นขอบบางส่วน */
export function edgeColor(data: Uint8ClampedArray, w: number, h: number, band = 2): Rgb {
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const step = Math.max(1, Math.floor((w + h) / 400));   // รูปใหญ่สุ่มบางจุดพอ
  const push = (x: number, y: number) => { const i = (y * w + x) * 4; if (data[i + 3] < 8) return; rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]); };
  for (let b = 0; b < Math.min(band, h, w); b++) {
    for (let x = 0; x < w; x += step) { push(x, b); push(x, h - 1 - b); }
    for (let y = 0; y < h; y += step) { push(b, y); push(w - 1 - b, y); }
  }
  return [median(rs), median(gs), median(bs)];
}

export type AspectKey = "orig" | "1:1" | "4:5" | "3:4";
export const ASPECTS: { key: AspectKey; th: string; en: string }[] = [
  { key: "orig", th: "ตามรูปเดิม", en: "Original" }, { key: "1:1", th: "1:1", en: "1:1" }, { key: "4:5", th: "4:5", en: "4:5" }, { key: "3:4", th: "3:4", en: "3:4" },
];
export function aspectValue(key: AspectKey, imgW: number, imgH: number): number {
  if (key === "1:1") return 1;
  if (key === "4:5") return 4 / 5;
  if (key === "3:4") return 3 / 4;
  return imgW / Math.max(1, imgH);
}

export interface FrameInput { imgW: number; imgH: number; aspect: number; zoom: number; ox: number; oy: number; maxSide?: number }
export interface FrameLayout {
  /** ขนาดกรอบ (หน่วย px ของรูปต้นฉบับ) */
  frameW: number; frameH: number;
  /** ตำแหน่ง/ขนาดรูปในกรอบ (หน่วยเดียวกับ frame) */
  drawX: number; drawY: number; drawW: number; drawH: number;
  /** ขนาดไฟล์ผลลัพธ์ (px) */
  outW: number; outH: number;
}

/** กรอบตั้งต้น = กรอบเล็กสุดที่ใส่รูปทั้งรูปได้ (ซูม 1 = เห็นทั้งรูป ส่วนที่เหลือเติมสี) · ซูม > 1 = ครอปเข้า · < 1 = ขยายขอบ
 *  ox/oy = เลื่อนรูปจากกึ่งกลาง (หน่วย px ของกรอบ) · ผลลัพธ์คงความละเอียดเดิม (ซูมเข้า = ใช้พิกเซลจริงมากขึ้น) แต่ไม่เกิน maxSide */
export function frameLayout({ imgW, imgH, aspect, zoom, ox, oy, maxSide = 2400 }: FrameInput): FrameLayout {
  const a = aspect > 0 ? aspect : imgW / Math.max(1, imgH);
  let frameW: number, frameH: number;
  if (a >= imgW / imgH) { frameH = imgH; frameW = imgH * a; } else { frameW = imgW; frameH = imgW / a; }
  const z = Math.max(0.05, zoom);
  const drawW = imgW * z, drawH = imgH * z;
  const drawX = (frameW - drawW) / 2 + ox, drawY = (frameH - drawH) / 2 + oy;
  const k = Math.min(Math.max(1, z), maxSide / Math.max(frameW, frameH));
  return { frameW, frameH, drawX, drawY, drawW, drawH, outW: Math.max(1, Math.round(frameW * k)), outH: Math.max(1, Math.round(frameH * k)) };
}

/** ดูดเข้ากึ่งกลางเมื่อใกล้ (tol หน่วยเดียวกับ v) */
export const snapCenter = (v: number, tol: number) => (Math.abs(v) <= tol ? 0 : v);

/**
 * ยางลบ (เติมจากรอบข้าง · onion-peel): พิกเซลที่ mask=1 ถูกเติมด้วยค่าเฉลี่ยของเพื่อนบ้าน 8 ทิศที่รู้ค่าแล้ว ไล่จากขอบเข้าใน
 * แล้วเกลี่ยเบา ๆ ในส่วนที่เติม passes รอบ ให้ไม่เป็นริ้ว · แก้ data ในที่ (RGBA) · คืนจำนวนพิกเซลที่เติม
 */
export function inpaint(data: Uint8ClampedArray, w: number, h: number, mask: Uint8Array, smoothPasses = 2): number {
  const known = new Uint8Array(w * h);
  let todo: number[] = [];
  for (let i = 0; i < w * h; i++) { if (mask[i]) todo.push(i); else known[i] = 1; }
  const filled = todo.slice();
  if (!todo.length) return 0;
  const nb = [-1, 0, 1];
  let guard = 0;
  while (todo.length && guard++ < w + h) {
    const next: number[] = [], ready: { i: number; c: [number, number, number, number] }[] = [];
    for (const i of todo) {
      const x = i % w, y = (i - x) / w;
      let r = 0, g = 0, b = 0, al = 0, n = 0;
      for (const dy of nb) for (const dx of nb) {
        if (!dx && !dy) continue;
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const j = yy * w + xx;
        if (!known[j]) continue;
        const wt = dx && dy ? 0.7 : 1, p = j * 4;
        r += data[p] * wt; g += data[p + 1] * wt; b += data[p + 2] * wt; al += data[p + 3] * wt; n += wt;
      }
      if (n) ready.push({ i, c: [r / n, g / n, b / n, al / n] }); else next.push(i);
    }
    if (!ready.length) break;   // ทั้งรูปถูกระบาย = ไม่มีอะไรให้อ้างอิง
    for (const { i, c } of ready) { const p = i * 4; data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2]; data[p + 3] = c[3]; known[i] = 1; }
    todo = next;
  }
  for (let s = 0; s < smoothPasses; s++) {
    const copy = data.slice();
    for (const i of filled) {
      const x = i % w, y = (i - x) / w;
      let r = 0, g = 0, b = 0, n = 0;
      for (const dy of nb) for (const dx of nb) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
        const p = (yy * w + xx) * 4;
        r += copy[p]; g += copy[p + 1]; b += copy[p + 2]; n++;
      }
      const p = i * 4; data[p] = r / n; data[p + 1] = g / n; data[p + 2] = b / n;
    }
  }
  return filled.length;
}

/** กรอบของ mask ที่ระบาย (+ขอบ margin) ตัดไม่ให้เกินรูป · ไม่มีอะไร = null */
export function maskBounds(mask: Uint8Array, w: number, h: number, margin = 0): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  x0 = Math.max(0, x0 - margin); y0 = Math.max(0, y0 - margin); x1 = Math.min(w - 1, x1 + margin); y1 = Math.min(h - 1, y1 + margin);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** กรอบสินค้า = พิกเซลที่สีต่างจากพื้น bg เกิน tol (ระยะสี RGB) · ไม่เจอ = null */
export function contentBox(data: Uint8ClampedArray, w: number, h: number, bg: Rgb, tol = 40): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  const t2 = tol * tol;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = (y * w + x) * 4;
    if (data[p + 3] < 8) continue;
    const dr = data[p] - bg[0], dg = data[p + 1] - bg[1], db = data[p + 2] - bg[2];
    if (dr * dr + dg * dg + db * db > t2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** ชื่อไฟล์หลังแต่ง: คงชื่อเดิม เปลี่ยนนามสกุลตามชนิดไฟล์ที่ได้ */
export function editedFileName(name: string, type: "image/jpeg" | "image/png"): string {
  const base = (name || "photo").replace(/\.[a-z0-9]{2,5}$/i, "");
  return `${base}.${type === "image/png" ? "png" : "jpg"}`;
}
