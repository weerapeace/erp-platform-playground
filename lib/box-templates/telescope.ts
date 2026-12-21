/**
 * 📦 ตระกูลกล่องฝาครอบ (telescope) — ตัว + ฝา เป็นท่อฝาพับไม่มีปีกบน 2 ชิ้น (ยืมสูตรท่อจาก rsc.ts)
 *   "fefco-0320"      ฝาครอบเต็ม: ฝาสูงเท่ากล่อง ครอบลงมาถึงพื้น
 *   "fefco-0320-half" ฝาครอบครึ่ง: ฝาตื้น ตั้งความลึกเอง (lidH)
 *   ฝาใหญ่กว่าตัวกล่อง ด้านละ ความหนา + ระยะหลวม (lidClear) · 3D: ฝาพับเสร็จแล้วกลับหัวลงมาครอบ
 */
import { baseKitDoc, paramOf, round, type BoxDoc, type Generated, type Issue } from "@/lib/box-studio";
import { foldMatrices, makePhases, phaseAt, sceneOf } from "./fold-kit";
import { flipAt, FLAPS_GROUP, SLOT_FIELD, slottedTube, standPlace, TUBE_PANEL_FIELD, tubeAngles, tubeDims, tubeExplode, tubeHandles, tubeLayout, tubeLift, tubeTone, validateTube, warnBlank, type TubeDims } from "./rsc";
import type { BoxTemplate } from "./types";
import { mul4 } from "@/lib/box-studio";

function dimsOf(doc: BoxDoc, full: boolean) {
  const p = doc.parameters, slot = paramOf(p, "slot");
  const body: TubeDims = { W: p.W, D: p.D, H: p.H, G: p.G, slot, top: false, bottom: true };
  const grow = 2 * (p.t + p.lidClear);
  const lidH = full ? p.H : p.lidH;
  const lid: TubeDims = { W: p.W + grow, D: p.D + grow, H: lidH, G: p.G, slot, top: false, bottom: true };
  return { body, lid, lidH };
}

const phasesOf = () => makePhases([
  ["walls", 2.5, "พับตัวกล่องเป็นปลอก ทากาวปีกกาว", "Fold the body into a tube, glue the flap"],
  ["bminor", 1, "ตัวกล่อง: พับปีกในด้านล่าง", "Body: fold the bottom minor flaps"],
  ["bmajor", 1, "ตัวกล่อง: พับปีกนอกด้านล่าง ปิดเทป", "Body: fold the bottom major flaps, tape"],
  ["lwalls", 2.5, "พับฝาเป็นปลอก ทากาว", "Fold the lid into a tube, glue"],
  ["lbminor", 1, "ฝา: พับปีกใน", "Lid: fold the minor flaps"],
  ["lbmajor", 1, "ฝา: พับปีกนอก ปิดเทป", "Lid: fold the major flaps, tape"],
  ["assemble", 2, "กลับหัวฝา สวมลงบนกล่อง", "Turn the lid over and fit it on the box"],
]);

function makeTelescope(full: boolean): BoxTemplate {
  const id = full ? "fefco-0320" : "fefco-0320-half";
  return {
    id,
    th: full ? "กล่องฝาครอบเต็ม" : "กล่องฝาครอบครึ่ง", en: full ? "Full telescope box" : "Partial telescope box",
    hintTh: full ? "ตัว + ฝาครอบสูงเท่ากล่อง (2 ชิ้น) — แข็งแรง วางซ้อนได้" : "ตัว + ฝาตื้นครอบบน (2 ชิ้น) — ตั้งความลึกฝาเองได้",
    hintEn: full ? "Body + full-height lid (2 pieces) — strong and stackable" : "Body + shallow lid (2 pieces) — set the lid depth",
    code: full ? "FEFCO 0320" : "≈ FEFCO 0320 (ฝาครึ่ง)", category: "telescope", popular: full ? 3 : undefined, icon: "i:packages",
    fields: { size: ["W", "D", "H"], material: ["t", "G"], flaps: ["slot"], lid: full ? ["lidClear"] : ["lidH", "lidClear"] },
    extraFields: [SLOT_FIELD],
    groups: FLAPS_GROUP,
    sizeAllow: { W: 1, D: 1, H: 1 },
    defaults: () => {
      const d = baseKitDoc(id, { slot: 5 });
      Object.assign(d.parameters, { W: 300, D: 200, H: 150, t: 3, G: 35, lidH: 80, lidClear: 1.5 });
      d.parameters.F = d.parameters.H;
      d.options.lid = true;
      d.material = "ลูกฟูก 3 ชั้น ลอน C";
      return d;
    },
    validate: (doc) => {
      const p = doc.parameters, out: Issue[] = [];
      validateTube(p, paramOf(p, "slot"), out);
      if (!full) {
        if (p.lidH > p.H) out.push({ level: "error", field: "lidH", part: "lid", th: `ฝาลึก ${p.lidH} เกินความสูงกล่อง ${p.H}`, en: `Lid depth ${p.lidH} is more than the box height ${p.H}` });
        if (p.lidH < 20) out.push({ level: "warning", field: "lidH", part: "lid", th: "ฝาตื้นกว่า 20 มม. อาจหลุดง่าย", en: "Lids under 20 mm come off easily" });
        if (p.G * 2 > p.lidH) out.push({ level: "error", field: "G", part: "lid", th: `ปีกกาวของฝากว้างเกินครึ่งความลึกฝา (${round(p.lidH / 2, 2)} มม.)`, en: `The lid glue flap is wider than half the lid depth (${round(p.lidH / 2, 2)} mm)` });
      }
      if (p.lidClear < 0.5) out.push({ level: "warning", field: "lidClear", part: "lid", th: "ระยะหลวมน้อยกว่า 0.5 มม. ฝาอาจสวมไม่ลง", en: "Under 0.5 mm clearance the lid may not fit" });
      if (p.lidClear > 5) out.push({ level: "warning", field: "lidClear", part: "lid", th: "ระยะหลวมเกิน 5 มม. ฝาจะโยก", en: "Over 5 mm clearance the lid will wobble" });
      if (!out.some((i) => i.level === "error")) {
        const d = dimsOf(doc, full);
        warnBlank(slottedTube(d.body, { code: "body", th: "ตัวกล่อง", en: "Box body" }), out);
        warnBlank(slottedTube(d.lid, { code: "lid", th: "ฝาครอบ", en: "Lid" }), out);
      }
      return out;
    },
    generate: (doc): Generated => {
      const p = doc.parameters, d = dimsOf(doc, full), { yT, yB, xs } = tubeLayout(d.body);
      const body = slottedTube(d.body, { code: "body", th: "ตัวกล่อง", en: "Box body" });
      const lid = slottedTube(d.lid, { code: "lid", th: "ฝาครอบ", en: "Lid", note: `ใหญ่กว่าตัวกล่องด้านละ ${round(p.t + p.lidClear, 2)} มม. · ลึก ${round(d.lidH, 2)} มม.` });
      return {
        parts: [body, lid], body,
        geo: { x0: xs[0], x1: xs[1], y0: yT, y1: yB, cx: (xs[0] + xs[1]) / 2, cy: (yT + yB) / 2 },
        slots: null, divider: null,
        envelope: [round(d.lid.W + p.t, 2), round(d.lid.D + p.t, 2), round(p.H + 2 * p.t, 2)],
        inner: [round(p.W - p.t, 2), round(p.D - p.t, 2)],
        piecesPerSet: 2,
      };
    },
    phases: () => phasesOf(),
    scene: (doc, g, pct, explode = 0) => {
      const p = doc.parameters, d = dimsOf(doc, full), ph = phasesOf();
      const bm = foldMatrices(g.body, tubeAngles(ph, pct), { place: standPlace(d.body, p.t), lift: tubeLift(p.t) });
      const lidPart = g.parts.find((x) => x.code === "lid")!;
      const a = phaseAt(ph, "assemble", pct);
      // ฝา: พับเหมือนตัวกล่อง แล้วกลับหัว — ระหว่างพับลอยอยู่เหนือกล่อง · ขั้นสุดท้ายเลื่อนลงครอบ
      const topY = p.H + 2 * p.t + (1 - a) * (d.lidH + 60) + explode;
      const lm = foldMatrices(lidPart, tubeAngles(ph, pct, "l"), { place: mul4(flipAt(topY), standPlace(d.lid, p.t)), lift: tubeLift(p.t) });
      return [
        ...sceneOf(g.body, bm, { thick: p.t, tone: tubeTone, explode: explode ? tubeExplode(explode) : undefined }),
        ...sceneOf(lidPart, lm, { thick: p.t, tone: (pid) => (pid.includes("-") || pid === "glue" ? "flap" : "lid"), explode: explode ? tubeExplode(explode) : undefined }),
      ];
    },
    dims: (doc, g) => tubeDims(dimsOf(doc, full).body, g.body),
    handles: (doc) => tubeHandles(dimsOf(doc, full).body),
    panelField: { ...TUBE_PANEL_FIELD, lid: full ? "lidClear" : "lidH" },
    coverNotes: (doc) => {
      const h = full ? doc.parameters.H : doc.parameters.lidH;
      const n = { th: `ฝาครอบทับผนังตัวกล่องลงมา ${round(h, 1)} มม. — ใส่ลายบนฝาแทน`, en: `The lid covers ${round(h, 1)} mm of the body walls — put the artwork on the lid` };
      return Object.fromEntries(["front", "back", "left", "right"].map((w) => [`body:${w}`, n]));
    },
    guideTh: (doc) => {
      const p = doc.parameters, d = dimsOf(doc, full);
      return {
        summary: `กล่องฝาครอบ${full ? "เต็ม" : "ครึ่ง"} (FEFCO 0320) · ${doc.material} หนา ${p.t} มม. · ตัว ${p.W} × ${p.D} × ${p.H} · ฝา ${round(d.lid.W, 1)} × ${round(d.lid.D, 1)} × ${round(d.lidH, 1)} มม.`,
        steps: [
          "1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า — มี 2 ชิ้น: ตัวกล่อง และ ฝา",
          "2. พับแต่ละชิ้นเป็นปลอก ทากาวปีกกาวด้านใน",
          "3. พับปีกใน (ข้าง) ก่อน แล้วพับปีกนอก (หน้า/หลัง) ทับ ปิดเทป",
          "4. กลับหัวฝา สวมลงบนตัวกล่อง",
        ].join("\n"),
      };
    },
  };
}

export const telescopeFull = makeTelescope(true);
export const telescopeHalf = makeTelescope(false);
