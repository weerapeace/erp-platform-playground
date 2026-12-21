/**
 * 📦 แบบชุด A/B/D (เจ้าของเลือก 2026-12-20): "lid-box" ฝาครอบ+หน้าต่าง · "drawer-box" ลิ้นชัก+ปลอก · "grid-tray" ถาดช่องตาราง
 *   สูตรอยู่ใน lib/box-studio.ts หมวด "แบบชุดใหม่" (generateKit / validateKit / kitPhases / kitSceneAbd) — ไฟล์นี้ลงทะเบียนเข้าคลัง
 *   แบบใหม่ต่อจากนี้ให้เขียนสูตรในไฟล์ของตัวเองด้วย fold-kit (ดู rsc-0201.ts เป็นตัวอย่าง)
 */
import { generateKit, kitDefaults, kitPhases, kitSceneAbd, validateKit, type BoxDoc, type Generated } from "@/lib/box-studio";
import type { BoxTemplate, FlatDim, FlatHandle } from "./types";

/** เส้นขนาด/จุดลากของชิ้นทรงถาด (ตัวกล่อง/ปลอก) จากกรอบฐาน geo */
export function trayDims(doc: BoxDoc, g: Generated): FlatDim[] {
  const p = doc.parameters, { x0, x1, y0, y1 } = g.geo, b = g.body;
  return [
    { a: [0, b.h], b: [b.w, b.h], off: 0, value: b.w, outer: true },
    { a: [b.w, 0], b: [b.w, b.h], off: 0, value: b.h, vertical: true, outer: true },
    { a: [x0, y0], b: [x1, y0], off: 14, label: "W", value: p.W },
    { a: [x1, y0], b: [x1, y1], off: -14, label: "D", value: p.D, vertical: true },
    { a: [x0, y0 - p.H], b: [x0, y0], off: -p.G - 10, label: "H", value: p.H, vertical: true },
    { a: [x1, y0 - p.H * 0.5], b: [x1 + p.G, y0 - p.H * 0.5], off: 0, label: "G", value: p.G },
  ];
}
export function trayHandles(_doc: BoxDoc, g: Generated): FlatHandle[] {
  const { x0, x1, y0, y1 } = g.geo;
  return [
    { at: [x1, (y0 + y1) / 2], key: "W", axis: "x", dir: 1 },
    { at: [(x0 + x1) / 2, y1], key: "D", axis: "y", dir: 1 },
    { at: [0, (y0 + y1) / 2], key: "H", axis: "x", dir: -1 },
  ];
}
const KIT_PANEL_FIELD: Record<string, string> = {
  base: "W", back: "H", front: "H", left: "H", right: "H", top: "D", flapBL: "G", flapBR: "G", flapFL: "G", flapFR: "G", flapTL: "G", flapTR: "G",
  lid: "lidH", drawer: "slideClear", film: "filmOverlap", divLong: "gridDivH", divCross: "gridDivH",
};
const common = {
  validate: (doc: BoxDoc) => validateKit(doc),
  generate: (doc: BoxDoc) => generateKit(doc),
  phases: (doc: BoxDoc) => kitPhases(doc),
  scene: (doc: BoxDoc, g: Generated, pct: number, explode?: number) => kitSceneAbd(doc, g, pct, explode),
  dims: trayDims, handles: trayHandles, panelField: KIT_PANEL_FIELD,
  sizeAllow: { W: 1, D: 1, H: 0.5 },
};

export const lidBox: BoxTemplate = {
  ...common, id: "lid-box",
  th: "กล่องฝาครอบ + หน้าต่าง", en: "Lid box with window",
  hintTh: "ฝาสวมจากบน · เจาะหน้าต่างติดแผ่นใส", hintEn: "Separate lid · front window with clear film",
  code: "≈ FEFCO 0320", category: "telescope", popular: 4, icon: "i:packages",
  fields: { size: ["W", "D", "H"], material: ["t", "G", "r", "minWeb"], lid: ["lidH", "lidClear"], window: ["winSide", "winTop", "winBottom", "filmOverlap"] },
  toggles: [
    { key: "window", group: "window", th: "เจาะหน้าต่างผนังหน้า", en: "Cut a front window", hidesGroup: true },
    { key: "film", group: "window", th: "แผ่นใสเป็นชิ้นแยกในรายการ", en: "Clear film as a separate part", requires: "window" },
  ],
  defaults: () => kitDefaults("lid-box"),
};
export const drawerBox: BoxTemplate = {
  ...common, id: "drawer-box",
  th: "กล่องลิ้นชัก", en: "Drawer box",
  hintTh: "ปลอกเปิดหน้า + ลิ้นชักสไลด์ หน้าต่าง หูดึงสายผ้า", hintEn: "Open-front sleeve + sliding drawer, window, strap pull",
  code: "≈ FEFCO 05xx", category: "slide", popular: 5, icon: "i:archive",
  fields: { size: ["W", "D", "H"], material: ["t", "G", "r", "minWeb"], drawer: ["slideClear"], window: ["winSide", "winTop", "winBottom", "filmOverlap"], pull: ["strapW", "strapH", "strapGap"] },
  toggles: [
    { key: "window", group: "window", th: "เจาะหน้าต่างผนังหน้า", en: "Cut a front window", hidesGroup: true },
    { key: "film", group: "window", th: "แผ่นใสเป็นชิ้นแยกในรายการ", en: "Clear film as a separate part", requires: "window" },
    { key: "pullHoles", group: "pull", th: "เจาะ 2 รูร้อยสายผ้า", en: "Cut 2 strap slots", hidesGroup: true },
  ],
  defaults: () => kitDefaults("drawer-box"),
};
export const gridTray: BoxTemplate = {
  ...common, id: "grid-tray",
  th: "ถาดช่องตาราง", en: "Grid tray",
  hintTh: "ถาดเปิดบน + แผ่นกั้นไขว้ ช่องกว้างไม่เท่ากันได้ + ฝา", hintEn: "Open tray + interlocking dividers, uneven cells, lid",
  code: "≈ FEFCO 09xx", category: "tray", popular: 6, icon: "i:layout-grid",
  fields: { size: ["W", "D", "H"], material: ["t", "G", "r", "minWeb"], lid: ["lidH", "lidClear"], grid: ["gridDivH", "dividerT", "slotExtra", "clearance"] },
  toggles: [{ key: "lid", group: "lid", th: "มีฝาครอบ", en: "With lid", hidesGroup: true }],
  defaults: () => kitDefaults("grid-tray"),
};
