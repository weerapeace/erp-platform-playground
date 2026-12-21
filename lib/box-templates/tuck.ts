/**
 * 📦 "ecma-ste" กล่องฝาเสียบตรง (Straight Tuck End) — กล่องกระดาษแข็งพับขึ้นรูป (สบู่ เครื่องสำอาง อาหารเสริม)
 *   ปีกกาว | หน้า W | ข้าง D | หลัง W | ข้าง D · ฝาบน + ฝาล่าง ติดผนังหลังทั้งคู่ (ฝาเสียบตรง) · ลิ้นเสียบ · ปีกกันฝุ่นบนผนังข้าง
 *   3D: ผนังหน้าตั้งที่ Z = +D/2 · ก้นที่ Y = 0 (ใช้ standMatrix ของ rsc.ts)
 */
import { baseKitDoc, paramOf, round, type BoxDoc, type Generated, type Issue } from "@/lib/box-studio";
import { buildPart, foldMatrices, makePhases, phaseAt, Q, rect, sceneOf, type PanelSpec, type Vec3 } from "./fold-kit";
import { standMatrix } from "./rsc";
import type { BoxTemplate, FlatDim, FlatHandle } from "./types";

function layout(doc: BoxDoc) {
  const p = doc.parameters, t = p.t, tk = paramOf(p, "tuck");
  const g = Math.max(t, 1.5);                         // ร่องเว้นข้างปีกกันฝุ่น
  const dh = Math.max(8, Math.min(p.W * 0.45, p.D)); // ปีกกันฝุ่น (พับเข้าตามแนวกว้าง)
  const yT = p.D + tk, yB = yT + p.H;
  const xs = [p.G, p.G + p.W, p.G + p.W + p.D, p.G + 2 * p.W + p.D, p.G + 2 * p.W + 2 * p.D];
  return { p, t, tk, g, dh, yT, yB, xs };
}

function makePart(doc: BoxDoc) {
  const { p, t, tk, g, dh, yT, yB, xs } = layout(doc);
  const c = Math.min(p.G * 0.6, p.H / 6), ct = Math.min(tk * 0.6, p.W / 4), cd = Math.min(dh / 2, p.D / 3);
  const tuckPoly = (y0: number, dir: 1 | -1) => {
    const y1 = y0 + dir * tk, yc = y0 + dir * (tk - ct);
    return [[xs[2] + t, y0], [xs[2] + t, yc], [xs[2] + t + ct, y1], [xs[3] - t - ct, y1], [xs[3] - t, yc], [xs[3] - t, y0]] as [number, number][];
  };
  const dust = (a: number, b: number, y0: number, dir: 1 | -1) => [[a + g, y0], [a + g, y0 + dir * dh], [b - g - cd, y0 + dir * dh], [b - g, y0 + dir * (dh - cd)], [b - g, y0]] as [number, number][];
  const panels: PanelSpec[] = [
    { id: "glue", th: "ปีกกาว", en: "Glue flap", poly: [[0, yT + c], [p.G, yT], [p.G, yB], [0, yB - c]], glue: true },
    { id: "front", th: "หน้า", en: "Front", poly: rect(xs[0], yT, xs[1], yB) },
    { id: "right", th: "ข้างขวา", en: "Right side", poly: rect(xs[1], yT, xs[2], yB) },
    { id: "back", th: "หลัง", en: "Back", poly: rect(xs[2], yT, xs[3], yB) },
    { id: "left", th: "ข้างซ้าย", en: "Left side", poly: rect(xs[3], yT, xs[4], yB) },
    { id: "t-lid", th: "ฝาบน", en: "Top lid", poly: rect(xs[2], yT - p.D, xs[3], yT) },
    { id: "t-tuck", th: "ลิ้นเสียบบน", en: "Top tuck", poly: tuckPoly(yT - p.D, -1) },
    { id: "t-dustR", th: "ปีกกันฝุ่นบน (ขวา)", en: "Top dust flap (right)", poly: dust(xs[1], xs[2], yT, -1) },
    { id: "t-dustL", th: "ปีกกันฝุ่นบน (ซ้าย)", en: "Top dust flap (left)", poly: dust(xs[3], xs[4], yT, -1) },
    { id: "b-lid", th: "ฝาล่าง", en: "Bottom lid", poly: rect(xs[2], yB, xs[3], yB + p.D) },
    { id: "b-tuck", th: "ลิ้นเสียบล่าง", en: "Bottom tuck", poly: tuckPoly(yB + p.D, 1) },
    { id: "b-dustR", th: "ปีกกันฝุ่นล่าง (ขวา)", en: "Bottom dust flap (right)", poly: dust(xs[1], xs[2], yB, 1) },
    { id: "b-dustL", th: "ปีกกันฝุ่นล่าง (ซ้าย)", en: "Bottom dust flap (left)", poly: dust(xs[3], xs[4], yB, 1) },
  ];
  return buildPart({ code: "body", th: "ตัวกล่อง", en: "Box body", root: "front", panels, flute: { th: "แนวเกรนขนานความสูง", en: "Grain along the height" } });
}

const phasesOf = () => makePhases([
  ["walls", 3, "พับผนังเป็นปลอก ทากาวปีกกาว", "Fold the walls into a sleeve, glue the flap"],
  ["bdust", 1, "พับปีกกันฝุ่นล่างเข้า", "Fold the bottom dust flaps in"],
  ["blid", 1.5, "ปิดฝาล่าง เสียบลิ้น", "Close the bottom lid, insert the tuck"],
  ["tdust", 1, "พับปีกกันฝุ่นบนเข้า", "Fold the top dust flaps in"],
  ["tlid", 1.5, "ปิดฝาบน เสียบลิ้น", "Close the top lid, insert the tuck"],
]);

export const steTuck: BoxTemplate = {
  id: "ecma-ste",
  th: "กล่องฝาเสียบตรง", en: "Straight tuck end carton",
  hintTh: "กล่องกระดาษแข็งพับ ฝาบน-ล่างเสียบด้านเดียวกัน — สบู่ เครื่องสำอาง อาหารเสริม", hintEn: "Folding carton, both tuck lids on the same panel — cosmetics, supplements",
  code: "≈ ECMA A20.20 (STE)", category: "tuck", popular: 7, icon: "i:package",
  fields: { size: ["W", "D", "H"], material: ["t", "G"], flaps: ["tuck"] },
  extraFields: [{ key: "tuck", th: "ลิ้นเสียบ", en: "Tuck flap", group: "flaps", hint: "ส่วนที่เสียบเข้าในกล่อง" }],
  groups: { flaps: { th: "ฝาและลิ้นเสียบ", en: "Lids and tucks", icon: "i:stack" } },
  sizeAllow: { W: 1, D: 1, H: 2 },
  defaults: () => {
    const d = baseKitDoc("ecma-ste", { tuck: 15 });
    Object.assign(d.parameters, { W: 80, D: 50, H: 150, t: 0.5, G: 15 });
    d.parameters.F = d.parameters.H;
    d.material = "กระดาษอาร์ตการ์ด 350 แกรม";
    return d;
  },
  validate: (doc) => {
    const p = doc.parameters, tk = paramOf(p, "tuck"), out: Issue[] = [];
    const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
    const warn = (field: string, th: string, en: string) => out.push({ level: "warning", field, th, en });
    for (const k of ["W", "D", "H"] as const) if (p.t * 8 >= p[k]) err(k, `${k} เล็กเกินไปเมื่อเทียบกับความหนา`, `${k} is too small for this board`);
    if (tk < 5) err("tuck", "ลิ้นเสียบต้องยาวอย่างน้อย 5 มม.", "The tuck must be at least 5 mm");
    if (tk > p.H / 3) err("tuck", `ลิ้นเสียบยาวเกิน 1/3 ความสูง (${round(p.H / 3, 1)} มม.)`, `The tuck is longer than 1/3 of the height (${round(p.H / 3, 1)} mm)`);
    if (tk > p.D) warn("tuck", "ลิ้นเสียบยาวกว่าความลึก เสียบแล้วอาจโก่ง", "The tuck is longer than the depth and may bow");
    if (p.G * 2 > p.H) err("G", "ปีกกาวกว้างเกินครึ่งความสูง", "The glue flap is wider than half the height");
    if (p.G < 10) warn("G", "ปีกกาวแคบกว่า 10 มม. อาจติดไม่แน่น", "Glue flaps under 10 mm may not hold");
    if (p.t > 1) warn("t", "หนากว่า 1 มม. — แบบนี้เหมาะกับกระดาษแข็ง ลูกฟูกหนาจะพับลิ้นยาก", "Over 1 mm — this style suits paperboard; thick board makes the tucks hard to fold");
    return out;
  },
  generate: (doc): Generated => {
    const p = doc.parameters, body = makePart(doc), { yT, yB, xs } = layout(doc);
    return {
      parts: [body], body,
      geo: { x0: xs[0], x1: xs[1], y0: yT, y1: yB, cx: (xs[0] + xs[1]) / 2, cy: (yT + yB) / 2 },
      slots: null, divider: null,
      envelope: [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + 2 * p.t, 2)],
      inner: [round(p.W - p.t, 2), round(p.D - p.t, 2)],
      piecesPerSet: 1,
    };
  },
  phases: () => phasesOf(),
  scene: (doc, g, pct, explode = 0) => {
    const ph = phasesOf(), p = doc.parameters, { xs, yB } = layout(doc);
    const w = phaseAt(ph, "walls", pct);
    const ang = (id: string) => {
      if (id === "front") return 0;
      if (id === "right" || id === "back" || id === "left" || id === "glue") return -Q * w;
      const end = id[0];
      if (id.includes("dust")) return -Q * phaseAt(ph, `${end}dust`, pct);
      const k = phaseAt(ph, `${end}lid`, pct);
      return id.endsWith("tuck") ? -Q * Math.max(0, k * 2 - 1) : -Q * Math.min(1, k * 2);
    };
    const lift = (id: string) => (id === "glue" || id.includes("dust") || id.endsWith("tuck") ? -p.t : 0);
    const mats = foldMatrices(g.body, ang, { place: standMatrix((xs[0] + xs[1]) / 2, yB, p.D / 2 - p.t), lift });
    const EX: Record<string, Vec3> = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], glue: [-1, 0, 0.3] };
    return sceneOf(g.body, mats, {
      thick: p.t,
      tone: (id) => (id === "glue" || id.includes("dust") || id.endsWith("tuck") ? "flap" : "body"),
      explode: explode ? (id) => { const b = EX[id] ?? (id.startsWith("t-") ? [0, 1, 0] as Vec3 : id.startsWith("b-") ? [0, -1, 0] as Vec3 : null); return b ? [b[0] * explode, b[1] * explode, b[2] * explode] : null; } : undefined,
    });
  },
  dims: (doc, g): FlatDim[] => {
    const { p, tk, yT, yB, xs } = layout(doc), b = g.body;
    return [
      { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
      { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
      { a: [xs[0], yT], b: [xs[1], yT], off: 14, label: "W", value: p.W },
      { a: [xs[1], yB], b: [xs[2], yB], off: -14, label: "D", value: p.D },
      { a: [xs[0], yT], b: [xs[0], yB], off: 12, label: "H", value: p.H, vertical: true },
      { a: [xs[3] + 4, yT - p.D - tk], b: [xs[3] + 4, yT - p.D], off: -10, label: "tuck", value: tk, vertical: true },
    ];
  },
  handles: (doc): FlatHandle[] => {
    const { yT, yB, xs } = layout(doc);
    return [
      { at: [xs[1], (yT + yB) / 2], key: "W", axis: "x", dir: 1 },
      { at: [xs[2], (yT + yB) / 2], key: "D", axis: "x", dir: 1 },
      { at: [(xs[0] + xs[1]) / 2, yB], key: "H", axis: "y", dir: 1 },
    ];
  },
  panelField: { front: "W", back: "W", right: "D", left: "D", glue: "G", "t-lid": "D", "b-lid": "D", "t-tuck": "tuck", "b-tuck": "tuck", "t-dustR": "D", "t-dustL": "D", "b-dustR": "D", "b-dustL": "D" },
  guideTh: (doc) => {
    const p = doc.parameters;
    return {
      summary: `กล่องฝาเสียบตรง (STE) · ${doc.material} หนา ${p.t} มม. · ${p.W} × ${p.D} × ${p.H} มม.`,
      steps: [
        "1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า",
        "2. พับผนังเป็นปลอก ทากาวปีกกาวด้านใน",
        "3. ด้านล่าง: พับปีกกันฝุ่นเข้า ปิดฝาล่าง เสียบลิ้น",
        "4. ใส่ของ แล้วปิดด้านบนแบบเดียวกัน",
      ].join("\n"),
    };
  },
};
