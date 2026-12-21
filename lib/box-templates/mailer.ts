/**
 * 📦 "fefco-0427" กล่องไปรษณีย์ฝาเสียบหน้า (mailer / pizza-style) — แผ่นเดียว ไม่ต้องใช้กาว
 *   แผงบนกระดาษ (บน→ล่าง): ลิ้นเสียบ | ฝา | ผนังหลัง (+ หูพับเข้าข้าง 2 ข้าง) | ก้น | ผนังหน้า | ผนังหน้าด้านใน (ม้วนเข้า)
 *   ซ้าย/ขวาของก้น: ผนังข้าง + ผนังข้างด้านใน (ม้วนข้ามขอบบนลงมาทับหู) · ฝามีปีกกันฝุ่น 2 ข้าง
 *   ⚠️ รุ่นนี้ยังไม่มีลิ้นล็อกเสียบก้น (ผนังด้านในวางทับเฉย ๆ) — ระบุในหมายเหตุชิ้น
 *   3D: ก้นเป็นแม่ วางกลับด้าน (ด้านที่เห็นใน 2D = ด้านนอก) · ก้นที่ Y = 0 · ผนังหน้าไปทาง +Z
 */
import { baseKitDoc, round, type BoxDoc, type Generated, type Issue, type Mat4, type Pt } from "@/lib/box-studio";
import { buildPart, foldMatrices, makePhases, phaseAt, Q, rect, sceneOf, type PanelSpec, type Vec3 } from "./fold-kit";
import type { BoxTemplate, FlatDim, FlatHandle } from "./types";

/** ตำแหน่งบนกระดาษ (ก่อนเลื่อนให้มุมซ้ายบน = 0,0) */
function layout(doc: BoxDoc) {
  const p = doc.parameters, t = p.t;
  const g = Math.max(t, 2);                         // ร่องเว้นระหว่างหู/ปีกกันฝุ่น กับแผงข้างเคียง
  const a = p.H - t;                                 // ผนังด้านในเตี้ยกว่าด้านนอก 1 ความหนา
  const Dl = p.D + t;                                // ฝาลึกกว่าก้นเล็กน้อย (ครอบผนังหน้า)
  const ht = Math.min(p.H - 2 * t, Math.max(15, p.H * 0.6));   // ลิ้นเสียบ
  const e = p.D - 2 * t;                             // หูพับเข้าข้าง (ยาวเกือบเท่าความลึก)
  const hd = p.H * 0.6;                              // ปีกกันฝุ่นของฝา
  const side = a + p.H;                              // ผนังข้าง + ด้านใน
  const x0 = Math.max(side, e, hd);                  // ขอบซ้ายของก้น
  const yLid = ht, yBack = ht + Dl, yBase = yBack + p.H, yFront = yBase + p.D, yFi = yFront + p.H;
  return { p, t, g, a, Dl, ht, e, hd, side, x0, x1: x0 + p.W, yLid, yBack, yBase, yFront, yFi, yEnd: yFi + a };
}

function part(doc: BoxDoc) {
  const L = layout(doc), { p, t, g, a, ht, e, hd, x0, x1, yLid, yBack, yBase, yFront, yFi } = L;
  const ce = Math.min(p.H / 3, e / 3), cd = Math.min(hd / 2, (yBack - yLid) / 4), ct = Math.min(ht / 2, 10);
  // กระดาษซ้าย = ขวาของกล่องเมื่อพลิกตั้ง (มองจากด้านหน้า)
  const panels: PanelSpec[] = [
    { id: "base", th: "ก้น", en: "Base", poly: rect(x0, yBase, x1, yFront) },
    { id: "front", th: "ผนังหน้า", en: "Front wall", poly: rect(x0, yFront, x1, yFi) },
    { id: "frontIn", th: "ผนังหน้าด้านใน", en: "Front wall (inner)", poly: rect(x0, yFi, x1, yFi + a) },
    { id: "right", th: "ผนังข้างขวา", en: "Right wall", poly: rect(x0 - p.H, yBase, x0, yFront) },
    { id: "rightIn", th: "ผนังข้างขวาด้านใน", en: "Right wall (inner)", poly: rect(x0 - p.H - a, yBase, x0 - p.H, yFront) },
    { id: "left", th: "ผนังข้างซ้าย", en: "Left wall", poly: rect(x1, yBase, x1 + p.H, yFront) },
    { id: "leftIn", th: "ผนังข้างซ้ายด้านใน", en: "Left wall (inner)", poly: rect(x1 + p.H, yBase, x1 + p.H + a, yFront) },
    { id: "back", th: "ผนังหลัง", en: "Back wall", poly: rect(x0, yBack, x1, yBase) },
    { id: "earR", th: "หูพับเข้าข้างขวา", en: "Right ear", poly: [[x0, yBack + g], [x0 - e, yBack + g + ce], [x0 - e, yBase - g], [x0, yBase - g]] },
    { id: "earL", th: "หูพับเข้าข้างซ้าย", en: "Left ear", poly: [[x1, yBack + g], [x1, yBase - g], [x1 + e, yBase - g], [x1 + e, yBack + g + ce]] },
    { id: "lid", th: "ฝา", en: "Lid", poly: rect(x0, yLid, x1, yBack) },
    { id: "dustR", th: "ปีกกันฝุ่นขวา", en: "Right dust flap", poly: [[x0, yLid + g], [x0 - hd, yLid + g + cd], [x0 - hd, yBack - g - cd], [x0, yBack - g]] },
    { id: "dustL", th: "ปีกกันฝุ่นซ้าย", en: "Left dust flap", poly: [[x1, yLid + g], [x1, yBack - g], [x1 + hd, yBack - g - cd], [x1 + hd, yLid + g + cd]] },
    { id: "tuck", th: "ลิ้นเสียบ", en: "Tuck flap", poly: [[x0 + t, yLid], [x0 + t, ct], [x0 + t + ct, 0], [x1 - t - ct, 0], [x1 - t, ct], [x1 - t, yLid]] },
  ];
  // เลื่อนให้กรอบเริ่มที่ 0 (ความกว้างรวมขึ้นกับว่าหู/ผนังข้างอันไหนยาวกว่า)
  const minX = Math.min(...panels.flatMap((pn) => pn.poly.map((q) => q[0])));
  const shift = (q: Pt): Pt => [q[0] - minX, q[1]];
  for (const pn of panels) pn.poly = pn.poly.map(shift);
  return {
    part: buildPart({ code: "body", th: "ตัวกล่อง", en: "Box body", root: "base", panels, note: "รุ่นนี้ยังไม่มีลิ้นล็อกเสียบก้น", flute: { th: "ลอนขนานความกว้าง (W)", en: "Along the width (W)" } }),
    L, dx: -minX,
  };
}

const phasesOf = () => makePhases([
  ["back", 2, "ตั้งผนังหลัง พับหูเข้าด้านใน", "Raise the back wall, fold the ears in"],
  ["sides", 2.5, "ตั้งผนังข้าง ม้วนด้านในข้ามขอบลงมาทับหู", "Raise the side walls, roll the inner panels over the ears"],
  ["front", 2, "ตั้งผนังหน้า ม้วนด้านในลงมา", "Raise the front wall, roll the inner panel down"],
  ["close", 2.5, "ปิดฝา พับปีกกันฝุ่นลง เสียบลิ้นหลังผนังหน้า", "Close the lid, tuck the dust flaps and the front tuck"],
]);

function scene(doc: BoxDoc, g: Generated, pct: number, explode: number) {
  const ph = phasesOf(), p = doc.parameters, t = p.t;
  const { L, dx } = part(doc);
  const k = (key: string) => phaseAt(ph, key, pct);
  const ang = (id: string) => {
    switch (id) {
      case "back": return -Q * k("back");
      case "earR": case "earL": return -Q * k("back");
      case "right": case "left": return -Q * Math.min(1, k("sides") * 2);
      case "rightIn": case "leftIn": return -2 * Q * Math.max(0, k("sides") * 2 - 1);
      case "front": return -Q * Math.min(1, k("front") * 2);
      case "frontIn": return -2 * Q * Math.max(0, k("front") * 2 - 1);
      case "lid": return -Q * Math.min(1, k("close") * 1.5);
      case "dustR": case "dustL": return -Q * Math.min(1, k("close") * 3);
      case "tuck": return -Q * Math.max(0, k("close") * 3 - 2);
      default: return 0;
    }
  };
  const lift = (id: string) => (id === "earR" || id === "earL" || id === "tuck" ? -t : id === "rightIn" || id === "leftIn" ? t : id === "dustR" || id === "dustL" ? -2 * t : 0);
  // พลิกก้น 180° รอบแกน Z ให้ผนังชี้ขึ้น · ก้นที่ Y = 0 · กึ่งกลางก้นที่ X = Z = 0
  const cx = L.x0 + dx + p.W / 2, cz = L.yBase + p.D / 2;
  const place: Mat4 = [-1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0, cx, t, -cz, 1];
  const mats = foldMatrices(g.body, ang, { place, lift });
  const EX: Record<string, Vec3> = { front: [0, 0, 1], frontIn: [0, 0, 1], back: [0, 0, -1], earR: [1, 0, -0.5], earL: [-1, 0, -0.5], right: [1, 0, 0], rightIn: [1, 0, 0], left: [-1, 0, 0], leftIn: [-1, 0, 0], lid: [0, 1, 0], dustR: [0.5, 1, 0], dustL: [-0.5, 1, 0], tuck: [0, 1, 1] };
  return sceneOf(g.body, mats, {
    thick: t,
    tone: (id) => (id.startsWith("ear") || id.startsWith("dust") || id === "tuck" ? "flap" : id === "lid" ? "lid" : "body"),
    explode: explode ? (id) => { const b = EX[id]; return b ? [b[0] * explode, b[1] * explode, b[2] * explode] : null; } : undefined,
  });
}

export const mailer0427: BoxTemplate = {
  id: "fefco-0427",
  th: "กล่องไปรษณีย์ฝาเสียบหน้า", en: "Roll end tuck front mailer",
  hintTh: "แผ่นเดียว ไม่ใช้กาว ผนังข้างม้วน 2 ชั้น ฝาเสียบหน้า — กล่องส่งของ/กล่องของขวัญ", hintEn: "One piece, no glue, double rolled walls, front tuck lid — e-commerce mailer",
  code: "FEFCO 0427", category: "folder", popular: 2, icon: "i:package",
  fields: { size: ["W", "D", "H"], material: ["t"] },
  sizeAllow: { W: 2, D: 1, H: 1 },
  defaults: () => {
    const d = baseKitDoc("fefco-0427");
    Object.assign(d.parameters, { W: 250, D: 180, H: 60, t: 1.5 });
    d.parameters.F = d.parameters.H;
    d.material = "ลูกฟูก ลอน E";
    return d;
  },
  validate: (doc) => {
    const p = doc.parameters, out: Issue[] = [];
    const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
    if (p.H < 6 * p.t) err("H", `ความสูงต้องอย่างน้อย 6 เท่าความหนา (${round(6 * p.t, 2)} มม.) เพื่อม้วนผนังได้`, `Height must be at least 6× the board (${round(6 * p.t, 2)} mm) to roll the walls`);
    if (p.D - 2 * p.t < 15) err("D", "ลึกน้อยเกินไปสำหรับหูพับเข้าข้าง", "Too shallow for the side ears");
    if (p.t * 6 >= p.W) err("W", "กว้างน้อยเกินไปเมื่อเทียบกับความหนา", "Too narrow for this board");
    if (!out.length) {
      const { part: pt } = part(doc);
      if (Math.max(pt.w, pt.h) > 2400) out.push({ level: "warning", field: "W", th: `แผ่นคลี่ใหญ่ ${round(pt.w)} × ${round(pt.h)} มม. — เช็กขนาดแผ่นที่ร้านมี`, en: `Blank is ${round(pt.w)} × ${round(pt.h)} mm — check your supplier's sheet sizes` });
    }
    return out;
  },
  generate: (doc): Generated => {
    const p = doc.parameters, { part: body, L, dx } = part(doc);
    return {
      parts: [body], body,
      geo: { x0: L.x0 + dx, x1: L.x1 + dx, y0: L.yBase, y1: L.yFront, cx: L.x0 + dx + p.W / 2, cy: L.yBase + p.D / 2 },
      slots: null, divider: null,
      envelope: [round(p.W + 2 * p.t, 2), round(p.D + 2 * p.t, 2), round(p.H + 2 * p.t, 2)],
      inner: [round(p.W - 3 * p.t, 2), round(p.D - 2 * p.t, 2)],
      piecesPerSet: 1,
    };
  },
  phases: () => phasesOf(),
  scene: (doc, g, pct, explode = 0) => scene(doc, g, pct, explode),
  dims: (doc, g): FlatDim[] => {
    const p = doc.parameters, { L, dx } = part(doc), b = g.body;
    const x0 = L.x0 + dx, x1 = L.x1 + dx;
    return [
      { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
      { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
      { a: [x0, L.yBase], b: [x1, L.yBase], off: 14, label: "W", value: p.W },
      { a: [x1, L.yBase], b: [x1, L.yFront], off: -14, label: "D", value: p.D, vertical: true },
      { a: [x0, L.yFront], b: [x0, L.yFi], off: 12, label: "H", value: p.H, vertical: true },
    ];
  },
  handles: (doc): FlatHandle[] => {
    const { L, dx } = part(doc);
    return [
      { at: [L.x1 + dx, (L.yBase + L.yFront) / 2], key: "W", axis: "x", dir: 1 },
      { at: [L.x0 + dx + doc.parameters.W / 2, L.yFront], key: "D", axis: "y", dir: 1 },
      { at: [L.x0 + dx + doc.parameters.W / 2, L.yFi], key: "H", axis: "y", dir: 1 },
    ];
  },
  panelField: { base: "W", front: "H", frontIn: "H", back: "H", right: "H", left: "H", rightIn: "H", leftIn: "H", lid: "D", earR: "D", earL: "D", dustR: "H", dustL: "H", tuck: "H" },
  coverNotes: () => ({
    "body:front": { th: "ผนังหน้าถูกฝาและลิ้นเสียบบังบางส่วน", en: "The lid and its tuck cover part of the front wall" },
    "body:rightIn": { th: "ด้านนี้อยู่ด้านในกล่อง", en: "This side faces inside the box" },
    "body:leftIn": { th: "ด้านนี้อยู่ด้านในกล่อง", en: "This side faces inside the box" },
  }),
  guideTh: (doc) => {
    const p = doc.parameters;
    return {
      summary: `กล่องไปรษณีย์ฝาเสียบหน้า (FEFCO 0427) · ${doc.material} หนา ${p.t} มม. · ${p.W} × ${p.D} × ${p.H} มม. · ไม่ใช้กาว`,
      steps: [
        "1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า",
        "2. ตั้งผนังหลัง พับหูทั้งสองข้างเข้าด้านใน",
        "3. ตั้งผนังข้าง ม้วนแผ่นด้านในข้ามขอบบนลงมาทับหู",
        "4. ตั้งผนังหน้า ม้วนแผ่นด้านในลงมา",
        "5. ใส่ของ ปิดฝา พับปีกกันฝุ่นลง แล้วเสียบลิ้นหลังผนังหน้า",
      ].join("\n"),
    };
  },
};
