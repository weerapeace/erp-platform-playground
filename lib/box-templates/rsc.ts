/**
 * 📦 แบบ "fefco-0201" กล่องฝาพับมาตรฐาน (RSC) — ตัวอย่างแบบที่เขียนด้วย fold-kit ทั้งหมด (ใช้เป็นแม่แบบเวลาเพิ่มแบบใหม่)
 *   แผ่นเดียว: ปีกกาว | หน้า W | ข้าง D | หลัง W | ข้าง D · ปีกบน/ล่างสูง D/2 ชนกันกลางกล่อง · เว้นร่องระหว่างปีก (slot)
 *   makeRsc({ top: false }) = กล่องไม่มีฝาบน (FEFCO 0200) ใช้สูตรเดียวกัน
 *   พิกัด 3D: ผนังหน้าตั้งที่ Z = +D/2 · ก้นที่ Y = 0 · กระดาษพับ "ลง" (มุมลบ) → ด้านที่เห็นในแบบคลี่ 2D = ด้านนอกกล่อง
 */
import { baseKitDoc, mul4, paramOf, round, type BoxDoc, type Generated, type Issue, type Mat4 } from "@/lib/box-studio";
import { buildPart, foldMatrices, makePhases, phaseAt, Q, rect, sceneOf, type PanelSpec, type Vec3 } from "./fold-kit";
import type { BoxTemplate, FlatDim, FlatHandle } from "./types";

/** ตำแหน่งแผงบนกระดาษ (ใช้ร่วมกันระหว่าง สร้างชิ้น · เส้นขนาด · จุดลาก) */
function layout(doc: BoxDoc, top: boolean) {
  const p = doc.parameters, s = paramOf(p, "slot");
  const fh = p.D / 2;                       // ความสูงปีก (ปีกนอกชนกันกลางกล่อง)
  const yT = top ? fh : 0;                  // ขอบบนของผนัง
  const xs = [p.G, p.G + p.W, p.G + p.W + p.D, p.G + 2 * p.W + p.D, p.G + 2 * p.W + 2 * p.D];
  return { p, s, fh, yT, yB: yT + p.H, xs };
}

const WALLS = [["front", "หน้า", "Front"], ["right", "ข้างขวา", "Right side"], ["back", "หลัง", "Back"], ["left", "ข้างซ้าย", "Left side"]] as const;
const MAJOR = new Set(["front", "back"]);

function generate(doc: BoxDoc, top: boolean): Generated {
  const { p, s, fh, yT, yB, xs } = layout(doc, top);
  const c = Math.min(p.G * 0.6, p.H / 4);   // มุมเฉียงปีกกาว
  const panels: PanelSpec[] = [
    { id: "glue", th: "ปีกกาว", en: "Glue flap", poly: [[0, yT + c], [p.G, yT], [p.G, yB], [0, yB - c]], glue: true },
  ];
  WALLS.forEach(([id, th, en], i) => {
    const a = xs[i], b = xs[i + 1], last = i === 3;
    panels.push({ id, th, en, poly: rect(a, yT, b, yB) });
    const fa = a + s / 2, fb = last ? b : b - s / 2;
    const kind = MAJOR.has(id) ? ["ปีกนอก", "major flap"] : ["ปีกใน", "minor flap"];
    if (top) panels.push({ id: `t-${id}`, th: `${kind[0]}บน (${th})`, en: `Top ${kind[1]} (${en})`, poly: rect(fa, 0, fb, fh) });
    panels.push({ id: `b-${id}`, th: `${kind[0]}ล่าง (${th})`, en: `Bottom ${kind[1]} (${en})`, poly: rect(fa, yB, fb, yB + fh) });
  });
  const body = buildPart({ code: "body", th: "ตัวกล่อง", en: "Box body", root: "front", panels, flute: { th: "ลอนตั้ง (ขนานความสูง)", en: "Vertical (along height)" } });
  return {
    parts: [body], body,
    geo: { x0: xs[0], x1: xs[1], y0: yT, y1: yB, cx: (xs[0] + xs[1]) / 2, cy: (yT + yB) / 2 },
    slots: null, divider: null,
    envelope: [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + 2 * p.t, 2)],
    inner: [round(p.W - p.t, 2), round(p.D - p.t, 2)],
    piecesPerSet: 1,
  };
}

function validate(doc: BoxDoc, top: boolean): Issue[] {
  const p = doc.parameters, s = paramOf(doc.parameters, "slot");
  const out: Issue[] = [];
  const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
  const warn = (field: string, th: string, en: string) => out.push({ level: "warning", field, th, en });
  for (const k of ["W", "D", "H"] as const) if (p.t * 4 >= p[k]) err(k, `${k} เล็กเกินไปเมื่อเทียบกับความหนา (ต้องมากกว่า ${round(p.t * 4, 2)} มม.)`, `${k} is too small for this board (must be over ${round(p.t * 4, 2)} mm)`);
  if (s < p.t) err("slot", `ร่องระหว่างปีกต้องกว้างอย่างน้อยเท่าความหนา (${p.t} มม.) ไม่งั้นพับปีกไม่ลง`, `Flap slot must be at least the board thickness (${p.t} mm) or the flaps won't fold`);
  if (s * 2 >= p.D) err("slot", "ร่องกว้างเกินไปเมื่อเทียบกับความกว้างกล่อง", "Slot is too wide for this box width");
  if (p.G * 2 > p.H) err("G", `ปีกกาวกว้างเกินครึ่งความสูง (${round(p.H / 2, 2)} มม.)`, `Glue flap is wider than half the height (${round(p.H / 2, 2)} mm)`);
  if (p.G < 20) warn("G", "ปีกกาวแคบกว่า 20 มม. อาจติดกาวไม่แน่น", "Glue flaps under 20 mm may not hold");
  const w = p.G + 2 * p.W + 2 * p.D, h = p.H + (top ? 2 : 1) * (p.D / 2);
  if (Math.max(w, h) > 2400) warn("W", `แผ่นคลี่ใหญ่ ${round(w)} × ${round(h)} มม. — เช็กขนาดแผ่นที่ร้านมี`, `Blank is ${round(w)} × ${round(h)} mm — check the sheet sizes your supplier has`);
  return out;
}

function phases(top: boolean) {
  return makePhases([
    ["walls", 3, "พับผนังเป็นปลอก ทากาวปีกกาว", "Fold the walls into a tube, glue the flap"],
    ["bminor", 1.5, "พับปีกในด้านล่าง", "Fold the bottom minor flaps"],
    ["bmajor", 1.5, "พับปีกนอกด้านล่าง ปิดเทป", "Fold the bottom major flaps, tape"],
    ...(top ? [
      ["tminor", 1.5, "พับปีกในด้านบน", "Fold the top minor flaps"],
      ["tmajor", 1.5, "พับปีกนอกด้านบน ปิดฝา", "Fold the top major flaps to close"],
    ] as [string, number, string, string][] : []),
  ]);
}

const EXPLODE: Record<string, Vec3> = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], glue: [-1, 0, 0.3] };
function scene(doc: BoxDoc, g: Generated, pct: number, explode: number, top: boolean) {
  const ph = phases(top), p = doc.parameters, part = g.body;
  const { yB, xs } = layout(doc, top);
  const w = phaseAt(ph, "walls", pct);
  const ang = (id: string) => {
    if (id === "front") return 0;
    if (id === "right" || id === "back" || id === "left" || id === "glue") return -Q * w;
    const major = MAJOR.has(id.slice(2));
    const k = id.startsWith("b-") ? phaseAt(ph, major ? "bmajor" : "bminor", pct) : phaseAt(ph, major ? "tmajor" : "tminor", pct);
    return -Q * k;
  };
  // วางผนังหน้าให้ตั้งขึ้น: กระดาษ (x, หนา, y) → (x, −y, หนา) แล้วเลื่อนให้กึ่งกลางกล่องอยู่ที่ X = 0 · ก้นที่ Y = 0 · หน้าอยู่ที่ Z = +D/2
  const stand: Mat4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  const place = mul4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -(xs[0] + xs[1]) / 2, yB, p.D / 2 - p.t, 1], stand);
  // ปีกนอกทับปีกใน (ปีกในขยับเข้าด้านใน 1 ความหนา) · ปีกกาวอยู่ด้านในผนังข้าง
  const lift = (id: string) => (id === "glue" || (id.length > 2 && id[1] === "-" && !MAJOR.has(id.slice(2))) ? -p.t : 0);
  const mats = foldMatrices(part, ang, { place, lift });
  return sceneOf(part, mats, {
    thick: p.t,
    tone: (id) => (id === "glue" || id.includes("-") ? "flap" : "body"),
    explode: explode ? (id) => {
      const base = EXPLODE[id] ?? (id.startsWith("t-") ? [0, 1, 0] as Vec3 : id.startsWith("b-") ? [0, -1, 0] as Vec3 : null);
      return base ? [base[0] * explode, base[1] * explode, base[2] * explode] : null;
    } : undefined,
  });
}

function dims(doc: BoxDoc, g: Generated, top: boolean): FlatDim[] {
  const { p, fh, yT, yB, xs } = layout(doc, top);
  const b = g.body;
  return [
    { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
    { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
    { a: [xs[0], yT], b: [xs[1], yT], off: 14, label: "W", value: p.W },
    { a: [xs[1], yT], b: [xs[2], yT], off: 14, label: "D", value: p.D },
    { a: [xs[0], yT], b: [xs[0], yB], off: 12, label: "H", value: p.H, vertical: true },
    { a: [xs[1] + 4, yB], b: [xs[1] + 4, yB + fh], off: -10, value: fh, vertical: true },
    { a: [0, (yT + yB) / 2], b: [xs[0], (yT + yB) / 2], off: 0, label: "G", value: p.G },
  ];
}
function handles(doc: BoxDoc, top: boolean): FlatHandle[] {
  const { yT, yB, xs } = layout(doc, top);
  return [
    { at: [xs[1], (yT + yB) / 2], key: "W", axis: "x", dir: 1 },
    { at: [xs[2], (yT + yB) / 2], key: "D", axis: "x", dir: 1 },
    { at: [(xs[0] + xs[1]) / 2, yB], key: "H", axis: "y", dir: 1 },
  ];
}

/** สร้างแบบตระกูลกล่องฝาพับ (0201 มีฝาบน · 0200 ไม่มี) */
export function makeRsc(o: { id: string; top: boolean; th: string; en: string; hintTh: string; hintEn: string; code: string; popular?: number; icon: string }): BoxTemplate {
  const top = o.top;
  const panelField: Record<string, string> = { front: "W", back: "W", right: "D", left: "D", glue: "G" };
  for (const w of ["front", "back", "right", "left"]) { panelField[`b-${w}`] = "D"; panelField[`t-${w}`] = "D"; }
  return {
    id: o.id, th: o.th, en: o.en, hintTh: o.hintTh, hintEn: o.hintEn, code: o.code, category: "flap", popular: o.popular, icon: o.icon,
    fields: { size: ["W", "D", "H"], material: ["t", "G"], flaps: ["slot"] },
    extraFields: [{ key: "slot", th: "ร่องระหว่างปีก", en: "Flap slot", group: "flaps", hint: "อย่างน้อยเท่าความหนากระดาษ" }],
    groups: { flaps: { th: "ปีก", en: "Flaps", icon: "i:stack" } },
    sizeAllow: { W: 1, D: 1, H: top ? 2 : 1 },
    defaults: () => {
      const d = baseKitDoc(o.id, { slot: 5 });
      Object.assign(d.parameters, { W: 300, D: 200, H: 200, t: 3, G: 35 });
      d.parameters.F = d.parameters.H;   // ใส่ลาย/จัดวางใช้ F เป็นความสูงกล่อง
      d.material = "ลูกฟูก 3 ชั้น ลอน C";
      return d;
    },
    validate: (doc) => validate(doc, top),
    generate: (doc) => generate(doc, top),
    phases: () => phases(top),
    scene: (doc, g, pct, explode = 0) => scene(doc, g, pct, explode, top),
    dims: (doc, g) => dims(doc, g, top),
    handles: (doc) => handles(doc, top),
    panelField,
    guideTh: (doc) => {
      const p = doc.parameters;
      return {
        summary: `${o.th} (${o.code}) · ${doc.material} หนา ${p.t} มม. · ยาว ${p.W} × กว้าง ${p.D} × สูง ${p.H} มม. (วัดแนวกึ่งกลางรอยพับ)`,
        steps: [
          "1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า (กดด้านใน)",
          "2. พับผนังทั้ง 4 ด้านเป็นปลอก ทากาวที่ปีกกาว ประกบด้านในผนังข้าง",
          "3. ด้านล่าง: พับปีกใน (ด้านข้าง) ก่อน แล้วพับปีกนอก (หน้า/หลัง) ทับ ปิดเทปตามแนวกลาง",
          ...(top ? ["4. ใส่ของแล้วปิดด้านบนแบบเดียวกัน"] : ["4. ด้านบนเปิดโล่ง (ไม่มีฝา)"]),
        ].join("\n"),
      };
    },
  };
}

export const rsc0201 = makeRsc({
  id: "fefco-0201", top: true, th: "กล่องฝาพับมาตรฐาน", en: "Regular slotted carton",
  hintTh: "กล่องลูกฟูกทั่วไป ปีกบน-ล่างชนกันกลางกล่อง", hintEn: "The everyday shipping box, flaps meet in the middle",
  code: "FEFCO 0201", popular: 1, icon: "i:package",
});
