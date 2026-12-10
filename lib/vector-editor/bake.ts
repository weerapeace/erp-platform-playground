/**
 * "อบ" การย่อ/ขยายลงในรูปทรงจริง (แบบ Illustrator: ย่อ/ขยายแล้วเส้นขอบหนาเท่าเดิมทุกด้าน) · 2026-12-10
 *   เดิม: ลากจุดจับ = ใส่ transform scale ให้ชิ้น → เส้นขอบยืดตาม (สี่เหลี่ยมผอมสูง = ขอบบน/ล่างหนา ข้างบาง)
 *   ตอนนี้: หลังใส่เมทริกซ์ → เอาส่วนย่อ/ขยายไปเปลี่ยนพิกัด/ขนาดของรูปทรงแทน · transform เหลือแค่หมุน/เลื่อน
 *     path/polygon/polyline/line = อบทั้งเมทริกซ์ลงในจุด (ไม่เหลือ transform)
 *     rect/ellipse = อบเฉพาะสเกล (ไม่เบ้) · มุมมน rx/ry คงเดิม (ไม่บิดเป็นวงรี · จำกัดไม่เกินครึ่งด้าน)
 *     circle = สเกลเท่ากันสองแกนเท่านั้น (ไม่เท่า → คง transform — เปลี่ยนชนิดชิ้นไม่ได้)
 *     g = ดัน transform ลงลูกทุกตัวแล้วอบลูก (ยกเว้นกลุ่มที่มี clip-path/mask/filter หรือลูกเยอะเกิน BAKE_MAX_NODES)
 *     text/image/use = คงเดิม (ตัวอักษร/รูปย่อขยายตามเมทริกซ์)
 *   ทำงานกับ interface เล็ก ๆ ของ Element → เทสต์ใน Node ได้
 */
import { isIdent, matToString, mul, parseTransform, type Mat } from "./geometry";
import { parsePath, serializePath, transformSubs } from "./path-model";

export type BakeEl = {
  tagName: string;
  getAttribute(n: string): string | null;
  setAttribute(n: string, v: string): void;
  removeAttribute(n: string): void;
  readonly children: ArrayLike<BakeEl> | HTMLCollection;
};

export const BAKE_MAX_NODES = 5000;
const RENDER = new Set(["g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "image", "use", "a", "switch"]);
const EPS = 1e-6;
const r4 = (v: number) => String(Math.round(v * 10000) / 10000);
const num = (el: BakeEl, a: string, d = 0) => { const v = parseFloat(el.getAttribute(a) ?? ""); return Number.isFinite(v) ? v : d; };
const tag = (el: BakeEl) => el.tagName.toLowerCase().replace(/^svg:/, "");
const kids = (el: BakeEl): BakeEl[] => Array.from(el.children as ArrayLike<BakeEl>);

/** เมทริกซ์นี้มีการย่อ/ขยาย/พลิกไหม (ไม่ใช่แค่หมุน/เลื่อน) */
export function hasScale(m: Mat): boolean {
  const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
  return Math.abs(sx - 1) > EPS || Math.abs(sy - 1) > EPS || m[0] * m[3] - m[1] * m[2] < 0;
}

/** แยก M = R·S (R = หมุน+เลื่อน, S = สเกลแกน) · เบ้ = null */
export function splitScale(m: Mat): { sx: number; sy: number; rest: Mat } | null {
  const sx = Math.hypot(m[0], m[1]);
  let sy = Math.hypot(m[2], m[3]);
  if (sx < EPS || sy < EPS) return null;
  if (Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-4 * sx * sy) return null;
  let sxx = sx;
  if (m[0] * m[3] - m[1] * m[2] < 0) {
    // พลิก: เลือกแกนที่ทำให้ส่วนที่เหลือหมุนน้อยที่สุด (พลิกแนวนอนไม่กลายเป็น "หมุน 180°")
    const restA = m[0] / -sx, restB = m[3] / -sy;
    if (restA >= restB) sxx = -sx; else sy = -sy;
  }
  return { sx: sxx, sy, rest: [m[0] / sxx, m[1] / sxx, m[2] / sy, m[3] / sy, m[4], m[5]] };
}

const nearIdent = (m: Mat) => Math.abs(m[0] - 1) < EPS && Math.abs(m[1]) < EPS && Math.abs(m[2]) < EPS && Math.abs(m[3] - 1) < EPS && Math.abs(m[4]) < EPS && Math.abs(m[5]) < EPS;
const setXf = (el: BakeEl, m: Mat) => { if (nearIdent(m)) el.removeAttribute("transform"); else el.setAttribute("transform", matToString(m)); };
const pts = (s: string) => (s.trim().match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi) ?? []).map(Number);
const ap = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function countNodes(el: BakeEl, cap: number): number {
  let n = 0;
  const walk = (e: BakeEl) => { if (n > cap) return; n++; kids(e).forEach(walk); };
  walk(el);
  return n;
}

/** อบ transform ของชิ้นนี้ (และลูก ถ้าเป็นกลุ่ม) ลงในรูปทรง → true ถ้าเปลี่ยนอะไร */
export function bakeTransform(el: BakeEl, depth = 0): boolean {
  const t = tag(el);
  const T = parseTransform(el.getAttribute("transform"));
  if (isIdent(T) || nearIdent(T)) return false;
  switch (t) {
    case "path": {
      const d = el.getAttribute("d");
      if (!d) return false;
      el.setAttribute("d", serializePath(transformSubs(parsePath(d), T)));
      el.removeAttribute("transform");
      return true;
    }
    case "polygon": case "polyline": {
      const p = pts(el.getAttribute("points") ?? "");
      const out: string[] = [];
      for (let i = 0; i + 1 < p.length; i += 2) { const [x, y] = ap(T, p[i], p[i + 1]); out.push(`${r4(x)},${r4(y)}`); }
      el.setAttribute("points", out.join(" "));
      el.removeAttribute("transform");
      return true;
    }
    case "line": {
      const [x1, y1] = ap(T, num(el, "x1"), num(el, "y1")), [x2, y2] = ap(T, num(el, "x2"), num(el, "y2"));
      el.setAttribute("x1", r4(x1)); el.setAttribute("y1", r4(y1)); el.setAttribute("x2", r4(x2)); el.setAttribute("y2", r4(y2));
      el.removeAttribute("transform");
      return true;
    }
    case "rect": case "ellipse": case "circle": {
      const s = splitScale(T);
      if (!s || (Math.abs(Math.abs(s.sx) - 1) < EPS && Math.abs(Math.abs(s.sy) - 1) < EPS && s.sy > 0)) return false;
      if (t === "circle") {
        if (Math.abs(Math.abs(s.sx) - Math.abs(s.sy)) > 1e-4 * Math.abs(s.sx)) return false;
        el.setAttribute("cx", r4(num(el, "cx") * s.sx)); el.setAttribute("cy", r4(num(el, "cy") * s.sy)); el.setAttribute("r", r4(num(el, "r") * Math.abs(s.sx)));
      } else if (t === "ellipse") {
        el.setAttribute("cx", r4(num(el, "cx") * s.sx)); el.setAttribute("cy", r4(num(el, "cy") * s.sy));
        el.setAttribute("rx", r4(num(el, "rx") * Math.abs(s.sx))); el.setAttribute("ry", r4(num(el, "ry") * Math.abs(s.sy)));
      } else {
        const x = num(el, "x") * s.sx, y = num(el, "y") * s.sy, w = num(el, "width") * s.sx, h = num(el, "height") * s.sy;
        const W = Math.abs(w), H = Math.abs(h);
        el.setAttribute("x", r4(Math.min(x, x + w))); el.setAttribute("y", r4(Math.min(y, y + h)));
        el.setAttribute("width", r4(W)); el.setAttribute("height", r4(H));
        // มุมมนคงขนาดเดิม (ไม่บิด) แต่ไม่เกินครึ่งด้าน
        for (const [a, lim] of [["rx", W / 2], ["ry", H / 2]] as const) { const v = el.getAttribute(a); if (v != null && parseFloat(v) > lim) el.setAttribute(a, r4(lim)); }
      }
      setXf(el, s.rest);
      return true;
    }
    case "g": case "a": case "switch": {
      if (el.getAttribute("clip-path") || el.getAttribute("mask") || el.getAttribute("filter")) return false;
      if (depth === 0 && countNodes(el, BAKE_MAX_NODES) > BAKE_MAX_NODES) return false;
      for (const c of kids(el)) {
        if (!RENDER.has(tag(c))) continue;
        setXf(c, mul(T, parseTransform(c.getAttribute("transform"))));
        bakeTransform(c, depth + 1);
      }
      el.removeAttribute("transform");
      return true;
    }
    default: return false;
  }
}

/** จดค่าทุก attribute ของชิ้น+ลูกทั้งหมด (ไว้ย้อนกลับ/ทำซ้ำหลังอบ) */
export type AttrSnap = { el: BakeEl & { attributes?: NamedNodeMap }; attrs: [string, string][] }[];
export function snapTree(el: BakeEl & { attributes?: NamedNodeMap }): AttrSnap {
  const out: AttrSnap = [];
  const walk = (e: BakeEl & { attributes?: NamedNodeMap }) => {
    const attrs: [string, string][] = [];
    const list = e.attributes;
    if (list) for (let i = 0; i < list.length; i++) attrs.push([list[i].name, list[i].value]);
    out.push({ el: e, attrs });
    kids(e).forEach((c) => walk(c as BakeEl & { attributes?: NamedNodeMap }));
  };
  walk(el);
  return out;
}
export function restoreSnap(snap: AttrSnap): void {
  for (const { el, attrs } of snap) {
    const keep = new Set(attrs.map((a) => a[0]));
    const list = el.attributes;
    if (list) for (const n of Array.from(list).map((a) => a.name)) if (!keep.has(n)) el.removeAttribute(n);
    for (const [n, v] of attrs) if (el.getAttribute(n) !== v) el.setAttribute(n, v);
  }
}
