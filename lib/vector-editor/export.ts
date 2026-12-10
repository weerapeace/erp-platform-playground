/**
 * Vector Editor — ส่งออก (เซสชัน 4 · ไฟล์ pure ไม่พึ่ง DOM: เทสต์ใน Node ได้)
 *   1) buildExportSvg   = ล้าง SVG ของหน้า (เอาของที่ซ่อน/ค่าที่ใช้เฉพาะในโปรแกรมออก) · ตัดเหลือเฉพาะชิ้นที่เลือก · ขนาดเป็นมม.จริง
 *   2) collectDrawOps   = แปลง SVG เป็น "คำสั่งวาด" (เส้น/สี/รูป) พิกัดเดียวกันหมด → ใช้ทำ PDF เวกเตอร์ + หากรอบชิ้นที่เลือก
 *   3) ตัวช่วย: ขนาดพิกเซลตาม dpi · ชื่อไฟล์ · กรอบรวม
 * ฝั่งเบราว์เซอร์ (วาด PNG / เขียน PDF / คัดลอก) = lib/vector-editor/export-run.ts · หน้าจอ = components/vector-editor/export-dialog.tsx
 * ข้อจำกัด PDF เวกเตอร์: ข้อความ (<text>) ยังไม่ใส่ — ต้องแปลงเป็นเส้นก่อน (เซสชัน 6b) หรือเลือก PDF แบบภาพ ·
 *   สีไล่เฉด/ลาย = ใช้สีแรกแทน · มาสก์/ฟิลเตอร์ = ข้าม (หน้าจอแจ้งเตือนจาก warnings)
 */
import { attr, localTag, parseXml, serializeXml, type XEl, type XNode } from "./svg-xml";
import { OUTSIDE_RECT_D, STROKE_ALIGN_ATTR, isClosedD, parseStrokeAlign, type StrokeAlign } from "./stroke-align";

/** ตำแหน่งเส้นที่ใช้จริงของชิ้น (เส้นเปิด/ไม่มีเส้น = กึ่งกลาง) */
function alignOf(el: XEl, tag: string, d: string): StrokeAlign {
  const a = parseStrokeAlign(attr(el, STROKE_ALIGN_ATTR));
  if (a === "center") return a;
  const closed = tag === "rect" || tag === "circle" || tag === "ellipse" || tag === "polygon" || (tag === "path" && isClosedD(d));
  return closed ? a : "center";
}

export type ExportFormat = "png" | "jpg" | "svg" | "pdf";
export type ExportScope = "page" | "selection";
export type Mat = [number, number, number, number, number, number];
export type Box = { x: number; y: number; w: number; h: number };
export type Rgba = { r: number; g: number; b: number; a: number };
/** ส่วนของเส้น (พิกัดหน้าแล้ว) — M/L = [x,y] · C = [x1,y1,x2,y2,x,y] · Z = [] */
export type Seg = { op: "M" | "L" | "C" | "Z"; p: number[] };
export type PathOp = {
  kind: "path"; segs: Seg[]; fill: Rgba | null; stroke: Rgba | null; strokeWidth: number;
  evenOdd: boolean; join: "miter" | "round" | "bevel"; cap: "butt" | "round" | "square"; dash: number[];
  clips: { segs: Seg[]; evenOdd: boolean }[];
};
export type ImageOp = { kind: "image"; href: string; m: Mat; x: number; y: number; w: number; h: number; opacity: number; clips: PathOp["clips"] };
export type DrawOp = PathOp | ImageOp;
export type ExportWarnings = { text: number; gradient: number; mask: number; filter: number };

export const EXPORT_DPI = [72, 150, 300, 600] as const;
export const EXPORT_DEFAULT_DPI = 300;
/** ขนาดภาพแบบ Illustrator (1x = 72 ppi) + dpi งานพิมพ์ — ป๊อปส่งออก */
export const EXPORT_SCALE_PRESETS: { dpi: number; label: string }[] = [
  { dpi: 72, label: "1x" }, { dpi: 144, label: "2x" }, { dpi: 216, label: "3x" }, { dpi: 300, label: "300 dpi" }, { dpi: 600, label: "600 dpi" },
];
/** ชื่อไฟล์ของ "แยกทีละชิ้น": <งาน>-<ชื่อชิ้น>[-dpi].<ชนิด> · ชื่อซ้ำ = ต่อท้าย -2, -3 (ส่ง used ร่วมกันทั้งชุด) */
export function exportItemFileName(base: string, itemName: string, fmt: ExportFormat, used: Set<string>, dpi?: number): string {
  const clean = (s: string) => s.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim();
  const parts = [clean(base.replace(/\.[a-z0-9]{2,5}$/i, "")) || "งาน", clean(itemName) || "ชิ้น"];
  if ((fmt === "png" || fmt === "jpg") && dpi) parts.push(`${dpi}dpi`);
  const stem = parts.join("-");
  let n = `${stem}.${fmt}`, k = 2;
  while (used.has(n.toLowerCase())) n = `${stem}-${k++}.${fmt}`;
  used.add(n.toLowerCase());
  return n;
}
/** กันเครื่องค้าง: ด้านยาวไม่เกิน 10000 px และรวมไม่เกิน 60 ล้านพิกเซล (เกิน = ลด dpi ให้เอง + บอก) */
export const EXPORT_MAX_SIDE = 10000;
export const EXPORT_MAX_PIXELS = 60_000_000;

const I: Mat = [1, 0, 0, 1, 0, 0];
export const mul = (a: Mat, b: Mat): Mat => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];
const ap = (m: Mat, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const num = (v: string | undefined, d = 0) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : d; };

/* ───────── transform / style / สี ───────── */

export function parseTransform(s: string | undefined): Mat {
  let m: Mat = I;
  if (!s) return m;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let t: RegExpExecArray | null;
  while ((t = re.exec(s))) {
    const a = (t[2].match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
    let k: Mat = I;
    switch (t[1]) {
      case "matrix": if (a.length >= 6) k = [a[0], a[1], a[2], a[3], a[4], a[5]]; break;
      case "translate": k = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0]; break;
      case "scale": k = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0]; break;
      case "rotate": {
        const r = ((a[0] ?? 0) * Math.PI) / 180, c = Math.cos(r), sn = Math.sin(r);
        k = [c, sn, -sn, c, 0, 0];
        if (a.length >= 3) k = mul(mul([1, 0, 0, 1, a[1], a[2]], k), [1, 0, 0, 1, -a[1], -a[2]]);
        break;
      }
      case "skewX": k = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0]; break;
      case "skewY": k = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0]; break;
    }
    m = mul(m, k);
  }
  return m;
}

/** ค่าที่ตั้งบนชิ้น (style="" ชนะ attribute) */
function props(el: XEl): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of el.attrs) out[k] = v;
  const st = attr(el, "style");
  if (st) for (const part of st.split(";")) { const i = part.indexOf(":"); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return out;
}

const NAMED: Record<string, string> = {
  black: "#000000", white: "#ffffff", red: "#ff0000", green: "#008000", blue: "#0000ff", yellow: "#ffff00", cyan: "#00ffff", aqua: "#00ffff",
  magenta: "#ff00ff", fuchsia: "#ff00ff", gray: "#808080", grey: "#808080", silver: "#c0c0c0", maroon: "#800000", olive: "#808000",
  lime: "#00ff00", teal: "#008080", navy: "#000080", purple: "#800080", orange: "#ffa500", pink: "#ffc0cb", brown: "#a52a2a", gold: "#ffd700",
};

/** สี CSS → rgba (0-1) · none/transparent = null · url(#…) = "url" */
export function parseColor(v: string | undefined): Rgba | null | "url" | undefined {
  if (v == null) return undefined;
  const s = v.trim().toLowerCase();
  if (!s || s === "inherit") return undefined;
  if (s === "none" || s === "transparent") return null;
  if (s.startsWith("url(")) return "url";
  const hex = (NAMED[s] ?? s).match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3 || h.length === 4) h = h.split("").map((c) => c + c).join("");
    const n = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
    return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) : 1 };
  }
  const fn = s.match(/^rgba?\(([^)]*)\)$/);
  if (fn) {
    const p = fn[1].split(/[\s,/]+/).filter(Boolean);
    const c = (x: string | undefined) => (x?.endsWith("%") ? parseFloat(x) / 100 : num(x) / 255);
    const a = p[3] == null ? 1 : p[3].endsWith("%") ? parseFloat(p[3]) / 100 : num(p[3], 1);
    return { r: c(p[0]), g: c(p[1]), b: c(p[2]), a };
  }
  return undefined;   // สีที่ไม่รู้จัก = ใช้ค่าที่สืบทอดมา
}

/* ───────── path ───────── */

/** รูปทรงพื้นฐาน → path d */
export function shapeToD(el: XEl): string | null {
  const g = (n: string) => num(attr(el, n));
  switch (localTag(el.tag)) {
    case "path": return attr(el, "d") ?? null;
    case "rect": {
      const x = g("x"), y = g("y"), w = g("width"), h = g("height");
      if (w <= 0 || h <= 0) return null;
      let rx = num(attr(el, "rx"), NaN), ry = num(attr(el, "ry"), NaN);
      if (Number.isNaN(rx)) rx = Number.isNaN(ry) ? 0 : ry;
      if (Number.isNaN(ry)) ry = rx;
      rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
      if (!rx || !ry) return `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
      return `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
    }
    case "circle": case "ellipse": {
      const cx = g("cx"), cy = g("cy");
      const rx = localTag(el.tag) === "circle" ? g("r") : g("rx"), ry = localTag(el.tag) === "circle" ? g("r") : g("ry");
      if (rx <= 0 || ry <= 0) return null;
      return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
    }
    case "line": return `M${g("x1")} ${g("y1")}L${g("x2")} ${g("y2")}`;
    case "polyline": case "polygon": {
      const p = (attr(el, "points") ?? "").match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
      if (p.length < 4) return null;
      let d = `M${p[0]} ${p[1]}`;
      for (let i = 2; i + 1 < p.length; i += 2) d += `L${p[i]} ${p[i + 1]}`;
      return localTag(el.tag) === "polygon" ? d + "Z" : d;
    }
  }
  return null;
}

/** โค้งวงรี (A) → เบซิเยร์ (ตามสเปก SVG F.6.5) */
function arcToCubics(x1: number, y1: number, rx: number, ry: number, phiDeg: number, fa: number, fs: number, x2: number, y2: number): number[][] {
  if (rx === 0 || ry === 0) return [[x1, y1, x2, y2, x2, y2]];
  const phi = (phiDeg * Math.PI) / 180, cp = Math.cos(phi), sp = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cp * dx + sp * dy, y1p = -sp * dx + cp * dy;
  rx = Math.abs(rx); ry = Math.abs(ry);
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
  const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = Math.sqrt(Math.max(0, num2 / den));
  if (fa === fs) co = -co;
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cp * cxp - sp * cyp + (x1 + x2) / 2, cy = sp * cxp + cp * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2)));
  const step = dt / n, k = (4 / 3) * Math.tan(step / 4);
  const out: number[][] = [];
  const pt = (t: number): [number, number] => [cx + rx * Math.cos(t) * cp - ry * Math.sin(t) * sp, cy + rx * Math.cos(t) * sp + ry * Math.sin(t) * cp];
  const dv = (t: number): [number, number] => [-rx * Math.sin(t) * cp - ry * Math.cos(t) * sp, -rx * Math.sin(t) * sp + ry * Math.cos(t) * cp];
  for (let i = 0; i < n; i++) {
    const a = t1 + i * step, b = a + step;
    const [ax, ay] = pt(a), [bx, by] = pt(b), [dax, day] = dv(a), [dbx, dby] = dv(b);
    out.push([ax + k * dax, ay + k * day, bx - k * dbx, by - k * dby, i === n - 1 ? x2 : bx, i === n - 1 ? y2 : by]);
  }
  return out;
}

/** path d → ส่วนของเส้นแบบพิกัดจริง (M/L/C/Z) ผ่าน matrix m */
export function pathToSegs(d: string, m: Mat = I): Seg[] {
  const toks = d.match(/[a-df-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const out: Seg[] = [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, lcx = 0, lcy = 0, lqx = 0, lqy = 0, prev = "";
  const isCmd = (t: string) => /^[a-z]$/i.test(t);
  const n = () => Number(toks[i++]);
  const push = (op: Seg["op"], ...pts: number[]) => {
    const p: number[] = [];
    for (let k = 0; k < pts.length; k += 2) p.push(...ap(m, pts[k], pts[k + 1]));
    out.push({ op, p });
  };
  while (i < toks.length) {
    if (isCmd(toks[i])) cmd = toks[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "Z") { out.push({ op: "Z", p: [] }); x = sx; y = sy; prev = "Z"; cmd = ""; continue; }
    if (i >= toks.length || isCmd(toks[i])) { cmd = ""; continue; }
    switch (C) {
      case "M": x = ox + n(); y = oy + n(); sx = x; sy = y; push("M", x, y); cmd = rel ? "l" : "L"; prev = "M"; continue;
      case "L": x = ox + n(); y = oy + n(); push("L", x, y); break;
      case "H": x = ox + n(); push("L", x, y); break;
      case "V": y = (rel ? y : 0) + n(); push("L", x, y); break;
      case "C": { const a = ox + n(), b = oy + n(), c = ox + n(), e = oy + n(); x = ox + n(); y = oy + n(); push("C", a, b, c, e, x, y); lcx = c; lcy = e; break; }
      case "S": {
        const a = prev === "C" || prev === "S" ? 2 * x - lcx : x, b = prev === "C" || prev === "S" ? 2 * y - lcy : y;
        const c = ox + n(), e = oy + n(); x = ox + n(); y = oy + n(); push("C", a, b, c, e, x, y); lcx = c; lcy = e; break;
      }
      case "Q": case "T": {
        let qx: number, qy: number;
        if (C === "Q") { qx = ox + n(); qy = oy + n(); }
        else { qx = prev === "Q" || prev === "T" ? 2 * x - lqx : x; qy = prev === "Q" || prev === "T" ? 2 * y - lqy : y; }
        const ex = ox + n(), ey = oy + n();
        push("C", x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey);
        lqx = qx; lqy = qy; x = ex; y = ey; break;
      }
      case "A": {
        const rx = n(), ry = n(), rot = n(), fa = n(), fs = n(), ex = ox + n(), ey = oy + n();
        for (const c of arcToCubics(x, y, rx, ry, rot, fa, fs, ex, ey)) push("C", ...c);
        x = ex; y = ey; break;
      }
      default: i++; continue;
    }
    prev = C;
  }
  return out.filter((s) => s.p.every(Number.isFinite));
}

/** กรอบของส่วนเส้น (โค้งคิดจุดสุดจริง ไม่ใช่จุดควบคุม) */
export function segsBox(segs: Seg[]): Box | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, cx = 0, cy = 0;
  const add = (x: number, y: number) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  const ext = (p0: number, p1: number, p2: number, p3: number): number[] => {
    const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), c = p1 - p0, ts: number[] = [];
    if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) ts.push(-c / b); }
    else { const disc = b * b - 4 * a * c; if (disc >= 0) { const r = Math.sqrt(disc); ts.push((-b + r) / (2 * a), (-b - r) / (2 * a)); } }
    return ts.filter((t) => t > 0 && t < 1);
  };
  const bez = (t: number, p0: number, p1: number, p2: number, p3: number) => { const u = 1 - t; return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3; };
  for (const s of segs) {
    if (s.op === "M" || s.op === "L") { add(s.p[0], s.p[1]); cx = s.p[0]; cy = s.p[1]; }
    else if (s.op === "C") {
      const [ax, ay, bx, by, ex, ey] = s.p;
      add(ex, ey);
      for (const t of ext(cx, ax, bx, ex)) add(bez(t, cx, ax, bx, ex), bez(t, cy, ay, by, ey));
      for (const t of ext(cy, ay, by, ey)) add(bez(t, cx, ax, bx, ex), bez(t, cy, ay, by, ey));
      cx = ex; cy = ey;
    }
  }
  return x0 === Infinity ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function unionBox(a: Box | null, b: Box | null): Box | null {
  if (!a) return b; if (!b) return a;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}

/* ───────── อ่านหน้า ───────── */

export function rootSvg(nodes: XNode[]): XEl | null {
  for (const n of nodes) if (n.t === "el" && localTag(n.tag) === "svg") return n;
  return null;
}
/** กรอบหน้า (หน่วยของ SVG) จาก viewBox หรือ width/height */
export function pageBoxOf(root: XEl): Box {
  const vb = (attr(root, "viewBox") ?? "").split(/[\s,]+/).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return { x: vb[0], y: vb[1], w: vb[2], h: vb[3] };
  return { x: 0, y: 0, w: num(attr(root, "width"), 100), h: num(attr(root, "height"), 100) };
}

const isHidden = (el: XEl, p: Record<string, string>) =>
  el.attrs.some(([k, v]) => k === "data-ve-hidden" && v !== "0" && v !== "false") || p.display === "none" || p.visibility === "hidden";
const SKIP_WALK = new Set(["defs", "clippath", "mask", "symbol", "lineargradient", "radialgradient", "pattern", "filter", "marker", "style", "script", "title", "desc", "metadata"]);

function indexIds(nodes: XNode[], map = new Map<string, XEl>()): Map<string, XEl> {
  for (const n of nodes) if (n.t === "el") { const id = attr(n, "id"); if (id) map.set(id, n); indexIds(n.children, map); }
  return map;
}
const refId = (v: string | undefined) => v?.match(/url\(\s*['"]?#([^'")\s]+)/)?.[1] ?? null;
const hrefOf = (el: XEl) => attr(el, "href") ?? attr(el, "xlink:href");
const gradientFirstStop = (g: XEl | undefined, ids: Map<string, XEl>, depth = 0): Rgba | null => {
  if (!g || depth > 4) return null;
  const stop = g.children.find((c): c is XEl => c.t === "el" && localTag(c.tag) === "stop");
  if (stop) {
    const p = props(stop), c = parseColor(p["stop-color"] ?? "#000");
    if (c && c !== "url") return { ...c, a: c.a * num(p["stop-opacity"], 1) };
  }
  const h = hrefOf(g);
  return h?.startsWith("#") ? gradientFirstStop(ids.get(h.slice(1)), ids, depth + 1) : null;
};

type St = {
  m: Mat; fill: Rgba | null; stroke: Rgba | null; sw: number; op: number; fo: number; so: number;
  evenOdd: boolean; join: PathOp["join"]; cap: PathOp["cap"]; dash: number[]; clips: PathOp["clips"]; on: boolean;
};

/**
 * SVG ของหน้า → คำสั่งวาด (พิกัดหน่วยของหน้า) · onlyVids = เอาเฉพาะชิ้นที่เลือก (รวมลูกในกลุ่ม)
 * ไม่ส่ง onlyVids = ทั้งหน้า (ข้ามชิ้นที่ซ่อนเสมอ)
 */
export function collectDrawOps(svg: string, opt: { onlyVids?: Iterable<string> | null } = {}): { ops: DrawOp[]; page: Box; warnings: ExportWarnings } {
  const nodes = parseXml(svg);
  const root = rootSvg(nodes);
  const warnings: ExportWarnings = { text: 0, gradient: 0, mask: 0, filter: 0 };
  if (!root) return { ops: [], page: { x: 0, y: 0, w: 0, h: 0 }, warnings };
  const page = pageBoxOf(root);
  const ids = indexIds(nodes);
  const only = opt.onlyVids ? new Set(opt.onlyVids) : null;
  const ops: DrawOp[] = [];

  const paint = (v: string | undefined, inherit: Rgba | null): Rgba | null => {
    const c = parseColor(v);
    if (c === undefined) return inherit;
    if (c === "url") {
      const g = ids.get(refId(v) ?? "");
      const t = g ? localTag(g.tag) : "";
      warnings.gradient++;
      return t === "lineargradient" || t === "radialgradient" ? gradientFirstStop(g, ids) ?? { r: 0.5, g: 0.5, b: 0.5, a: 1 } : { r: 0.5, g: 0.5, b: 0.5, a: 1 };
    }
    return c;
  };

  const clipOf = (id: string | null, m: Mat, depth: number): PathOp["clips"] => {
    const cp = id ? ids.get(id) : undefined;
    if (!cp || localTag(cp.tag) !== "clippath" || depth > 4) return [];
    const cm = mul(m, parseTransform(attr(cp, "transform")));
    const segs: Seg[] = [];
    let evenOdd = false;
    const take = (el: XEl, mm: Mat, d2: number) => {
      if (d2 > 6) return;
      const p = props(el);
      const m2 = mul(mm, parseTransform(attr(el, "transform")));
      if (localTag(el.tag) === "use") { const h = hrefOf(el); const t = h?.startsWith("#") ? ids.get(h.slice(1)) : undefined; if (t) take(t, mul(m2, [1, 0, 0, 1, num(attr(el, "x")), num(attr(el, "y"))]), d2 + 1); return; }
      if (localTag(el.tag) === "g") { for (const c of el.children) if (c.t === "el") take(c, m2, d2 + 1); return; }
      const d = shapeToD(el);
      if (d) { segs.push(...pathToSegs(d, m2)); if ((p["clip-rule"] ?? "") === "evenodd") evenOdd = true; }
    };
    for (const c of cp.children) if (c.t === "el") take(c, cm, 0);
    // clip ของ clipPath เอง (ซ้อน)
    const nested = clipOf(refId(attr(cp, "clip-path")), m, depth + 1);
    return segs.length ? [...nested, { segs, evenOdd }] : nested;
  };

  const walk = (el: XEl, st: St, depth: number) => {
    if (depth > 64) return;
    const tag = localTag(el.tag);
    if (SKIP_WALK.has(tag)) return;
    const p = props(el);
    if (isHidden(el, p)) return;
    const on = st.on || (!!only && el.attrs.some(([k, v]) => k === "data-vid" && only.has(v)));
    let m = mul(st.m, parseTransform(p.transform));
    if (tag === "svg" && depth > 0) m = mul(m, [1, 0, 0, 1, num(p.x), num(p.y)]);
    if (p.mask && refId(p.mask)) warnings.mask++;
    if (p.filter && refId(p.filter)) warnings.filter++;
    const clipId = refId(p["clip-path"]);
    const clips = clipId ? [...st.clips, ...clipOf(clipId, m, 0)] : st.clips;
    const fr = p["fill-rule"];
    const lj = p["stroke-linejoin"], lc = p["stroke-linecap"], da = p["stroke-dasharray"];
    const s: St = {
      m, on, clips,
      fill: paint(p.fill, st.fill), stroke: paint(p.stroke, st.stroke),
      sw: p["stroke-width"] != null ? num(p["stroke-width"], st.sw) : st.sw,
      op: st.op * num(p.opacity, 1),
      fo: p["fill-opacity"] != null ? num(p["fill-opacity"], 1) : st.fo,
      so: p["stroke-opacity"] != null ? num(p["stroke-opacity"], 1) : st.so,
      evenOdd: fr ? fr === "evenodd" : st.evenOdd,
      join: lj === "round" || lj === "bevel" || lj === "miter" ? lj : st.join,
      cap: lc === "round" || lc === "square" || lc === "butt" ? lc : st.cap,
      dash: da ? (da === "none" ? [] : da.split(/[\s,]+/).map(Number).filter((x) => Number.isFinite(x) && x >= 0)) : st.dash,
    };
    if (tag === "g" || tag === "svg" || tag === "a" || tag === "switch") { for (const c of el.children) if (c.t === "el") walk(c, s, depth + 1); return; }
    if (tag === "use") {
      const h = hrefOf(el); const t = h?.startsWith("#") ? ids.get(h.slice(1)) : undefined;
      if (!t) return;
      const s2 = { ...s, m: mul(s.m, [1, 0, 0, 1, num(p.x), num(p.y)]) };
      if (localTag(t.tag) === "symbol") { for (const c of t.children) if (c.t === "el") walk(c, s2, depth + 1); }
      else walk(t, s2, depth + 1);
      return;
    }
    if (only && !on) return;
    if (tag === "text") { warnings.text++; return; }
    if (tag === "image") {
      const href = hrefOf(el);
      if (href) ops.push({ kind: "image", href, m, x: num(p.x), y: num(p.y), w: num(p.width), h: num(p.height), opacity: s.op, clips });
      return;
    }
    const d = shapeToD(el);
    if (!d) return;
    const segs = pathToSegs(d, m);
    if (!segs.length) return;
    const scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;
    const fill = s.fill && tag !== "line" ? { ...s.fill, a: s.fill.a * s.fo * s.op } : null;
    const stroke = s.stroke && s.sw > 0 ? { ...s.stroke, a: s.stroke.a * s.so * s.op } : null;
    if (!fill && !stroke) return;
    const al = stroke ? alignOf(el, tag, d) : "center";
    if (al !== "center") {
      // ด้านใน/นอก: พื้นวาดตามปกติ · เส้นหนา 2 เท่า ตัดด้วยรูปทรง (ใน) / ด้านนอกรูปทรง (นอก)
      if (fill) ops.push({ kind: "path", segs, fill, stroke: null, strokeWidth: 0, evenOdd: s.evenOdd, join: s.join, cap: s.cap, dash: [], clips });
      const own = al === "inside" ? { segs, evenOdd: s.evenOdd } : { segs: [...pathToSegs(OUTSIDE_RECT_D, m), ...segs], evenOdd: true };
      ops.push({ kind: "path", segs, fill: null, stroke, strokeWidth: s.sw * scale * 2, evenOdd: s.evenOdd, join: s.join, cap: s.cap, dash: s.dash.map((x) => x * scale), clips: [...clips, own] });
      return;
    }
    ops.push({ kind: "path", segs, fill, stroke, strokeWidth: s.sw * scale, evenOdd: s.evenOdd, join: s.join, cap: s.cap, dash: s.dash.map((x) => x * scale), clips });
  };

  const st0: St = { m: I, fill: { r: 0, g: 0, b: 0, a: 1 }, stroke: null, sw: 1, op: 1, fo: 1, so: 1, evenOdd: false, join: "miter", cap: "butt", dash: [], clips: [], on: false };
  for (const c of root.children) if (c.t === "el") walk(c, st0, 1);
  return { ops, page, warnings };
}

/** กรอบรวมของคำสั่งวาด (รวมครึ่งความหนาเส้น · ตัดด้วยกรอบคลิปถ้ามี) */
export function opsBox(ops: DrawOp[]): Box | null {
  let box: Box | null = null;
  for (const o of ops) {
    let b: Box | null;
    if (o.kind === "path") {
      b = segsBox(o.segs);
      if (b && o.stroke) { const h = o.strokeWidth / 2; b = { x: b.x - h, y: b.y - h, w: b.w + 2 * h, h: b.h + 2 * h }; }
    } else {
      const c = [ap(o.m, o.x, o.y), ap(o.m, o.x + o.w, o.y), ap(o.m, o.x, o.y + o.h), ap(o.m, o.x + o.w, o.y + o.h)];
      const xs = c.map((q) => q[0]), ys = c.map((q) => q[1]);
      b = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    }
    for (const cl of o.clips) { const cb = segsBox(cl.segs); if (b && cb) b = intersect(b, cb); }
    box = unionBox(box, b);
  }
  return box;
}
function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
  return x2 > x && y2 > y ? { x, y, w: x2 - x, h: y2 - y } : null;
}

/* ───────── SVG ส่งออก ───────── */

export type BuildSvgOptions = {
  /** เฉพาะชิ้นที่เลือก (data-vid) · ไม่ส่ง = ทั้งหน้า */
  onlyVids?: Iterable<string> | null;
  /** กรอบที่จะตัด (หน่วยของหน้า) · ไม่ส่ง = ทั้งหน้า หรือกรอบชิ้นที่เลือก */
  crop?: Box | null;
  /** ขอบเผื่อรอบชิ้นที่เลือก (มม.) */
  marginMm?: number;
  mmPerUnit: number;
  /** แปลงที่อยู่รูป (เช่น vector-img:<id> → data URL) · คืน undefined = คงเดิม */
  resolveHref?: (href: string) => string | undefined;
};

const keepEl = (el: XEl, only: Set<string>): boolean =>
  el.attrs.some(([k, v]) => k === "data-vid" && only.has(v)) || el.children.some((c) => c.t === "el" && keepEl(c, only));

/** ล้าง SVG ของหน้าให้พร้อมส่งให้คนอื่น: เอาของซ่อน/ค่าภายในออก · ตัดเฉพาะที่เลือก · ขนาดมม.จริง */
export function buildExportSvg(svg: string, o: BuildSvgOptions): { svg: string; box: Box } {
  const nodes = parseXml(svg);
  const root = rootSvg(nodes);
  if (!root) throw new Error("ไฟล์หน้านี้ไม่มีข้อมูล SVG");
  const only = o.onlyVids ? new Set(o.onlyVids) : null;
  const page = pageBoxOf(root);
  let box = o.crop ?? page;
  if (!o.crop && only) {
    const b = opsBox(collectDrawOps(svg, { onlyVids: only }).ops);
    if (b) box = b;
  }
  const margin = (o.marginMm ?? 0) / (o.mmPerUnit || 1);
  if (margin > 0) box = { x: box.x - margin, y: box.y - margin, w: box.w + 2 * margin, h: box.h + 2 * margin };

  let saSeq = 0;
  const clean = (list: XNode[], selecting: boolean): XNode[] => {
    const out: XNode[] = [];
    for (const n of list) {
      if (n.t === "raw") { if (!n.raw.startsWith("<!--") && !n.raw.startsWith("<?") && !n.raw.startsWith("<!DOCTYPE")) out.push(n); continue; }
      if (n.t === "text") { out.push(n); continue; }
      const tag = localTag(n.tag);
      if (tag === "script") continue;
      const p = props(n);
      if (isHidden(n, p) && !SKIP_WALK.has(tag)) continue;
      const selfOn = !!only && n.attrs.some(([k, v]) => k === "data-vid" && only.has(v));
      // โหมดเลือก: เก็บ defs/style เสมอ · ชิ้นที่ไม่เกี่ยวกับที่เลือก = ทิ้ง
      if (selecting && only && !selfOn && !SKIP_WALK.has(tag) && !keepEl(n, only)) continue;
      const attrs = n.attrs.filter(([k]) => !k.startsWith("data-ve-") && k !== "data-vid" && k !== STROKE_ALIGN_ATTR).map(([k, v]): [string, string] => {
        if ((k === "href" || k === "xlink:href") && o.resolveHref) { const r = o.resolveHref(v); return [k, r ?? v]; }
        return [k, v];
      });
      // ตำแหน่งเส้นด้านใน/นอก: SVG ไม่มีคำสั่งนี้ → แตกเป็น พื้น + เส้นหนา 2 เท่าที่ตัดด้วย clipPath (ไฟล์ไปเปิดที่ไหนก็เหมือนจอ)
      const sd = attr(n, STROKE_ALIGN_ATTR) ? shapeToD(n) : null;
      const al = sd && p.stroke && p.stroke !== "none" ? alignOf(n, tag, sd) : "center";
      if (sd && al !== "center") {
        const id = `ve-sa-${++saSeq}`;
        const sw = num(p["stroke-width"], 1);
        const outer = attrs.filter(([k]) => k === "transform" || k === "clip-path" || k === "mask" || k === "opacity" || k === "id");
        const inner = attrs.filter(([k]) => !["transform", "clip-path", "mask", "opacity", "id"].includes(k));
        const styled = (extra: string): [string, string][] => { const st = inner.find(([k]) => k === "style")?.[1]; return [...inner.filter(([k]) => k !== "style"), ["style", `${st ? st.replace(/;?s*$/, ";") : ""}${extra}`]]; };
        const clipD = al === "inside" ? sd : `${OUTSIDE_RECT_D} ${sd}`;
        const clipRule = al === "inside" ? (p["fill-rule"] === "evenodd" ? "evenodd" : "nonzero") : "evenodd";
        out.push({ t: "el", tag: "g", attrs: outer, children: [
          { t: "el", tag: "clipPath", attrs: [["id", id], ["clipPathUnits", "userSpaceOnUse"]], children: [{ t: "el", tag: "path", attrs: [["d", clipD], ["clip-rule", clipRule]], children: [] }] },
          ...(p.fill !== "none" ? [{ t: "el" as const, tag: n.tag, attrs: styled("stroke:none"), children: [] }] : []),
          { t: "el", tag: n.tag, attrs: [...styled(`fill:none;stroke-width:${Math.round(sw * 2 * 10000) / 10000}`), ["clip-path", `url(#${id})`]], children: [] },
        ] });
        continue;
      }
      // ของใน defs/clipPath/symbol/gradient = ของอ้างอิง ต้องเก็บครบทั้งก้อน (ไม่งั้นกรอบตัดขอบว่าง → ภาพหายหมด · ตัวอักษรที่แปลงเป็นเส้นหาย)
      out.push({ t: "el", tag: n.tag, attrs, children: clean(n.children, selecting && !selfOn && !SKIP_WALK.has(tag)) });
    }
    return out;
  };
  const children = clean(root.children, !!only);
  const r = (v: number) => String(Math.round(v * 1000) / 1000);
  const mm = o.mmPerUnit || 1;
  const rootAttrs = root.attrs.filter(([k]) => !["viewBox", "width", "height", "x", "y", "style"].includes(k) && !k.startsWith("data-"));
  if (!rootAttrs.some(([k]) => k === "xmlns")) rootAttrs.unshift(["xmlns", "http://www.w3.org/2000/svg"]);
  if (serializeXml(children).includes("xlink:") && !rootAttrs.some(([k]) => k === "xmlns:xlink")) rootAttrs.push(["xmlns:xlink", "http://www.w3.org/1999/xlink"]);
  rootAttrs.push(["viewBox", `${r(box.x)} ${r(box.y)} ${r(box.w)} ${r(box.h)}`], ["width", `${r(box.w * mm)}mm`], ["height", `${r(box.h * mm)}mm`]);
  const out = serializeXml([{ t: "el", tag: root.tag, attrs: rootAttrs, children }]);
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${out}`, box };
}

/* ───────── ตัวช่วย ───────── */

/** ขนาดพิกเซลของ PNG ตาม dpi (เกินเพดาน = ลดลงให้ + scaled=true) */
export function exportPixelSize(box: Box, mmPerUnit: number, dpi: number): { w: number; h: number; dpi: number; scaled: boolean } {
  const inch = (u: number) => (u * mmPerUnit) / 25.4;
  let d = dpi;
  const wi = inch(box.w), hi = inch(box.h);
  const fit = Math.min(EXPORT_MAX_SIDE / Math.max(wi * d, 1), Math.sqrt(EXPORT_MAX_PIXELS / Math.max(wi * d * hi * d, 1)), 1);
  const scaled = fit < 1;
  if (scaled) d = d * fit;
  return { w: Math.max(1, Math.round(wi * d)), h: Math.max(1, Math.round(hi * d)), dpi: Math.round(d), scaled };
}

/** ชื่อไฟล์ส่งออก เช่น "ป้ายร้าน-หน้า1-เลือก-300dpi.png" */
export function exportFileName(base: string, fmt: ExportFormat, o: { scope: ExportScope; page?: number; pages?: number; dpi?: number }): string {
  const stem = base.replace(/\.[a-z0-9]{2,5}$/i, "").replace(/[\\/:*?"<>|]+/g, "-").trim() || "งาน";
  const parts = [stem];
  if ((o.pages ?? 1) > 1 && o.page) parts.push(`หน้า${o.page}`);
  if (o.scope === "selection") parts.push("เลือก");
  if ((fmt === "png" || fmt === "jpg") && o.dpi) parts.push(`${o.dpi}dpi`);
  return `${parts.join("-")}.${fmt}`;
}

export const EXPORT_FORMAT_LABEL: Record<ExportFormat, string> = { png: "PNG (ภาพ)", jpg: "JPG (ภาพ พื้นขาว)", svg: "SVG (เวกเตอร์)", pdf: "PDF" };
