// ============================================================
// vector-split — ตรรกะล้วนของตัวแยกชิ้นจากไฟล์ออกแบบ (components/vector-splitter)
//
// งาน: ไฟล์ .ai/.pdf/.svg ที่มีหลายชิ้นในแผ่นเดียว (เช่น หัวใจ 16 แบบ) → หา "ชิ้น" อัตโนมัติจากพื้นที่ว่างระหว่างชิ้น
//   → ผู้ใช้ติ๊ก/รวม/ลากกรอบเอง → แปลงแต่ละชิ้นเป็น PNG พื้นใส (วาดจากเส้นเวกเตอร์ใหม่ตามขนาดที่เลือก จึงคมทุกขนาด)
// หน่วยกรอบ (Box) = หน่วยของไฟล์ (PDF = point · SVG = px ของรูป) — หน้าจอคูณสเกลเอง
// ไม่แตะ DOM / canvas ที่นี่ (เทสต์ได้) · เทสต์: lib/__tests__/vector-split.test.ts
// ============================================================

import { tr } from "@/lib/lang";

export type Box = { x: number; y: number; w: number; h: number };

/** นามสกุล/ชนิดที่ตัวแยกชิ้นรับ (.eps รับเข้ามาเพื่อบอกวิธีแปลง) */
export const VECTOR_ACCEPT = ".ai,.pdf,.svg,.eps,application/pdf,application/postscript,application/illustrator,image/svg+xml";
export function isVectorFile(f: { name: string; type?: string }): boolean {
  return /\.(ai|pdf|svg|eps)$/i.test(f.name) || f.type === "application/pdf" || f.type === "image/svg+xml" || f.type === "application/postscript";
}
/** ✂️ ตัวแยกชิ้นรับ: เวกเตอร์ + Photoshop (.psd → แยกเลเยอร์ components/psd-splitter) */
export const DESIGN_ACCEPT = `${VECTOR_ACCEPT},.psd,image/vnd.adobe.photoshop`;
export function isDesignFile(f: { name: string; type?: string }): boolean {
  return isVectorFile(f) || /.psd$/i.test(f.name) || f.type === "image/vnd.adobe.photoshop";
}
export const isSvgName = (name: string, type?: string) => /\.svg$/i.test(name) || type === "image/svg+xml";

/**
 * ไฟล์นี้เป็น PostScript (.eps / .ai รุ่นเก่า) ไหม — ต้องแปลงเป็น PDF ก่อน (lib/eps-convert · Ghostscript ในเบราว์เซอร์)
 * ไฟล์ .eps แบบมีรูปตัวอย่าง (หัวไบนารี C5 D0 D3 C6) ก็นับด้วย
 */
export function isPostScript(head: Uint8Array, name: string): boolean {
  const s = new TextDecoder("latin1").decode(head.slice(0, 2048));
  if (s.includes("%PDF-")) return false;
  return /\.e?ps$/i.test(name) || s.startsWith("%!PS") || (head[0] === 0xc5 && head[1] === 0xd0 && head[2] === 0xd3 && head[3] === 0xc6);
}

/**
 * ไบต์แรกของไฟล์ → ข้อความบอกวิธีแก้ (ภาษาคน) หรือ null = เปิดได้
 * .ai แบบ PDF Compatible / .pdf = PDF (pdf.js อ่านได้) · .eps / .ai รุ่นเก่า = PostScript → แปลงก่อน (isPostScript) · .svg = เบราว์เซอร์วาดเอง
 */
export function vectorFileProblem(head: Uint8Array, name: string, type?: string): string | null {
  if (isSvgName(name, type)) return null;
  const s = new TextDecoder("latin1").decode(head.slice(0, 2048));
  if (s.includes("%PDF-") || isPostScript(head, name)) return null;
  return tr("เปิดได้เฉพาะไฟล์ .ai · .eps · .pdf · .svg", "Only .ai · .eps · .pdf · .svg files can be opened");
}

/** ใกล้ขาวพอจะนับเป็น "พื้นขาว" */
const isWhite = (r: number, g: number, b: number, threshold: number) => r >= threshold && g >= threshold && b >= threshold;

/**
 * พิกเซลพื้นขาวที่ต่อกับขอบภาพ (flood fill จากขอบ) → คืน mask 1 = พื้นหลังที่ควรลบ
 * พื้นขาว "ข้างใน" ชิ้น (เช่น ไฮไลต์ขาวกลางหัวใจ) ไม่โดน เพราะไม่ต่อกับขอบ
 */
export function edgeWhiteMask(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, threshold = 242): Uint8Array {
  const bg = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (i: number) => {
    if (bg[i]) return;
    const p = i * 4;
    if (rgba[p + 3] < 16 || isWhite(rgba[p], rgba[p + 1], rgba[p + 2], threshold)) { bg[i] = 1; stack.push(i); }
  };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  return bg;
}

/** ลบพื้นขาวที่ต่อกับขอบ (ทำให้โปร่งใส) — ใช้กับ PNG ที่ตัดออกมาแล้ว · แก้ rgba ในที่ */
export function clearEdgeWhite(rgba: Uint8ClampedArray, w: number, h: number, threshold = 242): void {
  const bg = edgeWhiteMask(rgba, w, h, threshold);
  for (let i = 0; i < bg.length; i++) if (bg[i]) rgba[i * 4 + 3] = 0;
}

/** วิธีจัดการพื้นขาว: none = ไม่ลบ · bg = ลบเฉพาะพื้นหลัง (ขาวในชิ้นคงไว้) · all = ขาวทุกจุดโปร่งใส */
export type WhiteMode = "none" | "bg" | "all";

/** ภาพ → mask ของ "มีของ" (1) · removeWhite: true/"bg" = ไม่นับพื้นขาวที่ต่อกับขอบ · "all" = ไม่นับสีขาวทุกจุด */
export function inkMask(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number, removeWhite: boolean | WhiteMode): Uint8Array {
  const mode: WhiteMode = removeWhite === true ? "bg" : removeWhite === false ? "none" : removeWhite;
  const m = new Uint8Array(w * h);
  const bg = mode === "bg" ? edgeWhiteMask(rgba, w, h) : null;
  for (let i = 0; i < m.length; i++) {
    const p = i * 4;
    m[i] = rgba[p + 3] >= 16 && !(bg && bg[i]) && !(mode === "all" && isWhite(rgba[p], rgba[p + 1], rgba[p + 2], 242)) ? 1 : 0;
  }
  return m;
}

const overlaps = (a: Box, b: Box, pad = 0) =>
  a.x - pad < b.x + b.w && b.x - pad < a.x + a.w && a.y - pad < b.y + b.h && b.y - pad < a.y + a.h;

/** รวมกรอบหลายอันเป็นกรอบเดียว (ครอบทั้งหมด) */
export function unionBox(boxes: readonly Box[]): Box {
  const x1 = Math.min(...boxes.map((b) => b.x)), y1 = Math.min(...boxes.map((b) => b.y));
  const x2 = Math.max(...boxes.map((b) => b.x + b.w)), y2 = Math.max(...boxes.map((b) => b.y + b.h));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** กรอบที่ทับกัน → รวมจนไม่มีคู่ไหนทับ */
export function mergeOverlapping(boxes: readonly Box[]): Box[] {
  let out = boxes.map((b) => ({ ...b }));
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < out.length; i++)
      for (let j = i + 1; j < out.length; j++)
        if (overlaps(out[i], out[j])) {
          out[i] = unionBox([out[i], out[j]]);
          out.splice(j, 1);
          changed = true;
          break outer;
        }
  }
  return out;
}

/** เรียงแบบอ่านหนังสือ: แถวบน→ล่าง (กรอบที่จุดกลางสูงใกล้กันถือเป็นแถวเดียว) แล้วซ้าย→ขวา */
export function readingOrder(boxes: readonly Box[]): Box[] {
  if (!boxes.length) return [];
  const hs = boxes.map((b) => b.h).sort((a, b) => a - b);
  const tol = hs[Math.floor(hs.length / 2)] / 2;
  const sorted = [...boxes].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const rows: Box[][] = [];
  for (const b of sorted) {
    const cy = b.y + b.h / 2;
    const row = rows.find((r) => Math.abs(r[0].y + r[0].h / 2 - cy) <= tol);
    if (row) row.push(b); else rows.push([b]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.x - b.x));
}

/**
 * แผนที่เจ้าของพิกเซล (ช่องละ cell พิกเซล) — label[ช่อง] = เลขกลุ่ม (-1 = ช่องว่าง) · ox/oy = ตำแหน่งมุมซ้ายบนของแผนที่ (พิกเซลภาพรวม)
 * ใช้ตอนบันทึก: ตัดเฉพาะพิกเซลของชิ้นนั้น — ชิ้นอื่นที่อยู่ในกรอบเดียวกัน (เช่น เค้กใต้ธงราว) ไม่ติดมา
 */
export type PieceMap = { label: Int32Array; cw: number; ch: number; cell: number; ox: number; oy: number };
export type DetectedPiece = Box & { ids: number[] };

/**
 * mask → ชิ้น (กรอบหน่วยพิกเซลของ mask + เลขกลุ่ม) + แผนที่เจ้าของพิกเซล
 * gap = ช่องว่างกี่พิกเซลถึงนับเป็นคนละชิ้น (ชิ้นที่ห่างกันน้อยกว่านี้ = ชิ้นเดียว เช่น หัวใจ + ขีดรอบ ๆ)
 * ⚠️ กรอบที่ทับกันไม่รวมกันแล้ว (เดิมรวม → ธงราวยาวกินเค้ก/ลูกโป่งที่อยู่ใต้ทั้งหมด) — รวมเฉพาะกลุ่มที่อยู่ "ข้างใน" ชิ้นทึบ
 *   (เช่น จุดขาวกลางหัวใจ: กรอบอยู่ในกรอบหัวใจ และหัวใจทึบ ≥ 25% ของกรอบ) · ธงราว/เส้นบาง ๆ ทึบน้อย = ไม่กินของข้างใน
 * minFrac = ตัดชิ้นจิ๋วทิ้ง (สัดส่วนของพื้นที่กรอบใหญ่สุด)
 */
export function detectPieceMap(mask: Uint8Array, w: number, h: number, opts: { gap?: number; minFrac?: number; ox?: number; oy?: number } = {}): { pieces: DetectedPiece[]; map: PieceMap } {
  const cell = Math.max(1, Math.round(opts.gap ?? Math.max(w, h) * 0.012));
  const cw = Math.ceil(w / cell), ch = Math.ceil(h / cell);
  const occ = new Uint8Array(cw * ch);
  for (let y = 0; y < h; y++) {
    const row = y * w, cy = Math.floor(y / cell) * cw;
    for (let x = 0; x < w; x++) if (mask[row + x]) occ[cy + Math.floor(x / cell)] = 1;
  }
  // กลุ่มช่องที่ติดกัน (8 ทิศ) = ชิ้นเดียว
  const label = new Int32Array(cw * ch).fill(-1);
  let n = 0;
  for (let s = 0; s < occ.length; s++) {
    if (!occ[s] || label[s] >= 0) continue;
    const id = n++;
    const stack = [s];
    label[s] = id;
    while (stack.length) {
      const c = stack.pop()!;
      const cx = c % cw, cy = (c - cx) / cw;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= cw || ny >= ch) continue;
        const k = ny * cw + nx;
        if (occ[k] && label[k] < 0) { label[k] = id; stack.push(k); }
      }
    }
  }
  const map: PieceMap = { label, cw, ch, cell, ox: opts.ox ?? 0, oy: opts.oy ?? 0 };
  if (!n) return { pieces: [], map };
  // กรอบพิกเซลจริงของแต่ละกลุ่ม (ชิดชิ้นจริง) + จำนวนพิกเซลหมึก (วัดความทึบ)
  const bx1 = new Float64Array(n).fill(Infinity), by1 = new Float64Array(n).fill(Infinity);
  const bx2 = new Float64Array(n).fill(-Infinity), by2 = new Float64Array(n).fill(-Infinity);
  const ink = new Float64Array(n);
  for (let y = 0; y < h; y++) {
    const row = y * w, cy = Math.floor(y / cell) * cw;
    for (let x = 0; x < w; x++) {
      if (!mask[row + x]) continue;
      const id = label[cy + Math.floor(x / cell)];
      ink[id]++;
      if (x < bx1[id]) bx1[id] = x; if (x > bx2[id]) bx2[id] = x;
      if (y < by1[id]) by1[id] = y; if (y > by2[id]) by2[id] = y;
    }
  }
  type G = DetectedPiece & { area: number; ink: number };
  let groups: G[] = Array.from({ length: n }, (_, i) => {
    const b = { x: bx1[i], y: by1[i], w: bx2[i] - bx1[i] + 1, h: by2[i] - by1[i] + 1 };
    return { ...b, ids: [i], area: b.w * b.h, ink: ink[i] };
  });
  // กลุ่มที่อยู่ข้างในชิ้นทึบ → รวมเข้าชิ้นนั้น (ชิ้นใหญ่ก่อน)
  groups.sort((a, b) => b.area - a.area);
  const inside = (a: Box, b: Box) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h;
  const out: G[] = [];
  for (const g of groups) {
    const host = out.find((o) => o.ink / o.area >= SOLID_HOST && inside(g, o));
    if (host) { host.ids.push(...g.ids); host.ink += g.ink; } else out.push(g);
  }
  groups = out;
  const biggest = Math.max(...groups.map((b) => b.area));
  const minArea = biggest * (opts.minFrac ?? 0.002);
  const kept = groups.filter((b) => b.area >= minArea && b.w >= 2 && b.h >= 2);
  const order = readingOrder(kept);
  const ox = map.ox, oy = map.oy;
  return { pieces: order.map((b) => { const g = b as G; return { x: g.x + ox, y: g.y + oy, w: g.w, h: g.h, ids: g.ids }; }), map };
}
/** ชิ้นที่หมึกคลุม ≥ เท่านี้ของกรอบ = "ชิ้นทึบ" (ของข้างในนับเป็นส่วนหนึ่งของมัน) */
const SOLID_HOST = 0.25;

/** mask → กรอบชิ้น (หน่วยพิกเซลของ mask) — ตัวเดิม คืนแค่กรอบ (ดู detectPieceMap) */
export function detectPieces(mask: Uint8Array, w: number, h: number, opts: { gap?: number; minFrac?: number } = {}): Box[] {
  return detectPieceMap(mask, w, h, opts).pieces.map(({ x, y, w: bw, h: bh }) => ({ x, y, w: bw, h: bh }));
}

/**
 * ลบพิกเซลของ "ชิ้นอื่น" ออกจากภาพที่ตัดมา (แก้ rgba ในที่)
 * ภาพตัดมา: พิกเซล (px,py) ↔ พิกัดภาพรวม = ((box.x + (px - pad)/scale) * pvScale, …)
 * ids = กลุ่มของชิ้นนี้ · พิกเซลที่ตกช่องของกลุ่มอื่น = โปร่งใส · ช่องว่าง/นอกแผนที่ = เก็บไว้
 */
export function clearOtherPieces(rgba: Uint8ClampedArray, w: number, h: number, o: { box: Box; pad: number; scale: number; pvScale: number; map: PieceMap; ids: readonly number[] }): void {
  const { map } = o;
  const keep = new Set(o.ids);
  const colCell = new Int32Array(w);
  for (let px = 0; px < w; px++) colCell[px] = Math.floor(((o.box.x + (px - o.pad) / o.scale) * o.pvScale - map.ox) / map.cell);
  for (let py = 0; py < h; py++) {
    const cy = Math.floor(((o.box.y + (py - o.pad) / o.scale) * o.pvScale - map.oy) / map.cell);
    if (cy < 0 || cy >= map.ch) continue;
    for (let px = 0; px < w; px++) {
      const cx = colCell[px];
      if (cx < 0 || cx >= map.cw) continue;
      const id = map.label[cy * map.cw + cx];
      if (id >= 0 && !keep.has(id)) rgba[(py * w + px) * 4 + 3] = 0;
    }
  }
}

/** กรอบ (หน่วยไฟล์) นี้เป็นของชิ้นไหน — ดูช่องที่จุดกลางกรอบตก · -1 = ช่องว่าง/นอกแผนที่ (ใช้เลือกรูปทรงใน SVG) */
export function ownerAt(map: PieceMap, pvScale: number, b: Box): number {
  const cx = Math.floor(((b.x + b.w / 2) * pvScale - map.ox) / map.cell), cy = Math.floor(((b.y + b.h / 2) * pvScale - map.oy) / map.cell);
  if (cx < 0 || cy < 0 || cx >= map.cw || cy >= map.ch) return -1;
  return map.label[cy * map.cw + cx];
}

/**
 * ทำสีขาวให้โปร่งใส "ทุกจุด" (โหมด B) — รวมขาวข้างในชิ้น · ขอบนุ่ม: ยิ่งขาวยิ่งใส (สีเทาอ่อนจาง ๆ ไม่เป็นขอบหยัก) · แก้ rgba ในที่
 */
export function clearAllWhite(rgba: Uint8ClampedArray, soft = 200): void {
  for (let i = 0; i < rgba.length; i += 4) {
    const m = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
    if (m < soft) continue;
    const keep = m >= 250 ? 0 : (255 - m) / (255 - soft);
    rgba[i + 3] = Math.round(rgba[i + 3] * keep);
  }
}

/**
 * ลบเฉพาะพื้นหลังขาว (โหมด A) แบบ "อุดรูรั่ว" — เส้นขอบที่ปิดไม่สนิท (ช่องไม่เกิน ~2×seal px) ขาวข้างในไม่ทะลุ
 *   1) ขยายเส้นหมึกออก seal px เป็นกำแพง → ไล่พื้นขาวจากขอบภาพ  2) ลามกลับเข้าแถบขาวข้างเส้นอีก seal รอบ (ไม่ให้เหลือขอบขาวรอบชิ้น)
 * แก้ rgba ในที่
 */
export function clearBackgroundSealed(rgba: Uint8ClampedArray, w: number, h: number, seal = 2, threshold = 242): void {
  const N = w * h;
  const white = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const p = i * 4; white[i] = rgba[p + 3] < 16 || isWhite(rgba[p], rgba[p + 1], rgba[p + 2], threshold) ? 1 : 0; }
  // กำแพง = หมึกขยายออก seal px (แยกแนวนอน/แนวตั้ง = สี่เหลี่ยม)
  let wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) wall[i] = white[i] ? 0 : 1;
  if (seal > 0) {
    const tmp = new Uint8Array(N);
    for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (wall[y * w + x]) last = x; tmp[y * w + x] = x - last <= seal ? 1 : 0; } last = 1e9; for (let x = w - 1; x >= 0; x--) { if (wall[y * w + x]) last = x; if (last - x <= seal) tmp[y * w + x] = 1; } }
    const out = new Uint8Array(N);
    for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (tmp[y * w + x]) last = y; out[y * w + x] = y - last <= seal ? 1 : 0; } last = 1e9; for (let y = h - 1; y >= 0; y--) { if (tmp[y * w + x]) last = y; if (last - y <= seal) out[y * w + x] = 1; } }
    wall = out;
  }
  const bg = new Uint8Array(N);
  let stack: number[] = [];
  const seed = (i: number) => { if (!bg[i] && white[i] && !wall[i]) { bg[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  const spread = (ok: (i: number) => boolean) => {
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < N && !bg[j] && ok(j)) { bg[j] = 1; stack.push(j); }
    }
  };
  spread((j) => white[j] === 1 && !wall[j]);
  // ลามกลับเข้าแถบขาวข้างเส้น (จำกัด seal รอบ)
  for (let r = 0; r < seal; r++) {
    const next: number[] = [];
    for (let i = 0; i < N; i++) {
      if (bg[i] || !white[i]) continue;
      const x = i % w;
      if ((x > 0 && bg[i - 1]) || (x < w - 1 && bg[i + 1]) || (i >= w && bg[i - w]) || (i + w < N && bg[i + w])) next.push(i);
    }
    for (const i of next) bg[i] = 1;
  }
  stack = [];
  for (let i = 0; i < N; i++) if (bg[i]) rgba[i * 4 + 3] = 0;
}

/** ชื่อชิ้น: prefix + เลขเติมศูนย์ (heart_01 … heart_16 · เกิน 99 ชิ้น = 3 หลัก) */
export function pieceNames(prefix: string, n: number, start = 1): string[] {
  const p = prefix.trim() || "piece_";
  const digits = Math.max(2, String(start + n - 1).length);
  return Array.from({ length: n }, (_, i) => `${p}${String(start + i).padStart(digits, "0")}`);
}

/** ชื่อไฟล์ปลอดภัย (ตัดอักขระที่ใช้ในชื่อไฟล์ไม่ได้) */
export const safeFileName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "_").trim() || "piece";

export type SizeMode = 512 | 1024 | 2048 | "actual";
/** สเกลจากหน่วยไฟล์ → พิกเซลของ PNG · actual = 300 DPI (PDF 1 point = 1/72 นิ้ว) · จำกัดด้านยาวไม่เกิน maxPx */
export function exportScale(box: Box, mode: SizeMode, unitsPerInch = 72, maxPx = 4096): number {
  const long = Math.max(box.w, box.h) || 1;
  const s = mode === "actual" ? 300 / unitsPerInch : mode / long;
  return Math.min(s, maxPx / long);
}

/** กรอบจากการลากเมาส์ 2 จุด (ลากถอยหลังได้) */
export function boxFromDrag(x1: number, y1: number, x2: number, y2: number): Box {
  return { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
}
