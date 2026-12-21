/**
 * 📦 ตระกูลกล่อง "ทรงถาด" (รอบ 2 · เจ้าของเลือก 2026-12-20) — ฐานอยู่กลาง ผนังพับขึ้นรอบฐาน
 *   fefco-0422 ถาดพับไม่ใช้กาว (ผนังยาวพับ 2 ชั้น ลิ้นล็อกลงฐาน) · fefco-0426 กล่องพับฝาในตัว (ไม่ใช้กาว)
 *   tray-lid ถาด + ฝา (2 ชิ้น ปีกกาวมุม) · cake-tray ถาดอาหาร/เค้ก (มุมพับต่อเนื่อง + ฝาพับจากผนังหลัง)
 *   สูตรเขียนเองจากทรงมาตรฐาน FEFCO/ECMA · หน่วย มม. วัดแนวกึ่งกลางรอยพับ
 *   พิกัดกระดาษ: ฐาน (x0..x0+W, y0..y0+D) · หน้า = ใต้ฐาน (y มาก) · หลัง = เหนือฐาน
 *   3D: ฐานที่ Y = 0 กึ่งกลางที่จุดกำเนิด · ผนังพับขึ้น (มุมบวก) → ผิวบนของแบบคลี่ = ด้านในถาด (หน้าใส่ลายกลับด้านให้เอง)
 *   ⚠️ ห้ามเรียกค่าจาก @/lib/box-studio นอกฟังก์ชัน (ไฟล์อ้างถึงกันไปมา)
 */
import { baseKitDoc, mul4, paramOf, rotX4, round, tr4, type BoxDoc, type FieldDef, type Generated, type Issue, type Mat4, type Part, type Pt } from "@/lib/box-studio";
import { buildPart, foldMatrices, makePhases, phaseAt, Q, rect, sceneOf, type PanelSpec, type Vec3 } from "./fold-kit";
import type { BoxTemplate, FlatDim, FlatHandle, Phase } from "./types";

const pv = (d: BoxDoc, k: string) => paramOf(d.parameters, k);
const corrugated = (d: BoxDoc) => d.parameters.t >= 1;
type FoldSpec = { ph: string; a: number; lift?: number };
type Built = { part: Part; fold: Record<string, FoldSpec>; x0: number; y0: number; W: number; D: number };

/** ขอบตรวจทั่วไปของทรงถาด */
function baseChecks(d: BoxDoc, out: Issue[]) {
  const p = d.parameters;
  const err = (field: string, th: string, en: string) => out.push({ level: "error", field, th, en });
  for (const k of ["W", "D", "H"] as const) if (p.t * 4 >= p[k]) err(k, `${k} เล็กเกินไปเมื่อเทียบกับความหนา (ต้องมากกว่า ${round(p.t * 4, 2)} มม.)`, `${k} is too small for this board (must be over ${round(p.t * 4, 2)} mm)`);
  if (p.H * 2 >= Math.min(p.W, p.D) * 1.6) out.push({ level: "warning", field: "H", th: "ถาดสูงมากเมื่อเทียบกับฐาน — ผนังอาจล้ม พิจารณากล่องทรงปลอกแทน", en: "Tray is tall for its base — walls may lean; consider a tube style" });
}
function sheetCheck(d: BoxDoc, part: Part, out: Issue[]) {
  const limit = corrugated(d) ? 2400 : 1000;
  if (Math.max(part.w, part.h) > limit) out.push({ level: "warning", field: "W", th: `แผ่นคลี่ใหญ่ ${round(part.w)} × ${round(part.h)} มม. — เช็กขนาดแผ่นที่ร้านมี`, en: `Blank is ${round(part.w)} × ${round(part.h)} mm — check the sheet sizes your supplier has` });
}

// ─── 0422 ถาดพับไม่ใช้กาว ───
function build0422(d: BoxDoc): Built {
  const p = d.parameters, t = p.t, H = p.H, W = p.W, D = p.D;
  const cfw = round(Math.min(W * 0.3, 80), 2), g = Math.max(t, 1) + 0.5;
  const e = t + 0.5, hi = H - t, tw = round(Math.min(25, W * 0.15), 2), td = round(t * 2 + 2, 2);
  const x0 = H, y0 = 2 * H + td;
  const tabsX = [x0 + W * 0.25, x0 + W * 0.75];
  const fold: Record<string, FoldSpec> = {};
  const panels: PanelSpec[] = [];
  const add = (spec: PanelSpec, f?: FoldSpec) => { panels.push(spec); if (f) fold[spec.id] = f; };
  const slots: Pt[][] = [];
  add({ id: "base", th: "ฐาน", en: "Base", poly: rect(x0, y0, x0 + W, y0 + D) });
  for (const [id, th, en, sgn] of [["back", "หลัง", "Back", -1], ["front", "หน้า", "Front", 1]] as const) {
    const yE = sgn < 0 ? y0 : y0 + D;                // ขอบฐาน
    const yO = yE + sgn * H;                         // ขอบบนผนังนอก
    add({ id, th: `ผนัง${th} (นอก)`, en: `${en} wall (outer)`, poly: rect(x0, Math.min(yE, yO), x0 + W, Math.max(yE, yO)) }, { ph: "walls", a: Q });
    const yI = yO + sgn * hi;
    const inner: Pt[] = [[x0 + e, yO], [x0 + W - e, yO], [x0 + W - e, yI]];
    for (const tx of [...tabsX].reverse()) inner.push([tx + tw / 2, yI], [tx + tw / 2 - 1, yI + sgn * td], [tx - tw / 2 + 1, yI + sgn * td], [tx - tw / 2, yI]);
    inner.push([x0 + e, yI]);
    add({ id: `${id}In`, th: `ผนัง${th} (ใน · ลิ้นล็อก)`, en: `${en} wall (inner · lock tabs)`, poly: inner }, { ph: "lock", a: Math.PI, lift: t });
    for (const tx of tabsX) {
      const ya = yE - sgn * (t + 0.5), yb = yE - sgn * (t + 0.5 + td);
      slots.push(rect(tx - tw / 2 - 0.5, Math.min(ya, yb), tx + tw / 2 + 0.5, Math.max(ya, yb)));
    }
  }
  for (const [id, th, en, sgn] of [["left", "ซ้าย", "Left", -1], ["right", "ขวา", "Right", 1]] as const) {
    const xE = sgn < 0 ? x0 : x0 + W, xO = xE + sgn * H;
    add({ id, th: `ผนัง${th}`, en: `${en} wall`, poly: rect(Math.min(xE, xO), y0, Math.max(xE, xO), y0 + D) }, { ph: "ends", a: Q });
    const xa = Math.min(xE, xO) + (sgn < 0 ? 0 : g), xb = Math.max(xE, xO) - (sgn < 0 ? g : 0);
    for (const [cid, yE, s2] of [[`${id}B`, y0, -1], [`${id}F`, y0 + D, 1]] as const) {
      const yF = yE + s2 * cfw, ch = Math.min(cfw * 0.3, H * 0.2);
      const poly: Pt[] = sgn < 0
        ? [[xa + ch * 0, yE], [xb, yE], [xb, yF], [xa + ch, yF], [xa, yF - s2 * ch]]
        : [[xa, yE], [xb, yE], [xb, yF - s2 * ch], [xb - ch, yF], [xa, yF]];
      add({ id: cid, th: `หูมุม${th}`, en: `${en} corner flap`, poly }, { ph: "ends", a: Q, lift: -t });
    }
  }
  const part = buildPart({ code: "body", th: "ตัวถาด", en: "Tray", root: "base", panels, holes: slots, flute: corrugated(d) ? { th: "ลอนขวางผนังยาว", en: "Across the long walls" } : { th: "เกรนตามความยาว", en: "Grain along length" } });
  return { part, fold, x0, y0, W, D };
}

// ─── 0426 กล่องพับฝาในตัว ───
function build0426(d: BoxDoc): Built {
  const p = d.parameters, t = p.t, H = p.H, W = p.W, D = p.D;
  const g = Math.max(t, 1) + 0.5, e = t + 0.5, hi = H - t, eh = round(H * 0.8, 2);
  const tuck = round(Math.min(H - t * 2, pv(d, "tuckH")), 2), sf = round(H * 0.75, 2);
  const x0 = 2 * H, y0 = H + D + tuck + 1;
  const fold: Record<string, FoldSpec> = {};
  const panels: PanelSpec[] = [];
  const add = (spec: PanelSpec, f?: FoldSpec) => { panels.push(spec); if (f) fold[spec.id] = f; };
  add({ id: "base", th: "ฐาน", en: "Base", poly: rect(x0, y0, x0 + W, y0 + D) });
  // หลัง + ฝา + ลิ้นเสียบ + ลิ้นข้างฝา
  add({ id: "back", th: "ผนังหลัง", en: "Back wall", poly: rect(x0, y0 - H, x0 + W, y0) }, { ph: "back", a: Q });
  add({ id: "lid", th: "ฝา", en: "Lid", poly: rect(x0, y0 - H - D, x0 + W, y0 - H) }, { ph: "lid", a: Q });
  const sh = Math.min(t * 2 + 1, W * 0.05), c = Math.min(tuck * 0.4, W * 0.15);
  add({ id: "lidTuck", th: "ลิ้นเสียบฝา", en: "Lid tuck", poly: [[x0 + sh, y0 - H - D], [x0 + W - sh, y0 - H - D], [x0 + W - sh - c, y0 - H - D - tuck], [x0 + sh + c, y0 - H - D - tuck]] }, { ph: "lid", a: Q, lift: -t });
  for (const [id, sgn] of [["lidL", -1], ["lidR", 1]] as const) {
    const xE = sgn < 0 ? x0 : x0 + W, xO = xE + sgn * sf, ya = y0 - H - D + g, yb = y0 - H - g, k = Math.min(sf * 0.5, (yb - ya) * 0.3);
    add({ id, th: sgn < 0 ? "ลิ้นข้างฝาซ้าย" : "ลิ้นข้างฝาขวา", en: sgn < 0 ? "Lid side flap left" : "Lid side flap right", poly: [[xE, ya], [xE, yb], [xO, yb - k], [xO, ya + k]] }, { ph: "lid", a: Q, lift: -t });
  }
  // หน้า 2 ชั้น
  add({ id: "front", th: "ผนังหน้า (นอก)", en: "Front wall (outer)", poly: rect(x0, y0 + D, x0 + W, y0 + D + H) }, { ph: "front", a: Q });
  add({ id: "frontIn", th: "ผนังหน้า (ใน)", en: "Front wall (inner)", poly: rect(x0 + e, y0 + D + H, x0 + W - e, y0 + D + H + hi) }, { ph: "front", a: Math.PI, lift: t });
  // ข้าง 2 ชั้น + หูมุม
  for (const [id, th, en, sgn] of [["left", "ซ้าย", "Left", -1], ["right", "ขวา", "Right", 1]] as const) {
    const xE = sgn < 0 ? x0 : x0 + W, xO = xE + sgn * H, xI = xO + sgn * hi;
    add({ id, th: `ผนัง${th} (นอก)`, en: `${en} wall (outer)`, poly: rect(Math.min(xE, xO), y0, Math.max(xE, xO), y0 + D) }, { ph: "sides", a: Q });
    add({ id: `${id}In`, th: `ผนัง${th} (ใน)`, en: `${en} wall (inner)`, poly: rect(Math.min(xO, xI), y0 + e, Math.max(xO, xI), y0 + D - e) }, { ph: "sidesIn", a: Math.PI, lift: t });
    const xa = Math.min(xE, xO) + (sgn < 0 ? 0 : g), xb = Math.max(xE, xO) - (sgn < 0 ? g : 0);
    for (const [cid, yE, s2] of [[`${id}B`, y0, -1], [`${id}F`, y0 + D, 1]] as const) {
      const yF = yE + s2 * eh, ch = Math.min(eh * 0.35, H * 0.3);
      const poly: Pt[] = sgn < 0 ? [[xa, yE], [xb, yE], [xb, yF], [xa + ch, yF], [xa, yF - s2 * ch]] : [[xa, yE], [xb, yE], [xb, yF - s2 * ch], [xb - ch, yF], [xa, yF]];
      add({ id: cid, th: `หูมุม${th}`, en: `${en} ear`, poly }, { ph: "sides", a: Q, lift: -t });
    }
  }
  const part = buildPart({ code: "body", th: "ตัวกล่อง", en: "Box", root: "base", panels, flute: corrugated(d) ? { th: "ลอนขวางผนังหน้า-หลัง", en: "Across front/back" } : { th: "เกรนตามความยาว", en: "Grain along length" } });
  return { part, fold, x0, y0, W, D };
}

// ─── ถาดเปิดบน + ปีกกาวมุม (ใช้ทั้งตัวถาดและฝาของ tray-lid) ───
function buildGlueTray(code: string, th: string, en: string, W: number, D: number, H: number, t: number, G: number): Built {
  const g = Math.max(t, 1) + 0.5, gw = round(Math.min(G, D * 0.35, W * 0.35), 2);
  const x0 = Math.max(H, gw), y0 = H;
  const fold: Record<string, FoldSpec> = {};
  const panels: PanelSpec[] = [];
  const add = (spec: PanelSpec, f?: FoldSpec) => { panels.push(spec); if (f) fold[spec.id] = f; };
  add({ id: "base", th: code === "lid" ? "แผ่นบนฝา" : "ฐาน", en: code === "lid" ? "Lid top" : "Base", poly: rect(x0, y0, x0 + W, y0 + D) });
  for (const [id, th2, en2, sgn] of [["back", "หลัง", "Back", -1], ["front", "หน้า", "Front", 1]] as const) {
    const yE = sgn < 0 ? y0 : y0 + D, yO = yE + sgn * H;
    add({ id, th: `ผนัง${th2}`, en: `${en2} wall`, poly: rect(x0, Math.min(yE, yO), x0 + W, Math.max(yE, yO)) }, { ph: "walls", a: Q });
    const ya = Math.min(yE, yO) + (sgn < 0 ? 0 : g), yb = Math.max(yE, yO) - (sgn < 0 ? g : 0), ch = Math.min(gw * 0.4, H * 0.2);
    add({ id: `${id}GL`, th: `ปีกกาวมุม${th2}ซ้าย`, en: `${en2} left glue flap`, poly: sgn < 0 ? [[x0, ya], [x0, yb], [x0 - gw, yb], [x0 - gw, ya + ch]] : [[x0, ya], [x0, yb], [x0 - gw, yb - ch], [x0 - gw, ya]], glue: true }, { ph: "walls", a: Q, lift: -t });
    add({ id: `${id}GR`, th: `ปีกกาวมุม${th2}ขวา`, en: `${en2} right glue flap`, poly: sgn < 0 ? [[x0 + W, ya], [x0 + W, yb], [x0 + W + gw, yb], [x0 + W + gw, ya + ch]] : [[x0 + W, ya], [x0 + W, yb], [x0 + W + gw, yb - ch], [x0 + W + gw, ya]], glue: true }, { ph: "walls", a: Q, lift: -t });
  }
  for (const [id, th2, en2, sgn] of [["left", "ซ้าย", "Left", -1], ["right", "ขวา", "Right", 1]] as const) {
    const xE = sgn < 0 ? x0 : x0 + W, xO = xE + sgn * H;
    add({ id, th: `ผนัง${th2}`, en: `${en2} wall`, poly: rect(Math.min(xE, xO), y0, Math.max(xE, xO), y0 + D) }, { ph: "ends", a: Q });
  }
  const part = buildPart({ code, th, en, root: "base", panels, flute: { th: "ลอน/เกรนตามความยาว", en: "Along length" } });
  return { part, fold, x0, y0, W, D };
}

// ─── ถาดอาหาร/เค้ก: มุมพับต่อเนื่อง (ไม่รั่ว) + ฝาพับจากผนังหลัง ───
function buildCake(d: BoxDoc): Built {
  const p = d.parameters, t = p.t, H = p.H, W = p.W, D = p.D;
  const tuck = round(Math.min(H * 0.8, pv(d, "tuckH")), 2), sf = round(Math.min(H * 0.8, pv(d, "tuckH")), 2), g = Math.max(t, 1) + 0.5;
  const x0 = Math.max(H, sf), y0 = H + D + tuck + 1;
  const fold: Record<string, FoldSpec> = {};
  const panels: PanelSpec[] = [];
  const add = (spec: PanelSpec, f?: FoldSpec) => { panels.push(spec); if (f) fold[spec.id] = f; };
  add({ id: "base", th: "ฐาน", en: "Base", poly: rect(x0, y0, x0 + W, y0 + D) });
  add({ id: "back", th: "ผนังหลัง", en: "Back wall", poly: rect(x0, y0 - H, x0 + W, y0) }, { ph: "walls", a: Q });
  add({ id: "front", th: "ผนังหน้า", en: "Front wall", poly: rect(x0, y0 + D, x0 + W, y0 + D + H) }, { ph: "walls", a: Q });
  add({ id: "left", th: "ผนังซ้าย", en: "Left wall", poly: rect(x0 - H, y0, x0, y0 + D) }, { ph: "walls", a: Q });
  add({ id: "right", th: "ผนังขวา", en: "Right wall", poly: rect(x0 + W, y0, x0 + W + H, y0 + D) }, { ph: "walls", a: Q });
  // มุมพับต่อเนื่อง: สี่เหลี่ยม H×H แบ่งทแยง → สามเหลี่ยมติดผนังหน้า/หลัง (T1) + ติดผนังข้าง (T2) · พับจีบแนบด้านในผนังข้าง
  const corners: [string, number, number, number, number][] = [["cBL", x0, y0, -1, -1], ["cBR", x0 + W, y0, 1, -1], ["cFL", x0, y0 + D, -1, 1], ["cFR", x0 + W, y0 + D, 1, 1]];
  for (const [id, cx, cy, sx, sy] of corners) {
    const far: Pt = [cx + sx * H, cy + sy * H];
    add({ id: `${id}1`, th: "มุมพับ (ติดผนังหน้า/หลัง)", en: "Corner web (front/back side)", poly: [[cx, cy], [cx, cy + sy * H], far] }, { ph: "walls", a: Q, lift: t });
    add({ id: `${id}2`, th: "มุมพับ (ติดผนังข้าง)", en: "Corner web (side)", poly: [[cx, cy], [cx + sx * H, cy], far] }, { ph: "walls", a: Math.PI, lift: t });
  }
  // ฝา + ลิ้นเสียบหน้า + ลิ้นข้าง
  add({ id: "lid", th: "ฝา", en: "Lid", poly: rect(x0, y0 - H - D, x0 + W, y0 - H) }, { ph: "lid", a: Q });
  const sh = Math.min(t * 2 + 1, W * 0.05), c = Math.min(tuck * 0.4, W * 0.15);
  add({ id: "lidTuck", th: "ลิ้นเสียบฝา", en: "Lid tuck", poly: [[x0 + sh, y0 - H - D], [x0 + W - sh, y0 - H - D], [x0 + W - sh - c, y0 - H - D - tuck], [x0 + sh + c, y0 - H - D - tuck]] }, { ph: "lid", a: Q, lift: -t });
  for (const [id, sgn] of [["lidL", -1], ["lidR", 1]] as const) {
    const xE = sgn < 0 ? x0 : x0 + W, xO = xE + sgn * sf, ya = y0 - H - D + g, yb = y0 - H - g, k = Math.min(sf * 0.5, (yb - ya) * 0.3);
    add({ id, th: sgn < 0 ? "ลิ้นข้างฝาซ้าย" : "ลิ้นข้างฝาขวา", en: sgn < 0 ? "Lid side flap left" : "Lid side flap right", poly: [[xE, ya], [xE, yb], [xO, yb - k], [xO, ya + k]] }, { ph: "lid", a: Q, lift: -t });
  }
  const part = buildPart({ code: "body", th: "ถาด + ฝา", en: "Tray + lid", root: "base", panels, flute: { th: "เกรนตามความยาว", en: "Grain along length" } });
  return { part, fold, x0, y0, W, D };
}

/** เมทริกซ์ชิ้นทรงถาด: ฐานกึ่งกลางที่จุดกำเนิด · มุมตามขั้นพับ */
function trayMats(b: Built, ph: Phase[], pct: number, place: Mat4 = I()): Record<string, Mat4> {
  const ang = (id: string) => { const f = b.fold[id]; return f ? f.a * phaseAt(ph, f.ph, pct) : 0; };
  const lift = (id: string) => b.fold[id]?.lift ?? 0;
  const centre = tr4(-(b.x0 + b.W / 2), 0, -(b.y0 + b.D / 2));
  return foldMatrices(b.part, ang, { place: mul4(place, centre), lift });
}
const I = (): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function trayDims(b: Built, d: BoxDoc): FlatDim[] {
  const p = d.parameters, { x0, y0, W, D } = b, pt = b.part;
  return [
    { a: [0, pt.h], b: [pt.w, pt.h], off: 0, value: pt.w, outer: true },
    { a: [pt.w, 0], b: [pt.w, pt.h], off: 0, value: pt.h, vertical: true, outer: true },
    { a: [x0, y0], b: [x0 + W, y0], off: 10, label: "W", value: p.W },
    { a: [x0 + W, y0], b: [x0 + W, y0 + D], off: -12, label: "D", value: p.D, vertical: true },
    { a: [x0, y0 + D], b: [x0, y0 + D + p.H], off: 12, label: "H", value: p.H, vertical: true },
  ];
}
function trayHandles(b: Built): FlatHandle[] {
  const { x0, y0, W, D } = b;
  return [
    { at: [x0 + W, y0 + D / 2], key: "W", axis: "x", dir: 1 },
    { at: [x0 + W / 2, y0 + D], key: "D", axis: "y", dir: 1 },
  ];
}
const EXPLODE: Record<string, Vec3> = { back: [0, 0, -1], front: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], lid: [0, 1, 0] };
const explodeFn = (explode: number) => (explode ? (id: string) => { const b = EXPLODE[id]; return b ? [b[0] * explode, b[1] * explode, b[2] * explode] as Vec3 : null; } : undefined);
const generated = (parts: Part[], b: Built, env: [number, number, number], d: BoxDoc): Generated => ({
  parts, body: parts[0], geo: { x0: b.x0, x1: b.x0 + b.W, y0: b.y0, y1: b.y0 + b.D, cx: b.x0 + b.W / 2, cy: b.y0 + b.D / 2 },
  slots: null, divider: null, envelope: env, inner: [round(d.parameters.W - d.parameters.t, 2), round(d.parameters.D - d.parameters.t, 2)], piecesPerSet: parts.length,
});

const F = {
  tuckH: { key: "tuckH", th: "ลิ้นเสียบฝายาว", en: "Lid tuck length", group: "lid", hint: "ลิ้นหน้าฝาที่เสียบลงในกล่อง" },
} satisfies Record<string, FieldDef>;
const MAT_CORR = "ลูกฟูก 3 ชั้น ลอน C";

function common(id: string, size: Record<string, number>, material: string, extra: Record<string, number> = {}) {
  return () => {
    const d = baseKitDoc(id, extra);
    Object.assign(d.parameters, size);
    d.parameters.F = d.parameters.H;
    d.material = material;
    return d;
  };
}

export const fefco0422: BoxTemplate = {
  id: "fefco-0422", th: "ถาดพับไม่ใช้กาว", en: "Glueless folding tray",
  hintTh: "ผนังยาวพับ 2 ชั้นหุ้มหูมุม ล็อกลิ้นลงฐาน", hintEn: "Double long walls lock tabs into the base, no glue",
  code: "FEFCO 0422", category: "folder", icon: "i:basket",
  fields: { size: ["W", "D", "H"], material: ["t"] },
  sizeAllow: { W: 1, D: 3, H: 1 },
  defaults: common("fefco-0422", { W: 300, D: 200, H: 80, t: 3, G: 30 }, MAT_CORR),
  validate: (d) => {
    const out: Issue[] = []; baseChecks(d, out);
    const p = d.parameters;
    if (p.H < p.t * 6) out.push({ level: "error", field: "H", th: `ผนังเตี้ยเกินไปสำหรับลิ้นล็อก (ต้องมากกว่า ${round(p.t * 6, 2)} มม.)`, en: `Walls are too low for the lock tabs (> ${round(p.t * 6, 2)} mm)` });
    sheetCheck(d, build0422(d).part, out);
    return out;
  },
  generate: (d) => { const b = build0422(d), p = d.parameters; return generated([b.part], b, [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + p.t, 2)], d); },
  phases: () => makePhases([["ends", 2, "พับผนังหัวท้ายขึ้น พับหูมุมเข้า", "Raise the end walls, fold the corner flaps in"], ["walls", 2, "พับผนังยาวขึ้น", "Raise the long walls"], ["lock", 2, "พับผนังยาวชั้นในลงทับหูมุม เสียบลิ้นลงฐาน", "Fold the inner long walls over the flaps, lock the tabs into the base"]]),
  scene: (d, g, pct, explode = 0) => { const b = build0422(d); return sceneOf(b.part, trayMats(b, fefco0422.phases(d), pct), { thick: d.parameters.t, explode: explodeFn(explode) }); },
  dims: (d) => trayDims(build0422(d), d),
  handles: (d) => trayHandles(build0422(d)),
  panelField: { base: "W", front: "H", back: "H", left: "H", right: "H" },
  guideTh: (d) => ({
    summary: `ถาดพับไม่ใช้กาว (FEFCO 0422) · ${d.material} หนา ${d.parameters.t} มม. · ยาว ${d.parameters.W} × กว้าง ${d.parameters.D} × สูง ${d.parameters.H} มม.`,
    steps: ["1. ตัดตามเส้นแดง (รวมช่องล็อกบนฐาน) · กดรอยพับตามเส้นฟ้า", "2. พับผนังหัวท้ายขึ้น แล้วพับหูมุมเข้าหาผนังยาว", "3. พับผนังยาวขึ้น แล้วพับชั้นในลงทับหูมุม", "4. กดลิ้นล็อกลงช่องบนฐานให้แน่น"].join("\n"),
  }),
};

export const fefco0426: BoxTemplate = {
  id: "fefco-0426", th: "กล่องพับฝาในตัว", en: "Folding box with built-in lid",
  hintTh: "ชิ้นเดียว ฝาต่อจากผนังหลัง เสียบลิ้นหน้า ไม่ใช้กาว", hintEn: "One piece, lid hinged at the back with a front tuck, no glue",
  code: "FEFCO 0426", category: "folder", icon: "i:archive",
  fields: { size: ["W", "D", "H"], material: ["t"], lid: ["tuckH"] },
  extraFields: [F.tuckH],
  sizeAllow: { W: 3, D: 3, H: 1 },
  defaults: common("fefco-0426", { W: 250, D: 180, H: 80, t: 3, G: 30 }, MAT_CORR, { tuckH: 50 }),
  validate: (d) => {
    const out: Issue[] = []; baseChecks(d, out);
    const p = d.parameters, tk = pv(d, "tuckH");
    if (tk > p.H - p.t * 2) out.push({ level: "warning", field: "tuckH", th: `ลิ้นเสียบยาวกว่าความสูงกล่อง − 2 ความหนา → ใช้ ${round(p.H - p.t * 2, 2)} มม.`, en: `Tuck is longer than the height − 2 boards → ${round(p.H - p.t * 2, 2)} mm is used` });
    if (tk < 15) out.push({ level: "warning", field: "tuckH", th: "ลิ้นเสียบสั้นกว่า 15 มม. ฝาอาจเด้งเปิด", en: "Tuck under 15 mm may pop open" });
    sheetCheck(d, build0426(d).part, out);
    return out;
  },
  generate: (d) => { const b = build0426(d), p = d.parameters; return generated([b.part], b, [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + 2 * p.t, 2)], d); },
  phases: () => makePhases([
    ["sides", 2, "พับผนังข้างขึ้น พับหูมุมเข้า", "Raise the side walls, fold the ears in"], ["sidesIn", 1.5, "พับผนังข้างชั้นในลงทับหูมุม", "Fold the inner side walls over the ears"],
    ["front", 2, "พับผนังหน้า 2 ชั้น", "Fold the double front wall"], ["back", 1, "พับผนังหลังขึ้น", "Raise the back wall"], ["lid", 2, "ปิดฝา เสียบลิ้นหน้า", "Close the lid, tuck the front"],
  ]),
  scene: (d, g, pct, explode = 0) => { const b = build0426(d); return sceneOf(b.part, trayMats(b, fefco0426.phases(d), pct), { thick: d.parameters.t, explode: explodeFn(explode), tone: (id) => (id.startsWith("lid") ? "lid" : "body") }); },
  dims: (d) => trayDims(build0426(d), d),
  handles: (d) => trayHandles(build0426(d)),
  panelField: { base: "W", front: "H", back: "H", left: "H", right: "H", lid: "D", lidTuck: "tuckH" },
  coverNotes: () => ({ "body:frontIn": { th: "ชั้นในผนังหน้า ถูกลิ้นฝาบัง", en: "Inner front wall is covered by the lid tuck" } }),
  guideTh: (d) => ({
    summary: `กล่องพับฝาในตัว (FEFCO 0426) · ${d.material} หนา ${d.parameters.t} มม. · ยาว ${d.parameters.W} × กว้าง ${d.parameters.D} × สูง ${d.parameters.H} มม.`,
    steps: ["1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า", "2. พับผนังข้างขึ้น พับหูมุมเข้า แล้วพับชั้นในลงทับ", "3. พับผนังหน้า 2 ชั้น", "4. พับผนังหลังขึ้น ปิดฝา เสียบลิ้นหน้าลงในกล่อง"].join("\n"),
  }),
};

// ─── ถาด + ฝา (2 ชิ้น) ───
function trayLidParts(d: BoxDoc): { body: Built; lid: Built | null; lw: number; ld: number } {
  const p = d.parameters, c = p.lidClear;
  const body = buildGlueTray("body", "ตัวถาด", "Tray", p.W, p.D, p.H, p.t, p.G);
  if (!d.options.lid) return { body, lid: null, lw: 0, ld: 0 };
  const lw = round(p.W + 2 * p.t + 2 * c, 2), ld = round(p.D + 2 * p.t + 2 * c, 2);
  return { body, lid: buildGlueTray("lid", "ฝา", "Lid", lw, ld, p.lidH, p.t, p.G), lw, ld };
}
const trayLidPhases = (d: BoxDoc) => makePhases([
  ["ends", 1.5, "พับผนังข้างถาดขึ้น", "Raise the tray side walls"], ["walls", 2, "พับผนังหน้า-หลัง ทากาวปีกมุม", "Raise the front/back walls, glue the corner flaps"],
  ...(d.options.lid ? [["lidFold", 2, "พับฝาแบบเดียวกัน", "Fold the lid the same way"], ["lidOn", 1.5, "สวมฝาลงบนถาด", "Put the lid on"]] as [string, number, string, string][] : []),
]);
export const trayLid: BoxTemplate = {
  id: "tray-lid", th: "ถาด + ฝา", en: "Tray with lid",
  hintTh: "2 ชิ้น ฝาใหญ่กว่าถาดตามความหนา สวมลงพอดี", hintEn: "Two pieces, the lid is sized over the tray and slips on",
  code: "≈ FEFCO 0300", category: "telescope", icon: "i:gift",
  fields: { size: ["W", "D", "H"], material: ["t", "G"], lid: ["lidH", "lidClear"] },
  toggles: [{ key: "lid", group: "lid", th: "มีฝา", en: "With lid", hidesGroup: true }],
  sizeAllow: { W: 1, D: 1, H: 0.5 },
  defaults: () => {
    const d = common("tray-lid", { W: 200, D: 150, H: 60, t: 1.5, G: 20 }, "กระดาษแข็งจั่วปัง 1.5 มม.", { lidH: 25, lidClear: 1 })();
    d.options.lid = true;
    return d;
  },
  validate: (d) => {
    const out: Issue[] = []; baseChecks(d, out);
    const p = d.parameters;
    if (p.G * 1.6 > p.D || p.G * 1.6 > p.W) out.push({ level: "warning", field: "G", th: "ปีกกาวมุมกว้างเกิน ~1/3 ของถาด → ระบบลดให้เหลือ 35%", en: "Corner glue flaps over ~1/3 of the tray → trimmed to 35%" });
    if (d.options.lid) {
      if (p.lidH > p.H) out.push({ level: "error", field: "lidH", th: `ฝาลึก ${p.lidH} เกินความสูงถาด ${p.H}`, en: `Lid depth ${p.lidH} is more than the tray height ${p.H}` });
      if (p.lidH < p.t * 6) out.push({ level: "error", field: "lidH", th: `ฝาตื้นเกินไป (ต้องมากกว่า ${round(p.t * 6, 2)} มม.)`, en: `Lid is too shallow (> ${round(p.t * 6, 2)} mm)` });
      if (p.lidClear < 0.5) out.push({ level: "warning", field: "lidClear", th: "ฝาหลวมน้อยกว่า 0.5 มม. อาจสวมไม่ลง", en: "Lid clearance under 0.5 mm may not fit" });
    }
    sheetCheck(d, trayLidParts(d).body.part, out);
    return out;
  },
  generate: (d) => {
    const { body, lid, lw, ld } = trayLidParts(d), p = d.parameters;
    const parts = [body.part, ...(lid ? [lid.part] : [])];
    const env: [number, number, number] = lid ? [round(lw + p.t, 2), round(ld + p.t, 2), round(p.H + 2 * p.t, 2)] : [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + p.t, 2)];
    return generated(parts, body, env, d);
  },
  phases: (d) => trayLidPhases(d),
  scene: (d, g, pct, explode = 0) => {
    const ph = trayLidPhases(d), p = d.parameters, { body, lid } = trayLidParts(d);
    const out = sceneOf(body.part, trayMats(body, ph, pct), { thick: p.t, explode: explodeFn(explode) });
    if (lid) {
      const fk = phaseAt(ph, "lidFold", pct), on = phaseAt(ph, "lidOn", pct);
      const lidPh = makePhases([["walls", 1, "", ""]]);
      // ฝาคว่ำ: แผ่นบนอยู่ที่ระดับขอบถาด + 1 ความหนา · ลอยขึ้นก่อนสวม
      const place = mul4(tr4(0, p.H + p.t + (1 - on) * (p.H + p.lidH + 40) + explode, 0), rotX4(Math.PI));
      const mats = trayMats({ ...lid, fold: Object.fromEntries(Object.entries(lid.fold).map(([k, f]) => [k, { ...f, ph: "walls" }])) }, lidPh, fk * 100, place);
      out.push(...sceneOf(lid.part, mats, { thick: p.t, tone: () => "lid" }));
    }
    return out;
  },
  dims: (d) => trayDims(trayLidParts(d).body, d),
  handles: (d) => trayHandles(trayLidParts(d).body),
  panelField: { base: "W", front: "H", back: "H", left: "H", right: "H", lid: "lidH" },
  printable: (_d, g) => g.parts.filter((x) => x.creases.length > 0),
  coverNotes: (d): Record<string, { th: string; en: string }> => (d.options.lid ? { "body:front": { th: "ขอบบนผนังถาดถูกฝาครอบบัง", en: "The top of the tray walls is covered by the lid" }, "body:back": { th: "ขอบบนผนังถาดถูกฝาครอบบัง", en: "The top of the tray walls is covered by the lid" } } : {}),
  guideTh: (d) => ({
    summary: `ถาด + ฝา · ${d.material} หนา ${d.parameters.t} มม. · ถาด ${d.parameters.W} × ${d.parameters.D} × ${d.parameters.H} มม.${d.options.lid ? ` · ฝาลึก ${d.parameters.lidH} มม. (หลวม ${d.parameters.lidClear} มม./ด้าน)` : ""}`,
    steps: ["1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า", "2. พับผนังข้างขึ้น แล้วพับผนังหน้า-หลังขึ้น ทากาวปีกมุมด้านในผนังข้าง", ...(d.options.lid ? ["3. พับฝาแบบเดียวกัน แล้วสวมคว่ำลงบนถาด"] : [])].join("\n"),
  }),
};

export const cakeTray: BoxTemplate = {
  id: "cake-tray", th: "ถาดอาหาร/เค้ก", en: "Food / cake tray",
  hintTh: "มุมพับต่อเนื่องไม่รั่ว ฝาพับต่อจากผนังหลัง", hintEn: "Leak-free folded corners, lid hinged at the back",
  code: "≈ ECMA ถาดมุมพับ", category: "tray", icon: "i:cake",
  fields: { size: ["W", "D", "H"], material: ["t"], lid: ["tuckH"] },
  extraFields: [F.tuckH],
  sizeAllow: { W: 1, D: 1, H: 1 },
  defaults: common("cake-tray", { W: 210, D: 210, H: 100, t: 0.5, G: 15 }, "กระดาษแข็งฟู้ดเกรด 0.5 มม.", { tuckH: 40 }),
  validate: (d) => {
    const out: Issue[] = []; baseChecks(d, out);
    const p = d.parameters;
    if (pv(d, "tuckH") < 15) out.push({ level: "warning", field: "tuckH", th: "ลิ้นเสียบสั้นกว่า 15 มม. ฝาอาจเด้งเปิด", en: "Tuck under 15 mm may pop open" });
    if (p.H * 2 > Math.min(p.W, p.D)) out.push({ level: "warning", field: "H", th: "มุมพับซ้อนกันแนบผนังข้าง — ถาดสูงเกินครึ่งฐาน มุมพับจะทับกันกลางผนัง", en: "Corner webs fold against the side walls — over half the base, they overlap mid-wall" });
    sheetCheck(d, buildCake(d).part, out);
    return out;
  },
  generate: (d) => { const b = buildCake(d), p = d.parameters; return generated([b.part], b, [round(p.W + p.t, 2), round(p.D + p.t, 2), round(p.H + 2 * p.t, 2)], d); },
  phases: () => makePhases([["walls", 3, "ดันผนังขึ้น มุมพับจีบเข้าแนบผนังข้าง", "Raise the walls, the corner webs pleat inside the side walls"], ["lid", 2, "ปิดฝา เสียบลิ้นหน้าและข้าง", "Close the lid, tuck the front and sides"]]),
  scene: (d, g, pct, explode = 0) => { const b = buildCake(d); return sceneOf(b.part, trayMats(b, cakeTray.phases(d), pct), { thick: d.parameters.t, explode: explodeFn(explode), tone: (id) => (id.startsWith("lid") ? "lid" : id.startsWith("c") ? "flap" : "body") }); },
  dims: (d) => trayDims(buildCake(d), d),
  handles: (d) => trayHandles(buildCake(d)),
  panelField: { base: "W", front: "H", back: "H", left: "H", right: "H", lid: "D", lidTuck: "tuckH" },
  guideTh: (d) => ({
    summary: `ถาดอาหาร/เค้ก · ${d.material} หนา ${d.parameters.t} มม. · ยาว ${d.parameters.W} × กว้าง ${d.parameters.D} × สูง ${d.parameters.H} มม.`,
    steps: ["1. ตัดตามเส้นแดง · กดรอยพับตามเส้นฟ้า (รวมเส้นทแยงที่มุม)", "2. ดันผนังทั้ง 4 ขึ้น มุมพับจะจีบเข้าด้านใน กดแนบผนังข้าง (ติดกาวจุดเล็กได้)", "3. ใส่อาหาร ปิดฝา เสียบลิ้นหน้าและลิ้นข้างลงในถาด"].join("\n"),
  }),
};
