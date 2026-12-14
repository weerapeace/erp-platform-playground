/**
 * 🎭 พื้นที่เลือก + คีย์ลัด ของตัวแก้หน้ากาก (ของกลาง · แผงแต่งรูปรอบ 4 · เจ้าของเลือกแบบ widget + ข้อ 1,2,3,5 · 2026-12-14)
 *   พื้นที่เลือก (Sel) = Uint8Array ยาว w×h ค่า 0-255 (0 = ไม่เลือก · 255 = เลือกเต็ม · กลาง ๆ = ขอบนุ่ม)
 *   ล้วน ไม่แตะ DOM — ตัวแก้ = components/photo-fx-panel/mask-editor.tsx · เทสต์ lib/__tests__/mask-select.test.ts
 *   ไม้กายสิทธิ์ยืม floodSimilar จาก lib/avatar-cut (ไม่เขียนตัวที่ 2)
 */

export type Sel = Uint8Array;
export type SelOp = "set" | "add" | "sub";

/** รวมพื้นที่ใหม่เข้ากับเดิม: set = แทน · add = เพิ่ม (Shift) · sub = ลบออก (Alt) */
export function combineSel(prev: Sel | null, next: Sel, op: SelOp): Sel {
  if (op === "set" || !prev) return op === "sub" ? new Uint8Array(next.length) : next.slice();
  const out = prev.slice();
  if (op === "add") { for (let i = 0; i < out.length; i++) if (next[i] > out[i]) out[i] = next[i]; }
  else for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i], 255 - next[i]);
  return out;
}

export function invertSel(s: Sel): Sel {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = 255 - s[i];
  return out;
}

/** มีจุดที่เลือกอยู่ไหม (≥ ครึ่ง) */
export function isEmptySel(s: Sel | null): boolean {
  if (!s) return true;
  for (let i = 0; i < s.length; i++) if (s[i] >= 128) return false;
  return true;
}

/** 0/1 → 0/255 (ผลไม้กายสิทธิ์) */
export function selFromBinary(m: Uint8Array): Sel {
  const out = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) if (m[i]) out[i] = 255;
  return out;
}

/** อ่านช่องความทึบของรูป (RGBA) เป็นพื้นที่เลือก — ใช้กับรูปที่วาดรูปทรงลง canvas */
export function selFromAlpha(rgba: Uint8ClampedArray): Sel {
  const out = new Uint8Array(rgba.length >> 2);
  for (let i = 0; i < out.length; i++) out[i] = rgba[i * 4 + 3];
  return out;
}

/** กรองค่าสูงสุด/ต่ำสุดในหน้าต่าง (2r+1) แนวเดียว — คิวสองหัว O(n) */
function runMinMax(src: Uint8Array, dst: Uint8Array, len: number, stride: number, start: number, r: number, max: boolean) {
  const q = new Int32Array(len);
  let head = 0, tail = 0, j = 0;
  const v = (k: number) => src[start + k * stride];
  const better = (a: number, b: number) => (max ? a >= b : a <= b);
  for (let i = 0; i < len; i++) {
    const hi = Math.min(len - 1, i + r);
    while (j <= hi) { while (tail > head && better(v(j), v(q[tail - 1]))) tail--; q[tail++] = j++; }
    while (q[head] < i - r) head++;
    dst[start + i * stride] = v(q[head]);
  }
}
function morph(s: Sel, w: number, h: number, r: number, max: boolean): Sel {
  r = Math.round(r);
  if (r <= 0) return s.slice();
  const tmp = new Uint8Array(s.length), out = new Uint8Array(s.length);
  for (let y = 0; y < h; y++) runMinMax(s, tmp, w, 1, y * w, r, max);
  for (let x = 0; x < w; x++) runMinMax(tmp, out, h, w, x, r, max);
  return out;
}
/** ขยายพื้นที่ออก r จุด */
export const growSel = (s: Sel, w: number, h: number, r: number): Sel => morph(s, w, h, r, true);
/** หดพื้นที่เข้า r จุด */
export const shrinkSel = (s: Sel, w: number, h: number, r: number): Sel => morph(s, w, h, r, false);

function boxPass(src: Uint8Array, dst: Uint8Array, len: number, stride: number, start: number, r: number) {
  let sum = 0;
  const v = (k: number) => src[start + Math.min(len - 1, Math.max(0, k)) * stride];
  for (let k = -r; k <= r; k++) sum += v(k);
  const n = 2 * r + 1;
  for (let i = 0; i < len; i++) {
    dst[start + i * stride] = Math.round(sum / n);
    sum += v(i + r + 1) - v(i - r);
  }
}
/** ขอบนุ่ม r จุด (เบลอกล่อง 3 รอบ ≈ เกาส์เซียน) */
export function featherSel(s: Sel, w: number, h: number, r: number): Sel {
  const k = Math.max(1, Math.round(r / 2));
  if (r <= 0) return s.slice();
  const a = s.slice(), b = new Uint8Array(s.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) boxPass(a, b, w, 1, y * w, k);
    for (let x = 0; x < w; x++) boxPass(b, a, h, w, x, k);
  }
  return a;
}

/** จุดขอบของพื้นที่เลือก (ข้างในแต่ติดจุดข้างนอก) — ไว้วาด "ขอบมดเดิน" */
export function selEdges(s: Sel, w: number, h: number): Int32Array {
  const out: number[] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x;
    if (s[p] < 128) continue;
    if (x === 0 || y === 0 || x === w - 1 || y === h - 1 || s[p - 1] < 128 || s[p + 1] < 128 || s[p - w] < 128 || s[p + w] < 128) out.push(p);
  }
  return Int32Array.from(out);
}

/** กรอบล้อมพื้นที่เลือก (ไม่มี = null) */
export function selBounds(s: Sel, w: number, h: number): { x: number; y: number; w: number; h: number } | null {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (s[y * w + x] >= 128) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** สี่เหลี่ยมจากจุดลากเริ่ม-จบ (Shift = จัตุรัส · Alt = ขยายจากกลาง) */
export function dragRect(a: { x: number; y: number }, b: { x: number; y: number }, opt: { square?: boolean; fromCenter?: boolean } = {}) {
  let dx = b.x - a.x, dy = b.y - a.y;
  if (opt.square) { const m = Math.max(Math.abs(dx), Math.abs(dy)); dx = Math.sign(dx || 1) * m; dy = Math.sign(dy || 1) * m; }
  if (opt.fromCenter) return { x: a.x - Math.abs(dx), y: a.y - Math.abs(dy), w: Math.abs(dx) * 2, h: Math.abs(dy) * 2 };
  return { x: Math.min(a.x, a.x + dx), y: Math.min(a.y, a.y + dy), w: Math.abs(dx), h: Math.abs(dy) };
}

// ─── เครื่องมือ + คีย์ลัดแบบ Photoshop ───
/** เครื่องมือในแถบ — เพิ่มเครื่องมือใหม่ (เช่น AI เลือกวัตถุ) = เพิ่มในลิสต์นี้ + ตัวจัดการใน mask-editor */
export type MaskTool = "brush" | "rect" | "lasso" | "pen" | "wand";
export const MASK_TOOLS: { key: MaskTool; icon: string; hot: string; th: string; en: string; hintTh: string; hintEn: string }[] = [
  { key: "brush", icon: "i:brush", hot: "b", th: "แปรง", en: "Brush", hintTh: "ระบายดำ = ซ่อน · ขาว = โชว์", hintEn: "Paint black = hide · white = show" },
  { key: "rect", icon: "i:marquee-2", hot: "m", th: "สี่เหลี่ยม", en: "Rectangle", hintTh: "ลากกรอบ · Shift จัตุรัส/เพิ่ม · Alt ลบออก", hintEn: "Drag a box · Shift square/add · Alt subtract" },
  { key: "lasso", icon: "i:lasso", hot: "l", th: "บ่วงบาศ", en: "Lasso", hintTh: "ลาก = วาดมือ · คลิกทีละจุด = หลายเหลี่ยม · ดับเบิลคลิก/Enter ปิด", hintEn: "Drag = freehand · click points = polygon · double-click/Enter to close" },
  { key: "pen", icon: "i:vector-bezier", hot: "p", th: "ปากกา", en: "Pen", hintTh: "คลิกวางจุด · ลาก = โค้ง · คลิกจุดแรกปิดเส้น · ลากจุดแก้ได้ · Enter = เลือก", hintEn: "Click to add points · drag = curve · click first point to close · drag points to edit · Enter = select" },
  { key: "wand", icon: "i:wand", hot: "w", th: "ไม้กายสิทธิ์", en: "Magic wand", hintTh: "คลิกเลือกสีใกล้กัน", hintEn: "Click to select similar colours" },
];

export type MaskAction =
  | { a: "tool"; tool: MaskTool } | { a: "swap" } | { a: "defaults" } | { a: "size"; dir: 1 | -1 } | { a: "soft"; dir: 1 | -1 }
  | { a: "opacity"; v: number } | { a: "invertMask" } | { a: "deselect" } | { a: "invertSel" } | { a: "selectAll" } | { a: "overlay" }
  | { a: "undo" } | { a: "help" } | { a: "commit" } | { a: "cancel" } | { a: "fillHide" } | { a: "fillShow" };

/** ปุ่มที่กด (จาก shortcutKey) → คำสั่ง · ไม่ใช่คีย์ของตัวแก้ = null (ปล่อยให้ที่อื่นใช้ต่อ) */
export function maskHotkey(key: string, m: { ctrl?: boolean; shift?: boolean; alt?: boolean }): MaskAction | null {
  const k = key.toLowerCase();
  if (m.ctrl) {
    if (k === "z" && !m.shift) return { a: "undo" };
    if (k === "i") return m.shift ? { a: "invertSel" } : { a: "invertMask" };
    if (k === "d") return { a: "deselect" };
    if (k === "a") return { a: "selectAll" };
    return null;
  }
  if (m.alt) return k === "backspace" || k === "delete" ? { a: "fillShow" } : null;
  if (k === "[" || k === "{") return m.shift || k === "{" ? { a: "soft", dir: -1 } : { a: "size", dir: -1 };
  if (k === "]" || k === "}") return m.shift || k === "}" ? { a: "soft", dir: 1 } : { a: "size", dir: 1 };
  if (k === "?" || (k === "/" && m.shift)) return { a: "help" };
  if (m.shift) return null;
  const t = MASK_TOOLS.find((x) => x.hot === k);
  if (t) return { a: "tool", tool: t.key };
  if (/^[0-9]$/.test(k)) return { a: "opacity", v: k === "0" ? 100 : Number(k) * 10 };
  if (k === "x") return { a: "swap" };
  if (k === "d") return { a: "defaults" };
  if (k === "\\") return { a: "overlay" };
  if (k === "enter") return { a: "commit" };
  if (k === "escape") return { a: "cancel" };
  if (k === "backspace" || k === "delete") return { a: "fillHide" };
  return null;
}

/** ขนาดแปรงขั้นถัดไปแบบ Photoshop (เล็กขยับทีละน้อย ใหญ่ขยับทีละมาก) */
export function stepBrush(size: number, dir: 1 | -1, max: number): number {
  const step = size < 10 ? 1 : size < 50 ? 5 : size < 100 ? 10 : 25;
  return Math.max(1, Math.min(max, Math.round(size + dir * step)));
}

/** หน้าคีย์ลัด (2 ภาษา) */
export const MASK_SHORTCUTS: [string, string, string][] = [
  ["B · M · L · P · W", "แปรง · สี่เหลี่ยม · บ่วงบาศ · ปากกา · ไม้กายสิทธิ์", "Brush · Rectangle · Lasso · Pen · Magic wand"],
  ["X", "สลับสีดำ (ซ่อน) / ขาว (โชว์)", "Swap black (hide) / white (show)"],
  ["D", "กลับเป็นดำ-ขาวตั้งต้น", "Reset to default black/white"],
  ["[  ]", "ย่อ / ขยายแปรง", "Smaller / larger brush"],
  ["Shift + [  ]", "ขอบแปรงนุ่มลง / แข็งขึ้น", "Softer / harder brush"],
  ["1 … 9 · 0", "ความทึบแปรง 10% … 90% · 100%", "Brush opacity 10% … 90% · 100%"],
  ["Shift + ลาก/คลิก", "เพิ่มพื้นที่เลือก", "Add to selection"],
  ["Alt + ลาก/คลิก", "ลบออกจากพื้นที่เลือก", "Subtract from selection"],
  ["Delete", "ซ่อนในพื้นที่เลือก", "Hide inside the selection"],
  ["Alt + Delete", "โชว์ในพื้นที่เลือก", "Show inside the selection"],
  ["Ctrl + A · Ctrl + D", "เลือกทั้งหมด · ยกเลิกเลือก", "Select all · Deselect"],
  ["Ctrl + Shift + I", "กลับด้านพื้นที่เลือก", "Invert selection"],
  ["Ctrl + I", "กลับด้านหน้ากาก", "Invert mask"],
  ["\\", "โชว์ส่วนที่ซ่อนเป็นสีแดงทับ", "Show hidden parts as red overlay"],
  ["Space ค้าง + ลาก", "เลื่อนภาพ", "Pan"],
  ["Ctrl + ลูกกลิ้ง · Ctrl+0", "ซูม · พอดีจอ", "Zoom · Fit"],
  ["Enter · Esc", "ปิดเส้น/ใช้เส้นเป็นพื้นที่เลือก · ยกเลิกเส้น", "Close path / make selection · Cancel path"],
  ["Ctrl + Z", "ย้อน", "Undo"],
  ["?", "เปิด/ปิดหน้านี้", "Show/hide this list"],
];
