/**
 * ✂️ ภาพจำลองสด (โหมดลูกค้ารอบ 4 · ฟรี ไม่ใช้ AI) — เอาผ้าที่วางจริงไปแปะบนรูปกระเป๋า แบบ Smart Object
 *   pieceTexture: ตัดผ้าของชิ้นที่วาง (กรอบเส้นเย็บ · ตั้งตรง คงการพลิก) ออกมาเป็นรูป
 *   warpQuad: ดัดรูปให้ลง 4 มุม (มุมมองเอียง · แบ่งตารางสามเหลี่ยม)
 *   renderMockup: รูปกระเป๋า → แปะผ้า/สีพื้นในแต่ละพื้นที่ → คูณเงาจากรูปจริง (ร่อง/รอยพับ/แสงยังอยู่)
 * ใช้ที่: mockup-modal (กระดานวาง พนักงาน+ลูกค้า) · mockup-editor (ตั้งพื้นที่ในหน้าแบบตัด · ดูตัวอย่างด้วยลายทดสอบ)
 */
import { invertM, polyBoxOf, type LayPiece, type LaySplit, type M6, type MockRegion, type Placed } from "@/lib/fabric-lay";
import { flattenShape } from "@/lib/pattern-shape";

type Pt = [number, number];
const mul = (A: M6, B: M6): M6 => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];

/** ผ้าของชิ้นที่วาง (เฉพาะส่วนที่เห็นบนกระเป๋า = กรอบเส้นเย็บ) · ด้านยาวสุดไม่เกิน maxPx */
/**
 * ผ้าลายของชิ้นในโมเดล 3D ที่ไม่มีชิ้นแบบตัด (เจ้าของเลือก 2026-12-17): ตัดผ้าขนาดจริง wCm×hCm จากกลางผืน (W×H ซม.) · ผืนเล็กกว่า = ปูต่อเนื่อง
 *   ไม่นับเป็นชิ้นที่วาง (ไม่คิดผ้า) — ใช้แค่ให้ภาพ 3D ดูเหมือนจริง
 */
export function fabricSwatch(fab: HTMLImageElement, W: number, H: number, wCm: number, hCm: number, maxPx = 900): HTMLCanvasElement {
  const k = Math.min(maxPx / Math.max(wCm, hCm, 1), 40);
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round(wCm * k)); cv.height = Math.max(2, Math.round(hCm * k));
  const ctx = cv.getContext("2d")!;
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const pw = fab.naturalWidth / Math.max(W, 1), ph = fab.naturalHeight / Math.max(H, 1);   // พิกเซลต่อ ซม.
  const tw = W * k, th = H * k, ox = ((wCm - W) / 2) * k, oy = ((hCm - H) / 2) * k;
  const sx = Math.floor(ox / tw) , sy = Math.floor(oy / th);
  for (let y = oy - (sy + 1) * th; y < cv.height; y += th) for (let x = ox - (sx + 1) * tw; x < cv.width; x += tw) ctx.drawImage(fab, 0, 0, W * pw, H * ph, x, y, tw, th);
  return cv;
}

export function pieceTexture(fab: HTMLImageElement, W: number, H: number, p: Placed, maxPx = 900): HTMLCanvasElement {
  const F: M6 = p.item.flip ? [-1, 0, 0, 1, p.local.w, 0] : [1, 0, 0, 1, 0, 0];
  const M = mul(p.m, F);
  const s = polyBoxOf(p.local.sew.length ? p.local.sew : p.local.cut);
  const k = Math.min(maxPx / Math.max(s.w, s.h, 1), 40);
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round(s.w * k)); cv.height = Math.max(2, Math.round(s.h * k));
  const ctx = cv.getContext("2d")!;
  // ย่อจากรูปใหญ่มาก: คุณภาพสูง (ค่าเดิม low = ผ้าลายถี่/ปักเข็ม ขึ้นลายเพี้ยน moiré เป็นจุดด่าง)
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  const kx = W / fab.naturalWidth, ky = H / fab.naturalHeight;
  const T = mul([k, 0, 0, k, -s.x * k, -s.y * k], mul(invertM(M), [kx, 0, 0, ky, 0, 0]));
  ctx.setTransform(T[0], T[1], T[2], T[3], T[4], T[5]);
  ctx.drawImage(fab, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return cv;
}

/**
 * ผ้าของชิ้นที่ตัดต่อ (bag.splits): ประกอบผ้าจากแต่ละส่วนที่วางกลับเป็นรูปชิ้นเดิม + ขีดรอยต่อ (3D / ภาพจำลอง · เจ้าของขอ 2026-12-15)
 *   parts = ส่วนที่วางแล้วของชิ้นนี้ (ส่วนที่ยังไม่วาง = เว้นว่าง)
 */
export function joinedTexture(fab: HTMLImageElement, W: number, H: number, orig: Pick<LayPiece, "shape">, split: LaySplit, parts: Placed[], maxPx = 900): HTMLCanvasElement | null {
  if (!parts.length) return null;
  const P0 = flattenShape(orig.shape), S0 = polyBoxOf(P0);
  const k = Math.min(maxPx / Math.max(S0.w, S0.h, 1), 40);
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round(S0.w * k)); cv.height = Math.max(2, Math.round(S0.h * k));
  const ctx = cv.getContext("2d")!;
  const path = (P: [number, number][]) => { ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo((x - S0.x) * k, (y - S0.y) * k) : ctx.moveTo((x - S0.x) * k, (y - S0.y) * k))); ctx.closePath(); };
  for (const pl of parts) {
    const Pp = flattenShape(pl.piece.shape), Sp = polyBoxOf(Pp);
    const tx = pieceTexture(fab, W, H, pl, Math.max(64, (maxPx * Math.max(Sp.w, Sp.h)) / Math.max(S0.w, S0.h, 1)));
    ctx.save(); path(Pp); ctx.clip();
    ctx.drawImage(tx, (Sp.x - S0.x) * k - 0.5, (Sp.y - S0.y) * k - 0.5, Sp.w * k + 1, Sp.h * k + 1);
    ctx.restore();
  }
  // รอยต่อ: เส้นเข้มบาง ๆ ตามจุดตัด (อยู่ในรูปชิ้นเท่านั้น)
  ctx.save(); path(P0); ctx.clip();
  ctx.strokeStyle = "rgba(20,20,20,0.45)"; ctx.lineWidth = Math.max(1.5, 0.25 * k);
  for (const a of split.at) {
    ctx.beginPath();
    if (split.dir === "v") { ctx.moveTo(a * k, 0); ctx.lineTo(a * k, cv.height); } else { ctx.moveTo(0, a * k); ctx.lineTo(cv.width, a * k); }
    ctx.stroke();
  }
  ctx.restore();
  return cv;
}

/** ลายทดสอบ (หน้าแบบตัด: ดูว่าดัดถูกทิศ) — ตารางหมากรุก + ลูกศรชี้ขึ้น */
export function testTexture(label = ""): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = 400; cv.height = 400;
  const c = cv.getContext("2d")!;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = (x + y) % 2 ? "#c7d2fe" : "#eef2ff"; c.fillRect(x * 50, y * 50, 50, 50); }
  c.fillStyle = "#4f46e5"; c.beginPath(); c.moveTo(200, 40); c.lineTo(280, 150); c.lineTo(230, 150); c.lineTo(230, 300); c.lineTo(170, 300); c.lineTo(170, 150); c.lineTo(120, 150); c.closePath(); c.fill();
  if (label) { c.font = "bold 44px sans-serif"; c.textAlign = "center"; c.fillStyle = "#1e1b4b"; c.fillText(label.slice(0, 10), 200, 370); }
  return cv;
}

/** มุมของพื้นที่ (พิกเซลบนรูป) เรียงตามการหมุนผ้า */
export function quadPx(r: Pick<MockRegion, "quad" | "rot">, w: number, h: number): Pt[] {
  const q = r.quad;
  const P: Pt[] = [[q[0] * w, q[1] * h], [q[2] * w, q[3] * h], [q[4] * w, q[5] * h], [q[6] * w, q[7] * h]];
  const n = r.rot ?? 0;
  return [...P.slice(n), ...P.slice(0, n)];
}

/** เมทริกซ์มุมมองจากสี่เหลี่ยมหน่วย (0,0)(1,0)(1,1)(0,1) → 4 มุม */
export function homography(P: Pt[]): (u: number, v: number) => Pt {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = P;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let g = 0, h = 0;
  if (Math.abs(dx3) > 1e-9 || Math.abs(dy3) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (dx3 * dy2 - dx2 * dy3) / den; h = (dx1 * dy3 - dx3 * dy1) / den;
  }
  const a = x1 - x0 + g * x1, b = x3 - x0 + h * x3, c = x0;
  const d = y1 - y0 + g * y1, e = y3 - y0 + h * y3, f = y0;
  return (u, v) => { const z = g * u + h * v + 1; return [(a * u + b * v + c) / z, (d * u + e * v + f) / z]; };
}

/** วาดสามเหลี่ยม src → dst (affine) · ขยายกรอบตัดเล็กน้อยกันรอยต่อ */
function tri(ctx: CanvasRenderingContext2D, img: CanvasImageSource, s: Pt[], d: Pt[]) {
  const cx = (d[0][0] + d[1][0] + d[2][0]) / 3, cy = (d[0][1] + d[1][1] + d[2][1]) / 3;
  const grow = (p: Pt): Pt => { const vx = p[0] - cx, vy = p[1] - cy, L = Math.hypot(vx, vy) || 1; return [p[0] + (vx / L) * 0.7, p[1] + (vy / L) * 0.7]; };
  const D = d.map(grow);
  ctx.save();
  ctx.beginPath(); ctx.moveTo(D[0][0], D[0][1]); ctx.lineTo(D[1][0], D[1][1]); ctx.lineTo(D[2][0], D[2][1]); ctx.closePath(); ctx.clip();
  const [[u0, v0], [u1, v1], [u2, v2]] = s, [[x0, y0], [x1, y1], [x2, y2]] = d;
  const den = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0) || 1e-9;
  const a = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / den;
  const b = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / den;
  const c = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / den;
  const e = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / den;
  ctx.setTransform(a, b, c, e, x0 - a * u0 - c * v0, y0 - b * u0 - e * v0);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

/** ดัดรูป src ให้ลง 4 มุม P (บนซ้าย→บนขวา→ล่างขวา→ล่างซ้าย) */
export function warpQuad(ctx: CanvasRenderingContext2D, src: HTMLCanvasElement, P: Pt[], n = 12) {
  const Hm = homography(P), sw = src.width, sh = src.height;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n, v0 = j / n, v1 = (j + 1) / n;
    const s00: Pt = [u0 * sw, v0 * sh], s10: Pt = [u1 * sw, v0 * sh], s11: Pt = [u1 * sw, v1 * sh], s01: Pt = [u0 * sw, v1 * sh];
    const d00 = Hm(u0, v0), d10 = Hm(u1, v0), d11 = Hm(u1, v1), d01 = Hm(u0, v1);
    tri(ctx, src, [s00, s10, s11], [d00, d10, d11]);
    tri(ctx, src, [s00, s11, s01], [d00, d11, d01]);
  }
}

export type MockFill = { texture: HTMLCanvasElement } | { color: string } | null;
/** เลเยอร์จาก Photoshop ที่โหลดแล้ว (ขนาดเท่ารูปด้านนั้น · วาดยืดเต็มรูป) — masks: id พื้นที่ → รูปทรง */
export type MockExtra = { masks?: Map<string, CanvasImageSource>; shadow?: CanvasImageSource | null; light?: CanvasImageSource | null; top?: CanvasImageSource | null; k?: number };

/**
 * รูปจำลอง: photo + พื้นที่ทั้งหมด · fillOf(region) = ผ้า/สีพื้นของชิ้นนั้น (null = ข้าม)
 * เงา: ความสว่างของรูปจริงในพื้นที่ (เทียบจุดสว่างสุด 95%) คูณทับ — shade = ความเข้มของเงา
 */
export function renderMockup(photo: HTMLImageElement, regions: Pick<MockRegion, "id" | "quad" | "rot" | "shade">[], fillOf: (id: string) => MockFill, maxSide = 1400, extra: MockExtra = {}): HTMLCanvasElement {
  const k = Math.min(1, maxSide / Math.max(photo.naturalWidth, photo.naturalHeight));
  const w = Math.max(1, Math.round(photo.naturalWidth * k)), h = Math.max(1, Math.round(photo.naturalHeight * k));
  const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
  const ctx = cv.getContext("2d")!;
  ctx.drawImage(photo, 0, 0, w, h);
  let px: Uint8ClampedArray | null = null;
  try { px = ctx.getImageData(0, 0, w, h).data; } catch { px = null; }   // รูปไม่อนุญาตอ่าน = ไม่มีเงา
  const layered = !!extra.shadow;   // มีเลเยอร์เงาจาก Photoshop = ไม่เดาเงาจากรูป
  for (const r of regions) {
    const fill = fillOf(r.id);
    if (!fill) continue;
    const mask = extra.masks?.get(r.id) ?? null;
    // มีรูปทรง: วาดลงแผ่นแยก แล้วตัดตามรูปทรง (ไม่ตัดตามกรอบ 4 มุม) ก่อนวางลงรูปหลัก
    const off = mask ? document.createElement("canvas") : null;
    if (off) { off.width = w; off.height = h; }
    const ctx2 = off ? off.getContext("2d")! : ctx;
    const P = quadPx(r, w, h);
    const box = polyBoxOf(P);
    const bx = Math.max(0, Math.floor(box.x)), by = Math.max(0, Math.floor(box.y));
    const bw = Math.min(w - bx, Math.ceil(box.w) + 2), bh = Math.min(h - by, Math.ceil(box.h) + 2);
    if (bw <= 0 || bh <= 0) continue;
    ctx2.save();
    if (!mask) { ctx2.beginPath(); P.forEach(([x, y], i) => (i ? ctx2.lineTo(x, y) : ctx2.moveTo(x, y))); ctx2.closePath(); ctx2.clip(); }
    if ("texture" in fill) warpQuad(ctx2, fill.texture, P);
    else { ctx2.fillStyle = fill.color; if (mask) ctx2.fillRect(0, 0, w, h); else ctx2.fillRect(bx, by, bw, bh); }
    if (px && r.shade > 0 && !layered) {
      const L = new Float32Array(bw * bh);
      const hist: number[] = [];
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        const o = ((by + y) * w + bx + x) * 4;
        const l = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];
        L[y * bw + x] = l; if ((x + y) % 3 === 0) hist.push(l);
      }
      hist.sort((a, b) => a - b);
      const ref = Math.max(30, hist[Math.floor(hist.length * 0.95)] ?? 255);
      const sc = document.createElement("canvas"); sc.width = bw; sc.height = bh;
      const sx = sc.getContext("2d")!, im = sx.createImageData(bw, bh);
      for (let i = 0; i < L.length; i++) {
        const g = Math.min(255, (L[i] / ref) * 255);
        const v = 255 - r.shade * (255 - g);
        im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = v; im.data[i * 4 + 3] = 255;
      }
      sx.putImageData(im, 0, 0);
      ctx2.globalCompositeOperation = "multiply";
      ctx2.drawImage(sc, bx, by);
      ctx2.globalCompositeOperation = "source-over";
    }
    ctx2.restore();
    if (off && mask) {
      ctx2.globalCompositeOperation = "destination-in";
      ctx2.drawImage(mask, 0, 0, w, h);
      ctx2.globalCompositeOperation = "source-over";
      ctx.drawImage(off, 0, 0);
    }
  }
  if (extra.shadow) { ctx.globalAlpha = extra.k ?? 1; ctx.globalCompositeOperation = "multiply"; ctx.drawImage(extra.shadow, 0, 0, w, h); }
  if (extra.light) { ctx.globalAlpha = 1; ctx.globalCompositeOperation = "screen"; ctx.drawImage(extra.light, 0, 0, w, h); }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  if (extra.top) ctx.drawImage(extra.top, 0, 0, w, h);
  return cv;
}
