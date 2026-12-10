/**
 * Vector Editor — เรขาคณิตล้วน (ไม่พึ่ง DOM · เทสต์ใน Node ได้) · เซสชัน 2
 *   Mat = เมทริกซ์ 2 มิติแบบ SVG [a b c d e f] (x' = a·x + c·y + e · y' = b·x + d·y + f)
 *   parseTransform = อ่าน transform="matrix() translate() scale() rotate() skewX() skewY()" ทั้งรายการ
 *   pathBounds = กรอบจริงของ path d (รวมคำสั่งสัมพัทธ์/H V S T Q A · โค้งเบซิเยร์หาจุดสุดจริง ไม่ใช่กรอบจุดควบคุม) + นับจุดโหนด
 *   shapeToPath = rect/circle/ellipse/line/polyline/polygon → path d (ให้ตัววาด/ตัวคลิกใช้ Path2D ชุดเดียว)
 * ใช้ที่: lib/vector-editor/scene.ts (ตัววาด/คลิก) · เทสต์ lib/__tests__/vector-editor-core.test.ts
 */

export type Mat = [number, number, number, number, number, number];
export const IDENT: Mat = [1, 0, 0, 1, 0, 0];
/** กรอบ [x0, y0, x1, y1] · กรอบว่าง = EMPTY_BOX (x0 > x1) */
export type Box = [number, number, number, number];
export const EMPTY_BOX: Box = [Infinity, Infinity, -Infinity, -Infinity];

/** m × n (ใช้ n ก่อน แล้วค่อย m — แบบเดียวกับ transform ซ้อนใน SVG: parent × child) */
export function mul(m: Mat, n: Mat): Mat {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}
export function inv(m: Mat): Mat {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det) return [...IDENT];
  const a = m[3] / det, b = -m[1] / det, c = -m[2] / det, d = m[0] / det;
  return [a, b, c, d, -(a * m[4] + c * m[5]), -(b * m[4] + d * m[5])];
}
export function apply(m: Mat, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}
export const isIdent = (m: Mat) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
export const translateMat = (x: number, y: number): Mat => [1, 0, 0, 1, x, y];
/** ขนาดเฉลี่ยของการขยาย (ใช้คูณความหนาเส้น/ระยะคลิก) */
export const matScale = (m: Mat) => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const nums = (s: string) => (s.match(NUM) ?? []).map(Number);

/** transform="..." → Mat (รายการหลายคำสั่งคูณซ้ายไปขวา) · อ่านไม่ออก = IDENT */
export function parseTransform(s: string | null | undefined): Mat {
  if (!s) return [...IDENT];
  let m: Mat = [...IDENT];
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/gi;
  let t: RegExpExecArray | null;
  while ((t = re.exec(s))) {
    const a = nums(t[2]);
    const op = t[1].toLowerCase();
    let n: Mat = [...IDENT];
    if (op === "matrix" && a.length >= 6) n = [a[0], a[1], a[2], a[3], a[4], a[5]];
    else if (op === "translate") n = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    else if (op === "scale") n = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    else if (op === "rotate") {
      const r = ((a[0] ?? 0) * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
      n = [cos, sin, -sin, cos, 0, 0];
      if (a.length >= 3) n = mul(mul([1, 0, 0, 1, a[1], a[2]], n), [1, 0, 0, 1, -a[1], -a[2]]);
    } else if (op === "skewx") n = [1, 0, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (op === "skewy") n = [1, Math.tan(((a[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = mul(m, n);
  }
  return m;
}
/** Mat → "matrix(...)" (ปัดทศนิยม 6 ตำแหน่ง) */
export function matToString(m: Mat): string {
  const r = (v: number) => String(Math.round(v * 1e6) / 1e6);
  return `matrix(${m.map(r).join(" ")})`;
}

export function boxEmpty(b: Box): boolean { return !(b[0] <= b[2] && b[1] <= b[3]); }
export function unionBox(a: Box, b: Box): Box {
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}
/** กรอบหลังแปลงด้วย m (กรอบใหม่ครอบ 4 มุม) */
export function xfBox(m: Mat, b: Box): Box {
  if (boxEmpty(b)) return [...EMPTY_BOX];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of [[b[0], b[1]], [b[2], b[1]], [b[0], b[3]], [b[2], b[3]]]) {
    const px = m[0] * x + m[2] * y + m[4], py = m[1] * x + m[3] * y + m[5];
    if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
  }
  return [x0, y0, x1, y1];
}
export const boxesTouch = (a: Box, b: Box) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
export const boxContains = (outer: Box, inner: Box) => inner[0] >= outer[0] && inner[2] <= outer[2] && inner[1] >= outer[1] && inner[3] <= outer[3];

/** ค่าสุดของเบซิเยร์ 1 แกน (p0..p3) → ค่า t ใน (0,1) ที่อนุพันธ์เป็น 0 */
function cubicExtrema(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3, b = 2 * (p0 - 2 * p1 + p2), c = p1 - p0;
  const out: number[] = [];
  if (Math.abs(a) < 1e-12) { if (Math.abs(b) > 1e-12) out.push(-c / b); }
  else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) { const s = Math.sqrt(disc); out.push((-b + s) / (2 * a), (-b - s) / (2 * a)); }
  }
  return out.filter((t) => t > 0 && t < 1);
}
const cubicAt = (p0: number, p1: number, p2: number, p3: number, t: number) => {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
};

/**
 * กรอบของ path d ในพิกัดของ path เอง + จำนวนจุดโหนด (นับปลายส่วนโค้ง/เส้น ไม่นับ Z)
 *   โค้งเบซิเยร์ = จุดสุดจริง · ส่วนโค้งวงรี (A) = ปลาย 2 ข้าง + ระยะรัศมีจากกึ่งกลางคอร์ด (กรอบหลวมเล็กน้อยแต่ไม่ตกขอบ)
 */
/**
 * จุดสุดขอบของส่วนโค้ง SVG (คำสั่ง A) — แปลงเป็นแบบมีจุดศูนย์กลางตามสเปก SVG (F.6.5)
 * แล้วเพิ่มจุดที่ x/y สุดขอบซึ่งอยู่ในช่วงที่โค้งกวาดผ่าน (เดิมประมาณผิด: ครึ่งวงรีแนวนอนได้ความสูง 0)
 */
function arcExtremes(x1: number, y1: number, rx: number, ry: number, phiDeg: number, fa: boolean, fs: boolean, x2: number, y2: number, add: (x: number, y: number) => void) {
  if (!rx || !ry || (x1 === x2 && y1 === y2)) return;
  const phi = (phiDeg * Math.PI) / 180, c = Math.cos(phi), s = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = c * dx + s * dy, y1p = -s * dx + c * dy;
  const lam = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lam > 1) { const k = Math.sqrt(lam); rx *= k; ry *= k; }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let co = den ? Math.sqrt(Math.max(0, num / den)) : 0;
  if (fa === fs) co = -co;
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!fs && dt > 0) dt -= 2 * Math.PI; else if (fs && dt < 0) dt += 2 * Math.PI;
  const pt = (t: number) => add(cx + rx * c * Math.cos(t) - ry * s * Math.sin(t), cy + rx * s * Math.cos(t) + ry * c * Math.sin(t));
  const inSweep = (t: number) => {
    const TAU = 2 * Math.PI;
    let r = ((t - t1) % TAU + TAU) % TAU;
    if (dt < 0) r = r === 0 ? 0 : r - TAU;
    return dt >= 0 ? r <= dt : r >= dt;
  };
  const tx = Math.atan2(-ry * s, rx * c), ty = Math.atan2(ry * c, rx * s);
  for (const t of [tx, tx + Math.PI, ty, ty + Math.PI]) if (inSweep(t)) pt(t);
}

export function pathBounds(d: string | null | undefined): { box: Box; nodes: number } {
  const box: Box = [...EMPTY_BOX];
  if (!d) return { box, nodes: 0 };
  const add = (x: number, y: number) => {
    if (x < box[0]) box[0] = x; if (x > box[2]) box[2] = x;
    if (y < box[1]) box[1] = y; if (y > box[3]) box[3] = y;
  };
  const addCubic = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    add(x3, y3);
    for (const t of cubicExtrema(x0, x1, x2, x3)) add(cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t));
    for (const t of cubicExtrema(y0, y1, y2, y3)) add(cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t));
  };
  const toks = d.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  let i = 0, cmd = "", x = 0, y = 0, sx = 0, sy = 0, cx = 0, cy = 0, qx = 0, qy = 0, prev = "", nodes = 0;
  const n = () => Number(toks[i++]);
  const has = () => i < toks.length && !/^[a-zA-Z]$/.test(toks[i]);
  while (i < toks.length) {
    if (/^[a-zA-Z]$/.test(toks[i])) cmd = toks[i++];
    else if (!cmd) { i++; continue; }
    const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === "Z") { x = sx; y = sy; prev = "Z"; if (!has()) continue; }
    if (!has() && C !== "Z") { i++; continue; }
    switch (C) {
      case "M": x = ox + n(); y = oy + n(); sx = x; sy = y; add(x, y); nodes++; cmd = rel ? "l" : "L"; break;
      case "L": x = ox + n(); y = oy + n(); add(x, y); nodes++; break;
      case "H": x = ox + n(); add(x, y); nodes++; break;
      case "V": y = oy + n(); add(x, y); nodes++; break;
      case "C": {
        const x1 = ox + n(), y1 = oy + n(), x2 = ox + n(), y2 = oy + n(), x3 = ox + n(), y3 = oy + n();
        addCubic(x, y, x1, y1, x2, y2, x3, y3); cx = x2; cy = y2; x = x3; y = y3; nodes++; break;
      }
      case "S": {
        const x1 = prev === "C" || prev === "S" ? 2 * x - cx : x, y1 = prev === "C" || prev === "S" ? 2 * y - cy : y;
        const x2 = ox + n(), y2 = oy + n(), x3 = ox + n(), y3 = oy + n();
        addCubic(x, y, x1, y1, x2, y2, x3, y3); cx = x2; cy = y2; x = x3; y = y3; nodes++; break;
      }
      case "Q": {
        const x1 = ox + n(), y1 = oy + n(), x3 = ox + n(), y3 = oy + n();
        addCubic(x, y, x + (2 / 3) * (x1 - x), y + (2 / 3) * (y1 - y), x3 + (2 / 3) * (x1 - x3), y3 + (2 / 3) * (y1 - y3), x3, y3);
        qx = x1; qy = y1; x = x3; y = y3; nodes++; break;
      }
      case "T": {
        const x1 = prev === "Q" || prev === "T" ? 2 * x - qx : x, y1 = prev === "Q" || prev === "T" ? 2 * y - qy : y;
        const x3 = ox + n(), y3 = oy + n();
        addCubic(x, y, x + (2 / 3) * (x1 - x), y + (2 / 3) * (y1 - y), x3 + (2 / 3) * (x1 - x3), y3 + (2 / 3) * (y1 - y3), x3, y3);
        qx = x1; qy = y1; x = x3; y = y3; nodes++; break;
      }
      case "A": {
        const rx = Math.abs(n()), ry = Math.abs(n()), phi = n(), fa = n(), fs = n();
        const x3 = ox + n(), y3 = oy + n();
        add(x3, y3);
        arcExtremes(x, y, rx, ry, phi, fa !== 0, fs !== 0, x3, y3, add);
        x = x3; y = y3; nodes++; break;
      }
      default: i++;
    }
    prev = C;
  }
  return { box, nodes };
}

const f = (v: number) => String(Math.round(v * 1000) / 1000);
/** รูปทรงพื้นฐาน → path d · ไม่ใช่รูปทรง/ขนาด 0 = null */
export function shapeToPath(tag: string, a: (name: string) => string | null): string | null {
  const g = (k: string, def = 0) => { const v = parseFloat(a(k) ?? ""); return Number.isFinite(v) ? v : def; };
  switch (tag) {
    case "rect": {
      const x = g("x"), y = g("y"), w = g("width"), h = g("height");
      if (w <= 0 || h <= 0) return null;
      let rx = a("rx") != null ? g("rx") : a("ry") != null ? g("ry") : 0;
      let ry = a("ry") != null ? g("ry") : rx;
      rx = Math.min(Math.abs(rx), w / 2); ry = Math.min(Math.abs(ry), h / 2);
      if (!rx || !ry) return `M${f(x)} ${f(y)}H${f(x + w)}V${f(y + h)}H${f(x)}Z`;
      return `M${f(x + rx)} ${f(y)}H${f(x + w - rx)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w)} ${f(y + ry)}V${f(y + h - ry)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x + w - rx)} ${f(y + h)}H${f(x + rx)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x)} ${f(y + h - ry)}V${f(y + ry)}A${f(rx)} ${f(ry)} 0 0 1 ${f(x + rx)} ${f(y)}Z`;
    }
    case "circle": case "ellipse": {
      const cx = g("cx"), cy = g("cy");
      const rx = tag === "circle" ? g("r") : g("rx"), ry = tag === "circle" ? g("r") : g("ry", rx);
      if (rx <= 0 || ry <= 0) return null;
      return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`;
    }
    case "line": return `M${f(g("x1"))} ${f(g("y1"))}L${f(g("x2"))} ${f(g("y2"))}`;
    case "polyline": case "polygon": {
      const p = nums(a("points") ?? "");
      if (p.length < 4) return null;
      let d = `M${f(p[0])} ${f(p[1])}`;
      for (let i = 2; i + 1 < p.length; i += 2) d += `L${f(p[i])} ${f(p[i + 1])}`;
      return tag === "polygon" ? d + "Z" : d;
    }
    default: return null;
  }
}
