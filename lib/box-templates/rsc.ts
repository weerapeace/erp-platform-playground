/**
 * 📦 ตระกูลกล่องฝาพับ (RSC) — ตัวอย่างแบบที่เขียนด้วย fold-kit ทั้งหมด (ใช้เป็นแม่แบบเวลาเพิ่มแบบใหม่)
 *   "fefco-0201" กล่องฝาพับมาตรฐาน: ปีกกาว | หน้า W | ข้าง D | หลัง W | ข้าง D · ปีกบน/ล่างสูง D/2 ชนกันกลางกล่อง · เว้นร่องระหว่างปีก (slot)
 *   "fefco-0200" เหมือน 0201 แต่ไม่มีปีกบน (เปิดบน)
 *   slottedTube / tubeAngles / standPlace = ชิ้นส่วนที่แบบอื่นยืมใช้ได้ (เช่น ฝาครอบ 0320 = ท่อไม่มีปีกบน 2 ชิ้น)
 *   พิกัด 3D: ผนังหน้าตั้งที่ Z = +D/2 · ก้นที่ Y = 0 · กระดาษพับ "ลง" (มุมลบ) → ด้านที่เห็นในแบบคลี่ 2D = ด้านนอกกล่อง
 */
import { baseKitDoc, mul4, paramOf, round, type BoxDoc, type Generated, type Issue, type Mat4, type Part, type PartCode } from "@/lib/box-studio";
import { buildPart, foldMatrices, makePhases, phaseAt, Q, rect, sceneOf, type PanelSpec, type Vec3 } from "./fold-kit";
import type { BoxTemplate, FlatDim, FlatHandle, Phase } from "./types";

export type TubeDims = { W: number; D: number; H: number; G: number; slot: number; top: boolean; bottom: boolean };

/** ตำแหน่งแผงบนกระดาษของท่อ 4 ผนัง + ปีก (ใช้ร่วมกันระหว่าง สร้างชิ้น · เส้นขนาด · จุดลาก) */
export function tubeLayout(d: TubeDims) {
  const fh = d.D / 2;                       // ความสูงปีก (ปีกนอกชนกันกลางกล่อง)
  const yT = d.top ? fh : 0;                // ขอบบนของผนัง
  const xs = [d.G, d.G + d.W, d.G + d.W + d.D, d.G + 2 * d.W + d.D, d.G + 2 * d.W + 2 * d.D];
  return { fh, yT, yB: yT + d.H, xs };
}

const WALLS = [["front", "หน้า", "Front"], ["right", "ข้างขวา", "Right side"], ["back", "หลัง", "Back"], ["left", "ข้างซ้าย", "Left side"]] as const;
export const MAJOR = new Set(["front", "back"]);

/** ชิ้นท่อ 4 ผนัง + ปีกกาว + ปีกบน/ล่าง (ตามที่เปิด) — root = ผนังหน้า */
export function slottedTube(d: TubeDims, o: { code: PartCode; th: string; en: string; note?: string }): Part {
  const { fh, yT, yB, xs } = tubeLayout(d), s = d.slot;
  const c = Math.min(d.G * 0.6, d.H / 4);   // มุมเฉียงปีกกาว
  const panels: PanelSpec[] = [
    { id: "glue", th: "ปีกกาว", en: "Glue flap", poly: [[0, yT + c], [d.G, yT], [d.G, yB], [0, yB - c]], glue: true },
  ];
  WALLS.forEach(([id, th, en], i) => {
    const a = xs[i], b = xs[i + 1], last = i === 3;
    panels.push({ id, th, en, poly: rect(a, yT, b, yB) });
    const fa = a + s / 2, fb = last ? b : b - s / 2;
    const kind = MAJOR.has(id) ? ["ปีกนอก", "major flap"] : ["ปีกใน", "minor flap"];
    if (d.top) panels.push({ id: `t-${id}`, th: `${kind[0]}บน (${th})`, en: `Top ${kind[1]} (${en})`, poly: rect(fa, 0, fb, fh) });
    if (d.bottom) panels.push({ id: `b-${id}`, th: `${kind[0]}ล่าง (${th})`, en: `Bottom ${kind[1]} (${en})`, poly: rect(fa, yB, fb, yB + fh) });
  });
  return buildPart({ code: o.code, th: o.th, en: o.en, root: "front", panels, note: o.note, flute: { th: "ลอนตั้ง (ขนานความสูง)", en: "Vertical (along height)" } });
}

/** มุมพับของท่อ: ผนัง (walls) · ปีกล่างใน/นอก (bminor/bmajor) · ปีกบนใน/นอก (tminor/tmajor) · key ขั้นเปลี่ยนชื่อได้ด้วย prefix */
export function tubeAngles(ph: Phase[], pct: number, prefix = "") {
  const w = phaseAt(ph, `${prefix}walls`, pct);
  return (id: string) => {
    if (id === "front") return 0;
    if (id === "right" || id === "back" || id === "left" || id === "glue") return -Q * w;
    const major = MAJOR.has(id.slice(2));
    const key = id.startsWith("b-") ? (major ? "bmajor" : "bminor") : (major ? "tmajor" : "tminor");
    return -Q * phaseAt(ph, `${prefix}${key}`, pct);
  };
}
/** ปีกนอกทับปีกใน (ปีกในขยับเข้าด้านใน 1 ความหนา) · ปีกกาวอยู่ด้านในผนังข้าง */
export const tubeLift = (t: number) => (id: string) => (id === "glue" || (id.length > 2 && id[1] === "-" && !MAJOR.has(id.slice(2))) ? -t : 0);

/** วางผนังหน้าให้ตั้ง: กระดาษ (x, หนา, y) → (x, −y, หนา) · กึ่งกลางกล่อง X = 0 · ขอบล่างผนัง (yB) ที่ Y = baseY · หน้าอยู่ที่ Z = D/2 */
export function standPlace(d: TubeDims, t: number, baseY = 0): Mat4 {
  const { yB, xs } = tubeLayout(d);
  return standMatrix((xs[0] + xs[1]) / 2, yB, d.D / 2 - t, baseY);
}
/** ผนังหน้าที่กึ่งกลาง x = cx ขอบล่าง y = yB บนกระดาษ → ตั้งขึ้น · ขอบล่างที่ Y = baseY · ผิวหน้าที่ Z = zFront */
export function standMatrix(cx: number, yB: number, zFront: number, baseY = 0): Mat4 {
  const stand: Mat4 = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
  return mul4([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -cx, yB + baseY, zFront, 1], stand);
}
/** หมุนกลับหัว 180° รอบแกน X ที่ความสูง y (ฝาที่สวมจากบน) */
export const flipAt = (y: number): Mat4 => [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, -1, 0, 0, y, 0, 1];

const EXPLODE: Record<string, Vec3> = { front: [0, 0, 1], back: [0, 0, -1], left: [-1, 0, 0], right: [1, 0, 0], glue: [-1, 0, 0.3] };
export const tubeExplode = (e: number) => (id: string): Vec3 | null => {
  const b = EXPLODE[id] ?? (id.startsWith("t-") ? [0, 1, 0] as Vec3 : id.startsWith("b-") ? [0, -1, 0] as Vec3 : null);
  return b ? [b[0] * e, b[1] * e, b[2] * e] : null;
};
export const tubeTone = (id: string) => (id === "glue" || id.includes("-") ? "flap" as const : "body" as const);

/** เส้นขนาด/จุดลากบน 2D ของท่อ */
export function tubeDims(d: TubeDims, part: Part): FlatDim[] {
  const { fh, yT, yB, xs } = tubeLayout(d);
  const out: FlatDim[] = [
    { a: [0, part.h], b: [part.w, part.h], off: 0, value: part.w, outer: true },
    { a: [part.w, 0], b: [part.w, part.h], off: 0, value: part.h, vertical: true, outer: true },
    { a: [xs[0], yT], b: [xs[1], yT], off: 14, label: "W", value: d.W },
    { a: [xs[1], yT], b: [xs[2], yT], off: 14, label: "D", value: d.D },
    { a: [xs[0], yT], b: [xs[0], yB], off: 12, label: "H", value: d.H, vertical: true },
    { a: [0, (yT + yB) / 2], b: [xs[0], (yT + yB) / 2], off: 0, label: "G", value: d.G },
  ];
  if (d.bottom) out.push({ a: [xs[1] + 4, yB], b: [xs[1] + 4, yB + fh], off: -10, value: fh, vertical: true });
  return out;
}
export function tubeHandles(d: TubeDims): FlatHandle[] {
  const { yT, yB, xs } = tubeLayout(d);
  return [
    { at: [xs[1], (yT + yB) / 2], key: "W", axis: "x", dir: 1 },
    { at: [xs[2], (yT + yB) / 2], key: "D", axis: "x", dir: 1 },
    { at: [(xs[0] + xs[1]) / 2, yB], key: "H", axis: "y", dir: 1 },
  ];
}
export const TUBE_PANEL_FIELD: Record<string, string> = (() => {
  const m: Record<string, string> = { front: "W", back: "W", right: "D", left: "D", glue: "G" };
  for (const w of ["front", "back", "right", "left"]) { m[`b-${w}`] = "D"; m[`t-${w}`] = "D"; }
  return m;
})();

/** ตรวจค่าที่ใช้ร่วมกันของท่อ */
export function validateTube(p: BoxDoc["parameters"], s: number, out: Issue[]) {
  const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
  const warn = (field: string, th: string, en: string) => out.push({ level: "warning", field, th, en });
  for (const k of ["W", "D", "H"] as const) if (p.t * 4 >= p[k]) err(k, `${k} เล็กเกินไปเมื่อเทียบกับความหนา (ต้องมากกว่า ${round(p.t * 4, 2)} มม.)`, `${k} is too small for this board (must be over ${round(p.t * 4, 2)} mm)`);
  if (s < p.t) err("slot", `ร่องระหว่างปีกต้องกว้างอย่างน้อยเท่าความหนา (${p.t} มม.) ไม่งั้นพับปีกไม่ลง`, `Flap slot must be at least the board thickness (${p.t} mm) or the flaps won't fold`);
  if (s * 2 >= p.D) err("slot", "ร่องกว้างเกินไปเมื่อเทียบกับความกว้างกล่อง", "Slot is too wide for this box width");
  if (p.G * 2 > p.H) err("G", `ปีกกาวกว้างเกินครึ่งความสูง (${round(p.H / 2, 2)} มม.)`, `Glue flap is wider than half the height (${round(p.H / 2, 2)} mm)`);
  if (p.G < 20) warn("G", "ปีกกาวแคบกว่า 20 มม. อาจติดกาวไม่แน่น", "Glue flaps under 20 mm may not hold");
}
/** เตือนแผ่นคลี่ใหญ่เกินแผ่นที่ร้านมีทั่วไป */
export function warnBlank(part: Part, out: Issue[]) {
  if (Math.max(part.w, part.h) > 2400) out.push({ level: "warning", field: "W", part: part.code, th: `แผ่นคลี่ ${part.th} ใหญ่ ${round(part.w)} × ${round(part.h)} มม. — เช็กขนาดแผ่นที่ร้านมี`, en: `${part.en} blank is ${round(part.w)} × ${round(part.h)} mm — check the sheet sizes your supplier has` });
}

const tubeOf = (doc: BoxDoc, top: boolean): TubeDims => {
  const p = doc.parameters;
  return { W: p.W, D: p.D, H: p.H, G: p.G, slot: paramOf(p, "slot"), top, bottom: true };
};
export const SLOT_FIELD = { key: "slot", th: "ร่องระหว่างปีก", en: "Flap slot", group: "flaps", hint: "อย่างน้อยเท่าความหนากระดาษ" };
export const FLAPS_GROUP = { flaps: { th: "ปีก", en: "Flaps", icon: "i:stack" } };

function rscPhases(top: boolean) {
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

/** สร้างแบบตระกูลกล่องฝาพับ (0201 มีฝาบน · 0200 ไม่มี) */
export function makeRsc(o: { id: string; top: boolean; th: string; en: string; hintTh: string; hintEn: string; code: string; popular?: number; icon: string }): BoxTemplate {
  const top = o.top;
  return {
    id: o.id, th: o.th, en: o.en, hintTh: o.hintTh, hintEn: o.hintEn, code: o.code, category: "flap", popular: o.popular, icon: o.icon,
    fields: { size: ["W", "D", "H"], material: ["t", "G"], flaps: ["slot"] },
    extraFields: [SLOT_FIELD],
    groups: FLAPS_GROUP,
    sizeAllow: { W: 1, D: 1, H: top ? 2 : 1 },
    defaults: () => {
      const d = baseKitDoc(o.id, { slot: 5 });
      Object.assign(d.parameters, { W: 300, D: 200, H: 200, t: 3, G: 35 });
      d.parameters.F = d.parameters.H;
      d.material = "ลูกฟูก 3 ชั้น ลอน C";
      return d;
    },
    validate: (doc) => {
      const out: Issue[] = [];
      validateTube(doc.parameters, paramOf(doc.parameters, "slot"), out);
      if (!out.some((i) => i.level === "error")) warnBlank(slottedTube(tubeOf(doc, top), { code: "body", th: "ตัวกล่อง", en: "Box body" }), out);
      return out;
    },
    generate: (doc) => {
      const p = doc.parameters, d = tubeOf(doc, top), { yT, yB, xs } = tubeLayout(d);
      const body = slottedTube(d, { code: "body", th: "ตัวกล่อง", en: "Box body" });
      return {
        parts: [body], body,
        geo: { x0: xs[0], x1: xs[1], y0: yT, y1: yB, cx: (xs[0] + xs[1]) / 2, cy: (yT + yB) / 2 },
        slots: null, divider: null,
        envelope: [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + (top ? 2 : 1) * p.t, 2)],
        inner: [round(p.W - p.t, 2), round(p.D - p.t, 2)],
        piecesPerSet: 1,
      };
    },
    phases: () => rscPhases(top),
    scene: (doc, g, pct, explode = 0) => {
      const p = doc.parameters, d = tubeOf(doc, top);
      const mats = foldMatrices(g.body, tubeAngles(rscPhases(top), pct), { place: standPlace(d, p.t), lift: tubeLift(p.t) });
      return sceneOf(g.body, mats, { thick: p.t, tone: tubeTone, explode: explode ? tubeExplode(explode) : undefined });
    },
    dims: (doc, g) => tubeDims(tubeOf(doc, top), g.body),
    handles: (doc) => tubeHandles(tubeOf(doc, top)),
    panelField: TUBE_PANEL_FIELD,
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
export const rsc0200 = makeRsc({
  id: "fefco-0200", top: false, th: "กล่องฝาพับ เปิดบน", en: "Half slotted container",
  hintTh: "เหมือนกล่องมาตรฐานแต่ไม่มีปีกบน — ใช้เป็นถาด/ลังเปิด หรือคู่กับฝาแยก", hintEn: "Like the standard box without top flaps — an open crate, or pair it with a lid",
  code: "FEFCO 0200", icon: "i:archive",
});
