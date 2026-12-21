/**
 * 📦 แบบ "sloped-bin" กล่องหยิบอะไหล่ทรงลาด (แบบแรกของ Box Studio) + ขนาดตั้งต้น "ถาดผนังตรง"
 *   สูตรอยู่ใน lib/box-studio.ts (generateSloped / validateSloped / foldPhases) · 3D ใช้ตัววาดเดิมใน fold-3d (ไม่มี scene)
 */
import { defaultDoc, foldPhases, generateSloped, straightTrayDoc, validateSloped } from "@/lib/box-studio";
import type { BoxTemplate } from "./types";

export const slopedBin: BoxTemplate = {
  id: "sloped-bin",
  th: "กล่องทรงลาด", en: "Sloped bin",
  hintTh: "หน้าเตี้ย ข้างลาด หลังสูง + ราง แผ่นกั้น A/B/C", hintEn: "Low front, sloped sides, rails, dividers, A/B/C",
  code: null, category: "tray", popular: 30, icon: "i:box",
  fields: {},   // แผงซ้ายของทรงลาดเป็นแผงเฉพาะ (params-panel ส่วนบน)
  sizeAllow: { W: 1, D: 1, H: 0.5 },
  defaults: () => defaultDoc(),
  validate: (doc) => validateSloped(doc),
  generate: (doc) => generateSloped(doc),
  phases: (doc) => foldPhases(doc.options),
  presets: [
    { id: "straight-tray", th: "ถาดผนังตรง", en: "Straight-wall tray", hintTh: "ความสูงหน้าเท่าหลัง + ชิ้นเสริม A", hintEn: "Front height equals back, with piece A", icon: "i:square", doc: () => straightTrayDoc() },
  ],
};
