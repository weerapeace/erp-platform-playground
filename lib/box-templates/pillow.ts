/**
 * 📦 กล่องหมอน (pillow box · รอบ 2 ชุด 3 · เจ้าของเลือก 2026-12-20)
 *   หน้า-หลังโค้งออกเป็นทรงหมอน · หัวท้ายเป็น "รอยพับโค้ง" + ลิ้นรูปเลนส์พับปิด · ปีกกาวข้างเดียว
 *   W = ยาว · D = หน้ากว้าง (วัดตามผิวโค้ง) · H = ป่องสูงสุด (หนา) · ลิ้นปลายลึก = H/2 (เท่าที่ผิวป่อง)
 *   ⚠️ รอยพับโค้งสร้างผ่าน buildPart ไม่ได้ (ระบบรวมเป็นเส้นตรงเส้นเดียว) → ประกอบ Part เองทีละท่อน
 *   3D: ผิวโค้งแบ่งเป็นแถบตามยาว (หลายชิ้นต่อ 1 แผง · key ไม่ซ้ำ) · ลิ้นปลายแสดงแบบแผ่นเรียบปิดหัวท้าย (ภาพประกอบ ไม่ใช่การจำลองกระดาษโค้งจริง)
 *   ⚠️ ห้ามเรียกค่าจาก @/lib/box-studio นอกฟังก์ชัน
 */
import { baseKitDoc, mul4, round, tr4, type BoxDoc, type Crease, type Generated, type Issue, type Mat4, type Part, type Pt, type ScenePiece } from "@/lib/box-studio";
import { makePhases, phaseAt } from "./fold-kit";
import type { BoxTemplate, FlatDim, FlatHandle } from "./types";

const N_ARC = 16;     // ท่อนต่อรอยพับโค้ง 1 เส้น
const STRIPS = 9;     // แถบ 3D ต่อหน้า (เลขคี่ → แถบกลางนอนราบ)

function geo(d: BoxDoc) {
  const p = d.parameters, e = round(p.H / 2, 2);
  const yT = e, yB = e + p.W, x1 = p.G, x2 = p.G + p.D, x3 = p.G + 2 * p.D;
  const R2 = (p.D * p.D / 4 + e * e) / (2 * e);          // วงกลมของเส้นโค้งบนแผ่นคลี่ (คอร์ด D · ลึก e)
  const sag = (u: number) => Math.sqrt(Math.max(0, R2 * R2 - (u - p.D / 2) ** 2)) - (R2 - e);
  return { p, e, yT, yB, x1, x2, x3, sag };
}
/** ครึ่งมุมผิวโค้ง φ ที่ความยาวโค้ง D ป่อง s (แบ่งครึ่งหา) */
function solvePhi(D: number, s: number): number {
  if (s <= 0) return 1e-4;
  let lo = 1e-4, hi = Math.PI - 1e-3;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if ((D / (2 * m)) * (1 - Math.cos(m)) < s) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
const chordOf = (D: number, H: number) => { const f = solvePhi(D, H / 2); return (D / f) * Math.sin(f); };

function buildPillow(d: BoxDoc): Part {
  const { p, yT, yB, x1, x2, x3, sag } = geo(d);
  const arc = (x0: number, y0: number, dir: 1 | -1, rev = false): Pt[] => {
    const pts: Pt[] = Array.from({ length: N_ARC + 1 }, (_, i) => { const u = (p.D * i) / N_ARC; return [round(x0 + u, 3), round(y0 + dir * sag(u), 3)] as Pt; });
    return rev ? pts.reverse() : pts;
  };
  const ch = Math.min(p.G * 0.6, p.W / 4);
  const glue: Pt[] = [[0, yT + ch], [x1, yT], [x1, yB], [0, yB - ch]];
  // หน้า: รอยพับบน (โค้งเข้าหาหน้า) → ข้าง → รอยพับล่าง → ข้าง
  const face = (x0: number): Pt[] => [...arc(x0, yT, 1), ...arc(x0, yB, -1, true)];
  const lensTop = (x0: number): Pt[] => [...arc(x0, yT, -1), ...arc(x0, yT, 1, true).slice(1, -1)];
  const lensBot = (x0: number): Pt[] => [...arc(x0, yB, 1), ...arc(x0, yB, -1, true).slice(1, -1)];
  const panels = [
    { id: "glue", th: "ปีกกาว", en: "Glue flap", poly: glue },
    { id: "front", th: "หน้า", en: "Front", poly: face(x1) },
    { id: "back", th: "หลัง", en: "Back", poly: face(x2) },
    { id: "front-t", th: "ลิ้นหัว (หน้า)", en: "Front top lobe", poly: lensTop(x1) },
    { id: "back-t", th: "ลิ้นหัว (หลัง)", en: "Back top lobe", poly: lensTop(x2) },
    { id: "front-b", th: "ลิ้นท้าย (หน้า)", en: "Front bottom lobe", poly: lensBot(x1) },
    { id: "back-b", th: "ลิ้นท้าย (หลัง)", en: "Back bottom lobe", poly: lensBot(x2) },
  ];
  const creases: Crease[] = [
    { id: "c-glue", a: [x1, yT], b: [x1, yB], panels: ["front", "glue"] },
    { id: "c-side", a: [x2, yT], b: [x2, yB], panels: ["front", "back"] },
  ];
  for (const [face0, x0] of [["front", x1], ["back", x2]] as const) for (const [end, y0, dir] of [["t", yT, 1], ["b", yB, -1]] as const) {
    const pts = arc(x0, y0, dir);
    for (let i = 0; i < N_ARC; i++) creases.push({ id: `c-${face0}-${end}${i}`, a: pts[i], b: pts[i + 1], panels: [face0, `${face0}-${end}`] });
  }
  const outline: Pt[] = [
    [0, yT + ch], [x1, yT],
    ...arc(x1, yT, -1).slice(1), ...arc(x2, yT, -1).slice(1),
    [x3, yB],
    ...arc(x2, yB, 1, true).slice(1), ...arc(x1, yB, 1, true).slice(1),
    [0, yB - ch],
  ];
  return {
    code: "body", th: "ตัวกล่องหมอน", en: "Pillow box", outline, creases, glue: [glue], panels,
    w: round(x3, 2), h: round(yB + yT, 2), perSet: 1,
    flute: { th: "เกรนตามความยาว", en: "Grain along length" },
  };
}

const lerpM = (a: Mat4, b: Mat4, k: number): Mat4 => a.map((v, i) => v + (b[i] - v) * k) as Mat4;
const cols = (c0: number[], c1: number[], c2: number[], t: number[]): Mat4 => [c0[0], c0[1], c0[2], 0, c1[0], c1[1], c1[2], 0, c2[0], c2[1], c2[2], 0, t[0], t[1], t[2], 1];

/**
 * เมทริกซ์ของแถบบนผิวหน้า (u = ระยะตามผิวจากขอบซ้ายของหน้า บนกระดาษ) ที่ระดับป่อง k2 · หน้าหลังพับกลับใต้ตาม k1
 * กระดาษ (x, หนา, y) → โลก: ยาวตามแกน X · กว้างตามแกน Z · ป่องตามแกน Y
 */
function faceMat(d: BoxDoc, which: "front" | "back", uMid: number, k1: number, k2: number): Mat4 {
  const { p, yT } = geo(d), t = p.t, D = p.D, yMid = yT + p.W / 2;
  const x0 = which === "front" ? p.G : p.G + D;
  const lenCol = [1, 0, 0];
  if (k2 <= 0 && which === "back" && k1 < 1) {
    // ขั้นแรก: หน้าหลังหมุนรอบรอยพับข้าง (z = −D/2) ลงไปอยู่ใต้หน้า
    const flat = cols([0, 0, -1], [0, 1, 0], lenCol, [0, t, 0]);
    const at = mul4(tr4(0, 0, D / 2), flat);                    // ยังไม่หมุน: ต่อจากหน้าไปทาง −Z
    const base: Mat4 = mul4(at, tr4(-x0 + D, 0, -yMid));
    const a = Math.PI * k1, c = Math.cos(a), s = Math.sin(a);
    const rot: Mat4 = [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];   // หมุนรอบแกน X (ใต้ลง)
    return mul4(tr4(0, t, -D / 2), mul4(rot, mul4(tr4(0, -t, D / 2), base)));
  }
  const phi = Math.max(solvePhi(D, (p.H / 2) * k2), 1e-4), R = D / (2 * phi);
  const s = R * (1 - Math.cos(phi)), ym = t + s;
  let P: number[], T: number[], Nn: number[];
  if (which === "front") {
    const th = phi - (2 * phi * uMid) / D;
    P = [0, ym + R * (Math.cos(th) - Math.cos(phi)), R * Math.sin(th)];
    T = [0, Math.sin(th), -Math.cos(th)]; Nn = [0, Math.cos(th), Math.sin(th)];
  } else {
    const th = -phi + (2 * phi * uMid) / D;
    P = [0, ym - R * (Math.cos(th) - Math.cos(phi)), R * Math.sin(th)];
    T = [0, Math.sin(th), Math.cos(th)]; Nn = [0, -Math.cos(th), Math.sin(th)];
  }
  const xp = x0 + uMid;
  return cols(T, Nn, lenCol, [P[0] - T[0] * xp - yMid, P[1] - T[1] * xp, P[2] - T[2] * xp]);
}

/** ลิ้นปลายตอนปิด: แผ่นเรียบตั้งปิดหัว/ท้าย (ย่อกว้างให้พอดีช่องปลาย) */
function lobeClosed(d: BoxDoc, which: "front" | "back", end: "t" | "b"): Mat4 {
  const { p, yT, yB } = geo(d), t = p.t, D = p.D, c = chordOf(D, p.H), sc = c / D, ym = t + p.H / 2;
  const x0 = which === "front" ? p.G : p.G + D, xc = x0 + D / 2;
  const up = which === "front" ? 1 : -1;                     // หน้า: ส่วนที่โค้งเข้าหน้าชี้ขึ้น · หลัง: ชี้ลง
  const zs = which === "front" ? -sc : sc;
  const sgnY = (end === "t" ? 1 : -1) * up, y0 = end === "t" ? yT : yB;
  const X0 = (end === "t" ? -1 : 1) * (p.W / 2 + (which === "front" ? t : 0));
  const c0 = [0, 0, zs], c2 = [0, sgnY, 0];
  // หนา: ให้ตัวกำหนดเมทริกซ์เป็นบวก (ไม่กลับด้าน)
  const det = (a: number) => c0[2] * (a * c2[1]);           // c0 · (c1 × c2) โดย c1 = (a, 0, 0)
  const a = det(1) > 0 ? 1 : -1;
  return cols(c0, [a, 0, 0], c2, [X0, ym - sgnY * y0, -zs * xc]);
}

function pillowScene(d: BoxDoc, part: Part, pct: number): ScenePiece[] {
  const ph = pillowPhases(), k1 = phaseAt(ph, "glue", pct), k2 = phaseAt(ph, "puff", pct), ke = phaseAt(ph, "ends", pct);
  const { p, yT, yB, sag } = geo(d), t = p.t, D = p.D;
  const out: ScenePiece[] = [];
  const push = (panel: string, key: string, poly: Pt[], m: Mat4, tone: ScenePiece["tone"] = "body") =>
    out.push({ key: `body:${key}`, pick: panel, code: "body", panel, poly, holes: [], thick: t, m, opacity: 1, tone });
  for (const which of ["front", "back"] as const) {
    const x0 = which === "front" ? p.G : p.G + D;
    // แถบกลางใส่ท้ายสุด (ระบบลายใช้เมทริกซ์ตัวสุดท้ายของแผง → แถบกลางที่นอนราบ)
    const order = Array.from({ length: STRIPS }, (_, i) => i).sort((a, b) => Math.abs(b - (STRIPS - 1) / 2) - Math.abs(a - (STRIPS - 1) / 2));
    for (const i of order) {
      const u0 = (D * i) / STRIPS, u1 = (D * (i + 1)) / STRIPS;
      const poly: Pt[] = [[x0 + u0, yT + sag(u0)], [x0 + u1, yT + sag(u1)], [x0 + u1, yB - sag(u1)], [x0 + u0, yB - sag(u0)]];
      push(which, `${which}#${i}`, poly, faceMat(d, which, (u0 + u1) / 2, which === "front" ? 1 : k1, k2));
    }
    const open = faceMat(d, which, D / 2, which === "front" ? 1 : k1, k2);
    for (const end of ["t", "b"] as const) {
      const id = `${which}-${end}`, pn = part.panels.find((x) => x.id === id)!;
      push(id, id, pn.poly, lerpM(open, lobeClosed(d, which, end), ke), "flap");
    }
  }
  // ปีกกาว: ขั้นแรกพับลงใต้หน้า → แล้วติดด้านในหน้าหลังตรงปลาย
  const gp = part.panels.find((x) => x.id === "glue")!;
  let gm: Mat4;
  if (k1 < 1 && k2 <= 0) {
    const flat = cols([0, 0, -1], [0, 1, 0], [1, 0, 0], [0, t, 0]);
    const base = mul4(tr4(0, 0, D / 2), mul4(flat, tr4(-p.G, 0, -(yT + p.W / 2))));
    const a = -Math.PI * k1, c = Math.cos(a), s = Math.sin(a);
    const rot: Mat4 = [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
    gm = mul4(tr4(0, t, D / 2), mul4(rot, mul4(tr4(0, -t, -D / 2), base)));
  } else {
    gm = mul4(faceMat(d, "back", D - p.G / 2, 1, k2), tr4(2 * D, -t, 0));
  }
  push("glue", "glue", gp.poly, gm, "flap");
  return out;
}

const pillowPhases = () => makePhases([
  ["glue", 2, "พับหน้าหลังลงใต้ ทากาวปีกกาว (โรงงานส่งมาแบน)", "Fold the back under and glue (ships flat)"],
  ["puff", 2, "บีบขอบให้ผิวหน้า-หลังป่องออก", "Squeeze the sides so the faces bow out"],
  ["ends", 2, "พับลิ้นโค้งหัวท้ายปิด", "Fold the curved end lobes closed"],
]);

export const pillowBox: BoxTemplate = {
  id: "pillow-box", th: "กล่องหมอน", en: "Pillow box",
  hintTh: "ผิวโค้งป่อง หัวท้ายพับลิ้นโค้งปิด — ใส่ของขวัญ/เครื่องประดับ", hintEn: "Bowed faces with curved end lobes — gifts, jewellery",
  code: "≈ ECMA หมอน", category: "special", icon: "i:gift",
  fields: { size: ["W", "D", "H"], material: ["t", "G"] },
  sizeAllow: { W: 1, D: 1, H: 1 },
  defaults: () => {
    const d = baseKitDoc("pillow-box");
    Object.assign(d.parameters, { W: 160, D: 80, H: 30, t: 0.45, G: 12 });
    d.parameters.F = d.parameters.H;
    d.material = "กระดาษแข็ง 0.45 มม.";
    return d;
  },
  validate: (d) => {
    const p = d.parameters, out: Issue[] = [];
    const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
    if (p.H < p.t * 6) err("H", `ป่องน้อยเกินไป (ต้องมากกว่า ${round(p.t * 6, 2)} มม.)`, `Too flat (must be over ${round(p.t * 6, 2)} mm)`);
    if (p.H > p.D * 0.55) err("H", `ป่องเกิน 55% ของหน้ากว้าง (${round(p.D * 0.55, 1)} มม.) — ผิวโค้งไม่ได้`, `Bulge over 55% of the face width (${round(p.D * 0.55, 1)} mm) can't curve`);
    if (p.W < p.H + 20) err("W", `ยาวน้อยเกินไปเมื่อเทียบกับความป่อง (ต้องมากกว่า ${round(p.H + 20, 1)} มม.)`, `Too short for this bulge (must be over ${round(p.H + 20, 1)} mm)`);
    if (p.G * 2 > p.W) err("G", "ปีกกาวกว้างเกินครึ่งความยาว", "Glue flap is wider than half the length");
    if (p.G < 8) out.push({ level: "warning", field: "G", th: "ปีกกาวแคบกว่า 8 มม. อาจติดไม่แน่น", en: "Glue flap under 8 mm may not hold" });
    return out;
  },
  generate: (d): Generated => {
    const part = buildPillow(d), { p, x1, x2, yT, yB } = geo(d);
    return {
      parts: [part], body: part, geo: { x0: x1, x1: x2, y0: yT, y1: yB, cx: (x1 + x2) / 2, cy: (yT + yB) / 2 },
      slots: null, divider: null, envelope: [round(p.W + p.t, 2), round(chordOf(p.D, p.H) + p.t, 2), round(p.H + 2 * p.t, 2)],
      inner: [round(p.W - p.H, 2), round(chordOf(p.D, p.H) - p.t, 2)], piecesPerSet: 1,
    };
  },
  phases: pillowPhases,
  scene: (d, g, pct) => pillowScene(d, g.body, pct),
  dims: (d, g): FlatDim[] => {
    const { p, x1, x2, yT, yB } = geo(d), b = g.body;
    return [
      { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
      { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
      { a: [x1, yT], b: [x2, yT], off: 14, label: "D", value: p.D },
      { a: [x1, yT], b: [x1, yB], off: 12, label: "W", value: p.W, vertical: true },
    ];
  },
  handles: (d): FlatHandle[] => { const { x2, yT, yB } = geo(d); return [{ at: [x2, (yT + yB) / 2], key: "D", axis: "x", dir: 1 }, { at: [(x2 + geo(d).x1) / 2, yB], key: "W", axis: "y", dir: 1 }]; },
  panelField: { front: "D", back: "D", glue: "G", "front-t": "H", "back-t": "H", "front-b": "H", "back-b": "H" },
  guideTh: (d) => {
    const p = d.parameters;
    return {
      summary: `กล่องหมอน · ${d.material} หนา ${p.t} มม. · ยาว ${p.W} × หน้ากว้าง ${p.D} (ตามผิวโค้ง) × ป่อง ${p.H} มม. · ลิ้นปลายลึก ${round(p.H / 2, 1)} มม.`,
      steps: ["1. ตัดตามเส้นแดง · กดรอยพับโค้งให้ลึก (ใช้มีดรอยพับโค้ง)", "2. พับหน้าหลังลงใต้ ทากาวปีกกาวติดด้านในขอบหลัง", "3. บีบขอบให้ผิวป่อง แล้วพับลิ้นโค้งหัวท้ายเข้าทับกัน"].join("\n"),
    };
  },
};
