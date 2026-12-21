/**
 * 📦 Box Studio — ออกแบบบล็อกตัดกล่อง (แอป "งานอื่นๆ" /misc/box-studio) · สูตรล้วน ไม่มีหน้าจอ
 *
 *   ข้อมูลชุดเดียว (BoxDoc) → แบบคลี่ 2D · โมเดลพับ 3D · รายการชิ้นตัด · ไฟล์ผลิต (SVG/PDF/CSV) — ทุกอย่างอ่านจาก generateParts ตัวนี้
 *   ห้ามใช้ภาพคงที่ / สเกลรูปทั้งรูป: ทุกครั้งที่แก้ขนาด คำนวณพิกัดใหม่ทั้งหมด
 *   ทรงแรก: "sloped-bin" กล่องหยิบอะไหล่ หน้าเตี้ย ข้างลาด หลังสูง (ตั้ง F = H = ถาดผนังตรง)
 *   แบบชุดใหม่ (2026-12-20): "lid-box" ฝาครอบ+หน้าต่าง · "drawer-box" ลิ้นชัก · "grid-tray" ถาดช่องตาราง — ดูหมวด "แบบชุดใหม่" ท้ายไฟล์
 *   คลังแบบ (box-registry): ทุกแบบลงทะเบียนใน lib/box-templates/ — generateParts / validateParameters / phasesFor / kitScene ส่งต่อให้แบบนั้น
 *     ไฟล์นี้ = แกนกลาง (ชนิดข้อมูล · ตรวจตัวเลขพื้นฐาน · cleanDoc · เมทริกซ์ · ตรวจเส้น) + สูตรทรงลาดและแบบชุด A/B/D เดิม
 *   หน่วยภายใน = มม. เสมอ (แสดงผล ซม. แปลงตอนโชว์) · ค่าฐานวัดระหว่างแนวกึ่งกลางรอยพับ (crease-center)
 *
 *   พิกัดบนกระดาษ: X ไปขวา · Y ลงล่าง · ด้านหลังอยู่บน ด้านหน้าอยู่ล่าง · จุดกำเนิด = มุมซ้ายบนของกรอบชิ้นตัด
 *   พิกัด 3D: X ขวา · Y ขึ้น · Z ไปด้านหน้ากล่อง · (x,y) กระดาษ → (x−กึ่งกลางฐาน, 0, y−กึ่งกลางฐาน) · 1 หน่วย = 1 มม.
 *
 *   ใช้ที่: app/misc/box-studio/* · app/api/box-studio/* · lib/box-studio-export.ts · เทสต์ lib/__tests__/box-studio.test.ts
 *   คู่มือ: docs/box-studio.md · สเปกต้นทาง: Box-Studio.md (รุ่น 1.0)
 */

import { cleanArtwork, type BoxArtwork } from "@/lib/box-artwork";
import { allTemplates, getTemplate } from "@/lib/box-templates";
import type { BoxTemplate } from "@/lib/box-templates/types";

export const GENERATOR_VERSION = "box-studio/1.0.0";
export const BOX_STUDIO_VIEW = "box_studio.view";
export const BOX_STUDIO_EDIT = "box_studio.edit";

export type Pt = [number, number];
export type DisplayUnit = "mm" | "cm";
export type ReinfCode = "A" | "B" | "C";
/** ชิ้นของแบบชุดใหม่ (ฝาครอบ · ลิ้นชัก · ช่องตาราง) — ชื่อไม่ชนชิ้นเสริม A/B/C */
export type KitPartCode = "lid" | "drawer" | "film" | "divLong" | "divCross";
/** รหัสชิ้น — แบบใหม่ในคลังตั้งรหัสเองได้ (ข้อความใดก็ได้ ห้ามชน A/B/C) */
export type PartCode = "body" | "rail" | "divider" | ReinfCode | KitPartCode | (string & {});
/** รหัสแบบกล่อง = id ในคลัง lib/box-templates (ทรงลาดเดิม + แบบที่ลงทะเบียน) */
export type TemplateId = "sloped-bin" | "lid-box" | "drawer-box" | "grid-tray" | (string & {});
/** รหัสแบบทั้งหมดในคลัง (เรียกตอนใช้ ห้ามเก็บเป็นค่าตอนโหลดไฟล์) */
export const templateIds = (): string[] => allTemplates().map((x) => x.id);
/** แบบของงาน (ไม่รู้จัก = ทรงลาด) */
export const templateOf = (id: string): BoxTemplate => getTemplate(id) ?? getTemplate("sloped-bin")!;
/** แบบที่วาด 3D ด้วยฉากจากคลัง (ทุกแบบยกเว้นทรงลาดเดิม) */
export const isKit = (id: TemplateId) => id !== "sloped-bin";
export type ProjectStatus = "draft" | "trial_cut" | "trial_passed";

export type BoxParams = {
  W: number; D: number; F: number; H: number; L: number;
  t: number; G: number; r: number;
  M: number; pitch: number; railH: number; bridge: number;
  dividerT: number; slotExtra: number; dividerH: number; clearance: number;
  /** เนื้อขั้นต่ำที่ปลายราง/ระหว่างร่อง (ตามวัสดุ) */
  minWeb: number;
  /** บากมุมล่างแผ่นกั้น (กว้าง = สูง) */
  notch: number;
  /** ค่าเผื่อชิ้นเสริม (โปรไฟล์วัสดุของต้นแบบนี้ — แก้ได้) */
  allowA: number; allowB: number; allowBLeg: number; allowC: number; allowCFlat: number;
  /** ── แบบชุดใหม่ (ทรงลาดไม่ใช้) ── ฝา: ลึก · หลวมรอบตัวกล่อง */
  lidH: number; lidClear: number;
  /** หน้าต่าง: ระยะขอบซ้าย/ขวา · บน · ล่าง ของช่องเจาะในผนังหน้า · แผ่นใสเผื่อขอบทาบกาว */
  winSide: number; winTop: number; winBottom: number; filmOverlap: number;
  /** ลิ้นชัก: ระยะเผื่อสไลด์ต่อด้าน · รูร้อยสายผ้า ยาว × สูง · ระยะศูนย์รูบน-ล่าง */
  slideClear: number; strapW: number; strapH: number; strapGap: number;
  /** ถาดช่องตาราง: สูงแผ่นกั้นไขว้ */
  gridDivH: number;
};
/** ค่าช่องใดก็ได้ (รวมช่องเฉพาะแบบในคลังที่เก็บใน parameters ด้วย) — ไม่มี = NaN */
export const paramOf = (p: BoxParams, key: string): number => { const v = (p as unknown as Record<string, unknown>)[key]; return typeof v === "number" ? v : NaN; };
/** ตั้งค่าช่องใดก็ได้ (คืนชุดใหม่) */
export const withParam = (p: BoxParams, key: string, v: number): BoxParams => ({ ...p, [key]: v }) as BoxParams;

export type BoxOptions = {
  rails: boolean;
  railLayersPerSide: number;
  dividers: boolean;
  /** ตำแหน่งแผ่นกั้น = ระยะศูนย์ร่องจากด้านหน้ากล่อง (มม.) */
  dividerPositionsFromFront: number[];
  spareDividers: number;
  reinforcements: ReinfCode[];
  /** ระยะก้นร่องซ้าย-ขวาที่วัดจริง (null = ยังไม่วัด → ใช้ W − t และขึ้นว่า "ประมาณ") */
  measuredSlotSpan: number | null;
  /** ── แบบชุดใหม่ ── เจาะหน้าต่าง · มีแผ่นใสในรายการ · มีฝาครอบ (ถาดช่องตาราง) · เจาะรูหูดึง (ลิ้นชัก) */
  window: boolean;
  film: boolean;
  lid: boolean;
  pullHoles: boolean;
  /** ศูนย์แผ่นกั้นแนวยาว วัดจากผนังในซ้าย (มม.) · ศูนย์แผ่นกั้นแนวขวาง วัดจากผนังในหน้า (มม.) */
  gridX: number[];
  gridZ: number[];
  /** สวิตช์เฉพาะแบบในคลัง (toggles "flag:<ชื่อ>") */
  flags: Record<string, boolean>;
  /** ขนาดที่ผู้ใช้กรอก: แนวกึ่งกลางรอยพับ (ค่าที่เก็บ) / ด้านใน / ด้านนอก — แปลงตอนแสดงผล (sizeFromCrease) */
  sizeMode: "crease" | "inner" | "outer";
  /** ค่าเผื่อพับต่อรอยพับ (มม.) จากตารางวัสดุ · null = ใช้ความหนา t */
  foldAllow: number | null;
};

export type BoxDoc = {
  schemaVersion: 1;
  templateId: TemplateId;
  unit: "mm";
  displayUnit: DisplayUnit;
  dimensionBasis: "crease-center";
  generatorVersion: string;
  quantity: number;
  material: string;
  parameters: BoxParams;
  options: BoxOptions;
  /** ลายบนกล่อง (รอบ 3 · lib/box-artwork) — ไม่มี = กล่องเปล่า */
  artwork?: BoxArtwork;
};

export const DEFAULT_PARAMS: BoxParams = {
  W: 130, D: 240, F: 60, H: 120, L: 100, t: 2, G: 25, r: 3,
  M: 30, pitch: 20, railH: 50, bridge: 5, dividerT: 2, slotExtra: 0.5, dividerH: 55, clearance: 1,
  minWeb: 3, notch: 6, allowA: 2, allowB: 6, allowBLeg: 4, allowC: 4, allowCFlat: 2,
  lidH: 40, lidClear: 1.5, winSide: 15, winTop: 45, winBottom: 20, filmOverlap: 10,
  slideClear: 2, strapW: 24, strapH: 4, strapGap: 12, gridDivH: 70,
};
export const DEFAULT_OPTIONS: BoxOptions = {
  rails: true, railLayersPerSide: 2, dividers: true, dividerPositionsFromFront: [120, 180, 200],
  spareDividers: 1, reinforcements: ["A", "B", "C"], measuredSlotSpan: null,
  window: true, film: true, lid: true, pullHoles: true, gridX: [], gridZ: [], flags: {}, sizeMode: "crease", foldAllow: null,
};

export function defaultDoc(): BoxDoc {
  return {
    schemaVersion: 1, templateId: "sloped-bin", unit: "mm", displayUnit: "mm", dimensionBasis: "crease-center",
    generatorVersion: GENERATOR_VERSION, quantity: 1, material: "กระดาษลูกฟูก 2 มม.",
    parameters: { ...DEFAULT_PARAMS }, options: { ...DEFAULT_OPTIONS, dividerPositionsFromFront: [...DEFAULT_OPTIONS.dividerPositionsFromFront], reinforcements: [...DEFAULT_OPTIONS.reinforcements], gridX: [], gridZ: [], flags: {} },
  };
}

/** ศูนย์แผ่นกั้นแบ่งเท่า n ช่อง ในช่องว่างภายใน inner (หักความหนาแผ่น dt) */
export function equalGrid(inner: number, n: number, dt: number): number[] {
  const k = Math.max(1, Math.min(20, Math.round(n)));
  const cell = (inner - (k - 1) * dt) / k;
  return Array.from({ length: k - 1 }, (_, i) => round((i + 1) * cell + i * dt + dt / 2, 2));
}

/** งานใหม่ตามแบบที่เลือก (จากคลัง) */
export function templateDoc(id: TemplateId): BoxDoc {
  return templateOf(id).defaults();
}
/** งานเปล่าของแบบในคลัง: ปิดราง/แผ่นกั้น/ชิ้นเสริมของทรงลาด · ใส่ค่าเริ่มของช่องเฉพาะแบบ */
export function baseKitDoc(id: TemplateId, extra: Record<string, number> = {}): BoxDoc {
  const d = defaultDoc();
  d.templateId = id;
  Object.assign(d.options, { rails: false, dividers: false, dividerPositionsFromFront: [], spareDividers: 0, reinforcements: [], measuredSlotSpan: null, window: false, film: false, lid: false, pullHoles: false });
  Object.assign(d.parameters, extra);
  return d;
}
/** ขนาดตั้งต้นของแบบชุด A/B/D (ใกล้รูปตัวอย่างของเจ้าของ) */
export function kitDefaults(id: "lid-box" | "drawer-box" | "grid-tray"): BoxDoc {
  const d = defaultDoc();
  d.templateId = id;
  Object.assign(d.options, { rails: false, dividers: false, dividerPositionsFromFront: [], spareDividers: 0, reinforcements: [], measuredSlotSpan: null });
  const p = d.parameters;
  if (id === "lid-box") {
    Object.assign(p, { W: 300, D: 220, H: 180, G: 30, lidH: 40, winSide: 20, winTop: 50, winBottom: 25 });
    Object.assign(d.options, { window: true, film: true, lid: true, pullHoles: false });
  } else if (id === "drawer-box") {
    Object.assign(p, { W: 260, D: 320, H: 140, G: 30, winSide: 25, winTop: 20, winBottom: 30, slideClear: 2 });
    Object.assign(d.options, { window: true, film: true, lid: false, pullHoles: true });
  } else {
    Object.assign(p, { W: 400, D: 300, H: 120, G: 30, lidH: 40, gridDivH: 100 });
    Object.assign(d.options, { window: false, film: false, lid: true, pullHoles: false });
    d.options.gridX = equalGrid(p.W - p.t, 3, p.dividerT);
    d.options.gridZ = equalGrid(p.D - p.t, 2, p.dividerT);
  }
  return d;
}

/** ป้าย/คำอธิบายแบบกล่อง (การ์ดคลัง · แผงซ้าย) · fefco = รหัสแบบที่ใกล้เคียง (อ้างอิงคุยกับโรงงาน) */
export function templateMeta(id: TemplateId): { th: string; en: string; hintTh: string; hintEn: string; fefco: string | null; icon: string; category: string } {
  const t = templateOf(id);
  return { th: t.th, en: t.en, hintTh: t.hintTh, hintEn: t.hintEn, fefco: t.code, icon: t.icon, category: t.category };
}
/** ทรงถาดผนังตรง = ตั้งความสูงหน้าเท่าหลัง */
export function straightTrayDoc(): BoxDoc {
  const d = defaultDoc();
  d.parameters.F = d.parameters.H = 80;
  d.parameters.L = d.parameters.D - 1;
  d.options.reinforcements = ["A"];
  return d;
}

// ─── ช่องกรอก (ป้าย 2 ภาษา · กลุ่ม · ช่วงค่า) — หน้าจอ/ข้อความผิดใช้ชุดเดียวกัน ───
export type FieldGroup = "size" | "material" | "rail" | "reinf" | "lid" | "window" | "drawer" | "pull" | "grid";
export type FieldDef = { key: string; th: string; en: string; group: FieldGroup | string; hint?: string; /** 0 ใช้ได้ */ zeroOk?: boolean };
export const PARAM_FIELDS: FieldDef[] = [
  { key: "W", th: "กว้างหน้า", en: "Front width", group: "size" },
  { key: "D", th: "ลึก หน้า→หลัง", en: "Depth", group: "size" },
  { key: "F", th: "สูงหน้า", en: "Front height", group: "size" },
  { key: "H", th: "สูงหลัง", en: "Back height", group: "size" },
  { key: "L", th: "ช่วงราบจากหลัง", en: "Flat top from back", group: "size" },
  { key: "t", th: "ความหนากระดาษ", en: "Board thickness", group: "material" },
  { key: "G", th: "ปีกกาวกว้าง", en: "Glue flap width", group: "material" },
  { key: "r", th: "ระยะหลบปลายปีก", en: "Flap tip relief", group: "material" },
  { key: "minWeb", th: "เนื้อขั้นต่ำ", en: "Min. web", group: "material" },
  { key: "M", th: "เว้นรางหน้า/หลัง", en: "Rail end gap", group: "rail" },
  { key: "pitch", th: "ระยะศูนย์ร่อง", en: "Slot pitch", group: "rail" },
  { key: "railH", th: "สูงราง", en: "Rail height", group: "rail" },
  { key: "bridge", th: "ขอบล่างห้ามตัด", en: "Bottom bridge", group: "rail" },
  { key: "dividerT", th: "หนาแผ่นกั้น", en: "Divider thickness", group: "rail" },
  { key: "slotExtra", th: "ร่องหลวมรวม", en: "Slot extra", group: "rail" },
  { key: "dividerH", th: "สูงแผ่นกั้น", en: "Divider height", group: "rail" },
  { key: "clearance", th: "หลวมด้านกว้าง", en: "Width clearance", group: "rail" },
  { key: "notch", th: "บากมุมแผ่นกั้น", en: "Divider notch", group: "rail" },
  { key: "allowA", th: "A หักจาก W/D", en: "A allowance", group: "reinf" },
  { key: "allowB", th: "B หักจาก W", en: "B width allowance", group: "reinf" },
  { key: "allowBLeg", th: "B ขาหักจาก F", en: "B leg allowance", group: "reinf" },
  { key: "allowC", th: "C หักจาก D/H/F", en: "C allowance", group: "reinf" },
  { key: "allowCFlat", th: "C ช่วงราบหักจาก L", en: "C flat allowance", group: "reinf" },
  { key: "lidH", th: "ฝาลึก", en: "Lid depth", group: "lid" },
  { key: "lidClear", th: "ฝาหลวมรอบกล่อง", en: "Lid clearance", group: "lid" },
  { key: "winSide", th: "ขอบหน้าต่างซ้าย/ขวา", en: "Window side margin", group: "window" },
  { key: "winTop", th: "ขอบหน้าต่างบน", en: "Window top margin", group: "window" },
  { key: "winBottom", th: "ขอบหน้าต่างล่าง", en: "Window bottom margin", group: "window" },
  { key: "filmOverlap", th: "แผ่นใสเผื่อขอบทาบกาว", en: "Film glue overlap", group: "window" },
  { key: "slideClear", th: "เผื่อสไลด์ต่อด้าน", en: "Slide clearance per side", group: "drawer" },
  { key: "strapW", th: "รูสายผ้า ยาว", en: "Strap slot length", group: "pull" },
  { key: "strapH", th: "รูสายผ้า สูง", en: "Strap slot height", group: "pull" },
  { key: "strapGap", th: "ระยะศูนย์รูบน-ล่าง", en: "Slot spacing", group: "pull" },
  { key: "gridDivH", th: "สูงแผ่นกั้นไขว้", en: "Grid divider height", group: "grid" },
];
/** ช่องที่แบบนี้แสดงในแผงซ้าย (ตามกลุ่ม) */
export const templateFields = (id: TemplateId): BoxTemplate["fields"] => templateOf(id).fields;
export const FIELD_BY_KEY = Object.fromEntries(PARAM_FIELDS.map((f) => [f.key, f])) as Record<string, FieldDef>;
/** ป้ายของช่อง (ช่องกลาง หรือช่องเฉพาะของแบบ) */
export function fieldDef(key: string, id?: TemplateId): FieldDef {
  return FIELD_BY_KEY[key] ?? (id ? templateOf(id).extraFields?.find((f) => f.key === key) : undefined)
    ?? allTemplates().flatMap((x) => x.extraFields ?? []).find((f) => f.key === key) ?? { key, th: key, en: key, group: "size" };
}

// ─── ขนาดด้านใน / ด้านนอก ↔ แนวกึ่งกลางรอยพับ ───
const SIZE_KEYS = ["W", "D", "H"] as const;
/** ค่าเผื่อพับที่ใช้คิด (ตารางวัสดุ หรือความหนา) */
export const foldAllowOf = (doc: BoxDoc) => (doc.options.foldAllow != null && Number.isFinite(doc.options.foldAllow) ? doc.options.foldAllow : doc.parameters.t);
/** ขนาดที่แสดงในโหมด mode จากค่าแนวรอยพับที่เก็บ */
export function sizeFromCrease(doc: BoxDoc, key: "W" | "D" | "H", mode: BoxOptions["sizeMode"] = doc.options.sizeMode): number {
  const k = (templateOf(doc.templateId).sizeAllow ?? { W: 1, D: 1, H: 0.5 })[key] * foldAllowOf(doc);
  const v = doc.parameters[key];
  return round(mode === "inner" ? v - k : mode === "outer" ? v + k : v, 3);
}
/** ค่าที่ผู้ใช้กรอกในโหมด mode → ค่าแนวรอยพับที่เก็บ */
export function creaseFromSize(doc: BoxDoc, key: "W" | "D" | "H", value: number, mode: BoxOptions["sizeMode"] = doc.options.sizeMode): number {
  const k = (templateOf(doc.templateId).sizeAllow ?? { W: 1, D: 1, H: 0.5 })[key] * foldAllowOf(doc);
  return round(mode === "inner" ? value + k : mode === "outer" ? value - k : value, 3);
}
export const isSizeKey = (k: string): k is "W" | "D" | "H" => (SIZE_KEYS as readonly string[]).includes(k);

export const STATUS_LABEL: Record<ProjectStatus, { th: string; en: string; tone: string }> = {
  draft: { th: "ร่าง", en: "Draft", tone: "slate" },
  trial_cut: { th: "ตัดทดลอง", en: "Trial cut", tone: "amber" },
  trial_passed: { th: "ผ่านการทดลอง", en: "Trial passed", tone: "emerald" },
};

// ─── แปลงหน่วยแสดงผล ───
export const toDisplay = (mm: number, u: DisplayUnit) => (u === "cm" ? round(mm / 10, 2) : round(mm, 2));
export const fromDisplay = (v: number, u: DisplayUnit) => (u === "cm" ? round(v * 10, 3) : v);
export const fmtLen = (mm: number, u: DisplayUnit) => `${toDisplay(mm, u).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export function round(v: number, d = 3) { const k = 10 ** d; return Math.round(v * k) / k; }

// ─── รับ/ทำความสะอาดข้อมูลจาก JSON (นำเข้า / API) ───
export function cleanDoc(raw: unknown): { ok: true; doc: BoxDoc } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") return { ok: false, error: "ไฟล์งานไม่ถูกต้อง" };
  const r = raw as Record<string, unknown>;
  if (r.templateId !== undefined && !getTemplate(String(r.templateId))) return { ok: false, error: `ยังไม่รองรับทรง ${String(r.templateId)}` };
  if (r.unit !== undefined && r.unit !== "mm") return { ok: false, error: "ไฟล์งานต้องเก็บหน่วยเป็น มม." };
  const d = templateDoc((r.templateId as TemplateId | undefined) ?? "sloped-bin");
  const p = (r.parameters ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(d.parameters)) {
    if (p[k] === undefined) continue;
    const n = typeof p[k] === "number" ? (p[k] as number) : Number(p[k]);
    (d.parameters as unknown as Record<string, number>)[k] = n;   // ไม่แก้ค่าเอง — ค่าผิดให้ validateParameters บอก
  }
  const o = (r.options ?? {}) as Record<string, unknown>;
  if (typeof o.rails === "boolean") d.options.rails = o.rails;
  if (typeof o.dividers === "boolean") d.options.dividers = o.dividers;
  if (Number.isFinite(Number(o.railLayersPerSide))) d.options.railLayersPerSide = Math.max(1, Math.min(4, Math.round(Number(o.railLayersPerSide))));
  if (Number.isFinite(Number(o.spareDividers))) d.options.spareDividers = Math.max(0, Math.min(20, Math.round(Number(o.spareDividers))));
  if (Array.isArray(o.dividerPositionsFromFront)) d.options.dividerPositionsFromFront = o.dividerPositionsFromFront.map(Number).filter(Number.isFinite).slice(0, 50);
  if (Array.isArray(o.reinforcements)) d.options.reinforcements = (["A", "B", "C"] as const).filter((c) => (o.reinforcements as unknown[]).includes(c));
  d.options.measuredSlotSpan = o.measuredSlotSpan == null || o.measuredSlotSpan === "" ? null : Number(o.measuredSlotSpan);
  for (const k of ["window", "film", "lid", "pullHoles"] as const) if (typeof o[k] === "boolean") d.options[k] = o[k] as boolean;
  for (const k of ["gridX", "gridZ"] as const) if (Array.isArray(o[k])) d.options[k] = (o[k] as unknown[]).map(Number).filter(Number.isFinite).slice(0, 19);
  if (o.flags && typeof o.flags === "object") for (const k of Object.keys(d.options.flags)) { const v = (o.flags as Record<string, unknown>)[k]; if (typeof v === "boolean") d.options.flags[k] = v; }
  if (o.sizeMode === "inner" || o.sizeMode === "outer" || o.sizeMode === "crease") d.options.sizeMode = o.sizeMode;
  d.options.foldAllow = o.foldAllow == null || o.foldAllow === "" || !Number.isFinite(Number(o.foldAllow)) ? null : Math.max(0, Math.min(20, Number(o.foldAllow)));
  if (isKit(d.templateId)) Object.assign(d.options, { rails: false, dividers: false, reinforcements: [], dividerPositionsFromFront: [] });
  if (r.displayUnit === "cm" || r.displayUnit === "mm") d.displayUnit = r.displayUnit;
  if (Number.isFinite(Number(r.quantity))) d.quantity = Math.max(1, Math.min(100000, Math.round(Number(r.quantity))));
  if (typeof r.material === "string" && r.material.trim()) d.material = r.material.trim().slice(0, 80);
  const art = cleanArtwork(r.artwork);
  if (art) d.artwork = art;
  return { ok: true, doc: d };
}

// ─── ตรวจแบบ ───
export type Issue = { level: "error" | "warning"; field?: string; part?: PartCode; th: string; en: string };

/** ความสูงผนังข้าง ที่ระยะ s จากหน้า (หน้า F → ลาดขึ้น → ช่วงราบ H ยาว L จากหลัง) */
export function wallHeightAt(p: BoxParams, s: number): number {
  const slopeLen = p.D - p.L;
  if (s >= slopeLen) return p.H;
  return p.F + ((p.H - p.F) * Math.max(0, s)) / slopeLen;
}

export type SlotInfo = { railLength: number; width: number; depth: number; centersFromHead: number[]; centersFromFront: number[] };
export function computeSlots(p: BoxParams): SlotInfo {
  const railLength = p.D - 2 * p.M;
  const width = p.dividerT + p.slotExtra;
  const depth = p.railH - p.bridge;
  const centersFromHead: number[] = [];
  if (p.pitch > 0 && railLength > 0 && width > 0) {
    for (let c = p.pitch / 2; c + width / 2 <= railLength - p.minWeb + 1e-9 && centersFromHead.length < 500; c += p.pitch) {
      if (c - width / 2 >= p.minWeb - 1e-9) centersFromHead.push(round(c, 4));
    }
  }
  return { railLength, width, depth, centersFromHead, centersFromFront: centersFromHead.map((c) => round(c + p.M, 4)) };
}

export function dividerWidth(doc: BoxDoc): { width: number; approx: boolean } {
  const p = doc.parameters;
  const span = doc.options.measuredSlotSpan;
  if (span != null && Number.isFinite(span) && span > 0) return { width: round(span - p.clearance, 3), approx: false };
  return { width: round(p.W - p.t - p.clearance, 3), approx: true };
}

const NUM_KEYS = Object.keys(DEFAULT_PARAMS);

export function validateParameters(doc: BoxDoc): Issue[] {
  const p = doc.parameters, o = doc.options;
  const out: Issue[] = [];
  const err = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "error", field, th, en, part });
  const warn = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "warning", field, th, en, part });

  const tpl = templateOf(doc.templateId);
  for (const k of [...NUM_KEYS, ...(tpl.extraFields ?? []).map((x) => x.key).filter((x) => !NUM_KEYS.includes(x))]) {
    const v = paramOf(p, k);
    const f = fieldDef(k, doc.templateId);
    if (typeof v !== "number" || !Number.isFinite(v)) { err(k, `${f.th} (${k}) ต้องเป็นตัวเลข`, `${f.en} (${k}) must be a number`); continue; }
    if (v < 0 || (v === 0 && !f.zeroOk && !k.startsWith("allow") && k !== "slotExtra" && k !== "clearance" && k !== "minWeb")) err(k, `${f.th} (${k}) ต้องมากกว่า 0`, `${f.en} (${k}) must be greater than 0`);
  }
  if (!Number.isInteger(doc.quantity) || doc.quantity < 1) err("quantity", "จำนวนผลิตต้องเป็นจำนวนเต็มตั้งแต่ 1", "Quantity must be a whole number ≥ 1");
  if (out.length) return out;   // ค่าพื้นฐานผิด → ไม่ตรวจความสัมพันธ์ต่อ (กันข้อความซ้อน)
  return tpl.validate(doc);
}

/** ตรวจความสัมพันธ์ของทรงลาด (ค่าพื้นฐานผ่านแล้ว) — แบบ sloped-bin ในคลัง */
export function validateSloped(doc: BoxDoc): Issue[] {
  const p = doc.parameters, o = doc.options;
  const out: Issue[] = [];
  const err = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "error", field, th, en, part });
  const warn = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "warning", field, th, en, part });

  if (p.F > p.H) err("F", `สูงหน้า F (${p.F}) ต้องไม่เกินสูงหลัง H (${p.H})`, `Front height F (${p.F}) must not exceed back height H (${p.H})`);
  if (p.L >= p.D) err("L", `ช่วงราบ L (${p.L}) ต้องน้อยกว่าความลึก D (${p.D})`, `Flat top L (${p.L}) must be less than depth D (${p.D})`);
  if (p.G > p.H) err("G", `ปีกกาว G (${p.G}) ต้องไม่เกินสูงหลัง H (${p.H})`, `Glue flap G (${p.G}) must not exceed H (${p.H})`);
  if (3 * p.r >= p.F) err("r", `ระยะหลบปลายปีก r ต้องน้อยกว่า F/3 (${round(p.F / 3, 2)})`, `Flap relief r must be less than F/3 (${round(p.F / 3, 2)})`);
  if (2 * p.G >= p.D) err("G", `ปีกกาวสองฝั่งชนกัน: 2G (${2 * p.G}) ต้องน้อยกว่า D (${p.D})`, `Glue flaps collide: 2G (${2 * p.G}) must be less than D (${p.D})`);
  if (p.t * 4 >= p.W) err("t", "กระดาษหนาเกินไปเมื่อเทียบกับความกว้าง", "Board is too thick for this width");

  const railOn = o.rails, divOn = o.rails && o.dividers;
  if (railOn) {
    const s = computeSlots(p);
    if (s.railLength <= 0) err("M", `ราง: D − 2M = ${round(s.railLength, 2)} ยาวไม่พอ ลด M`, `Rail: D − 2M = ${round(s.railLength, 2)} is too short, reduce M`, "rail");
    if (p.bridge >= p.railH) err("bridge", `ขอบล่างราง bridge (${p.bridge}) ต้องน้อยกว่าสูงราง (${p.railH})`, `Bridge (${p.bridge}) must be less than rail height (${p.railH})`, "rail");
    if (p.slotExtra < 0) err("slotExtra", `ร่องแคบกว่าแผ่นกั้น: ร่อง ${round(s.width, 2)} < แผ่น ${p.dividerT} มม.`, `Slot (${round(s.width, 2)}) is narrower than the divider (${p.dividerT} mm)`, "rail");
    if (p.pitch - s.width < p.minWeb) err("pitch", `เนื้อระหว่างร่องเหลือ ${round(p.pitch - s.width, 2)} มม. น้อยกว่าขั้นต่ำ ${p.minWeb} — เพิ่ม pitch หรือลดร่อง`, `Web between slots ${round(p.pitch - s.width, 2)} mm is below the minimum ${p.minWeb}`, "rail");
    if (s.railLength > 0 && !s.centersFromHead.length) err("pitch", "รางนี้ไม่มีร่องที่เหลือเนื้อสองปลาย", "No slot fits on this rail with material on both ends", "rail");
    if (p.M < p.G + p.t) err("M", `รางชนปีกกาว: เว้นราง M (${p.M}) ต้องไม่น้อยกว่า G + t (${p.G + p.t})`, `Rail hits the glue flaps: M (${p.M}) must be at least G + t (${p.G + p.t})`, "rail");
    const hAtM = wallHeightAt(p, p.M);
    if (p.railH > hAtM) err("railH", `รางสูง ${p.railH} เกินผนังข้างที่จุดติดตั้ง (${round(hAtM, 1)} มม. ที่ ${p.M} จากหน้า)`, `Rail (${p.railH}) is taller than the side wall at its front end (${round(hAtM, 1)} mm)`, "rail");
    if (divOn) {
      const dw = dividerWidth(doc);
      if (dw.width <= p.notch * 2) err("clearance", "แผ่นกั้นแคบเกินไป", "Divider is too narrow", "divider");
      if (p.notch < p.bridge) warn("notch", `บากมุมแผ่นกั้น ${p.notch} มม. เตี้ยกว่าขอบล่างราง ${p.bridge} — แผ่นอาจลงไม่ถึงพื้น`, `Divider notch ${p.notch} is lower than the rail bridge ${p.bridge}`, "divider");
      if (p.notch < o.railLayersPerSide * p.t) warn("notch", `บากมุมแผ่นกั้น ${p.notch} มม. แคบกว่าความหนารางรวม ${o.railLayersPerSide * p.t} มม.`, `Divider notch is narrower than total rail thickness`, "divider");
      if (p.dividerH < p.railH) warn("dividerH", "แผ่นกั้นเตี้ยกว่าราง — หยิบออกยาก", "Divider is lower than the rail — hard to lift out", "divider");
      if (o.measuredSlotSpan != null && !(Number.isFinite(o.measuredSlotSpan) && o.measuredSlotSpan > 0)) err("measuredSlotSpan", "ระยะก้นร่องที่วัดได้ต้องมากกว่า 0", "Measured slot span must be greater than 0", "divider");
      const valid = new Set(s.centersFromFront.map((c) => round(c, 2)));
      const seen = new Set<number>();
      for (const pos of o.dividerPositionsFromFront) {
        const k = round(pos, 2);
        if (!valid.has(k)) err("positions", `แผ่นกั้นที่ ${fmtNum(pos)} มม. จากหน้า ไม่มีร่องแล้ว — เลือกร่องใหม่`, `Divider at ${fmtNum(pos)} mm no longer has a slot — pick a new slot`, "divider");
        else if (seen.has(k)) err("positions", `เสียบแผ่นกั้น 2 แผ่นที่ร่องเดียวกัน (${fmtNum(pos)} มม.)`, `Two dividers in the same slot (${fmtNum(pos)} mm)`, "divider");
        seen.add(k);
        const h = wallHeightAt(p, pos);
        if (valid.has(k) && p.dividerH > h + 0.01) warn("dividerH", `แผ่นกั้นที่ ${fmtNum(pos)} มม. สูงกว่าผนังข้าง (${round(h, 1)} มม.)`, `Divider at ${fmtNum(pos)} mm is taller than the side wall (${round(h, 1)} mm)`, "divider");
      }
    }
  }
  // ชิ้นเสริม
  const rs = reinforcementSizes(p);
  for (const c of o.reinforcements) {
    const z = rs[c];
    if (z.w <= 10 || z.h <= 10 || (c === "C" && rs.C.front <= 5) || (c === "B" && rs.B.leg <= 5))
      err(c === "A" ? "allowA" : c === "B" ? "allowBLeg" : "allowC", `ชิ้นเสริม ${c} เล็กจนใช้ไม่ได้ (${round(z.w, 1)} × ${round(z.h, 1)}) — แก้ขนาดหรือปิดชิ้น ${c}`, `Reinforcement ${c} is too small (${round(z.w, 1)} × ${round(z.h, 1)}) — resize or turn ${c} off`, c);
  }
  if (o.reinforcements.includes("B")) {
    const clear = p.W - 4 * p.t;   // ระหว่างปีกกาวด้านใน (ผนังข้าง t + ปีก t ต่อข้าง)
    if (rs.B.w > clear + 0.01) warn("allowB", `ชิ้น B กว้าง ${round(rs.B.w, 1)} มากกว่าช่องระหว่างปีกกาวด้านใน ${round(clear, 1)} มม. — ทดลองพับจริง หรือเพิ่มค่าหัก B`, `Part B (${round(rs.B.w, 1)}) is wider than the gap between the inner glue flaps (${round(clear, 1)} mm)`, "B");
  }
  if (o.reinforcements.includes("C") && rs.C.flat >= rs.C.w) err("allowCFlat", "ชิ้น C: ช่วงราบยาวเกินความยาวชิ้น", "Part C: flat section is longer than the part", "C");
  return out;
}

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(2));
export const hasErrors = (issues: Issue[]) => issues.some((i) => i.level === "error");

// ─── ชิ้นส่วน ───
export type Crease = { id: string; a: Pt; b: Pt; panels: [string, string] };
export type Panel = { id: string; th: string; en: string; poly: Pt[]; parent?: string; holes?: Pt[][] };
export type Part = {
  code: PartCode; th: string; en: string;
  outline: Pt[];                 // เส้นตัดรอบนอก (ปิด)
  holes?: Pt[][];                // เส้นตัดด้านใน (ช่องหน้าต่าง · รูสายผ้า) — อยู่ในกลุ่ม CUT เหมือนเส้นนอก
  /** วัสดุคนละชนิดกับกระดาษ (แผ่นใส) → ไม่ใส่ในไฟล์มีดรวม · CSV ใช้ชื่อวัสดุ/ความหนานี้ */
  material?: { th: string; en: string; thickness: number };
  creases: Crease[];             // รอยพับ (แยกแกนตามแผง)
  /** เส้นชนิดอื่นในชิ้น: perf = ปรุ · half = ตัดครึ่ง · cut = รอยกรีดทะลุ (ไม่ใช่ขอบนอก) — แยกชั้นในไฟล์ผลิต */
  lines?: { kind: "perf" | "half" | "cut"; a: Pt; b: Pt }[];
  glue: Pt[][];                  // พื้นที่ปีกกาว (แสดงในแบบอ่าน/A4 เท่านั้น)
  panels: Panel[];               // แผง (เลือก/ไฮไลต์ 2D↔3D)
  w: number; h: number;          // กรอบชิ้น (วัดที่เส้นตัด)
  perSet: number;                // จำนวนตัดต่อชุด
  used?: number;                 // จำนวนใช้งานจริง (แผ่นกั้น)
  flute: { th: string; en: string };
  note?: string;
};

export function reinforcementSizes(p: BoxParams) {
  const bLeg = p.F - p.allowBLeg;
  return {
    A: { w: p.W - p.allowA, h: p.D - p.allowA },
    B: { w: p.W - p.allowB, h: 2 * bLeg + 2 * p.t, leg: bLeg, ridge: 2 * p.t },
    C: { w: p.D - p.allowC, h: p.H - p.allowC, front: p.F - p.allowC, flat: p.L - p.allowCFlat },
  };
}

export type BodyGeo = { x0: number; x1: number; y0: number; y1: number; cx: number; cy: number };
export function bodyGeo(p: BoxParams): BodyGeo {
  const x0 = p.H, x1 = p.H + p.W, y0 = p.H, y1 = p.H + p.D;
  return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
}

function bodyPart(p: BoxParams): Part {
  const { W, D, F, H, L, G, r } = p;
  const { x0, x1, y0, y1 } = bodyGeo(p);
  const flapBL: Pt[] = [[x0, r], [x0 - G, 2 * r], [x0 - G, y0 - r], [x0, y0]];
  const flapBR: Pt[] = [[x1, r], [x1 + G, 2 * r], [x1 + G, y0 - r], [x1, y0]];
  const flapFL: Pt[] = [[x0, y1], [x0 - G, y1 + r], [x0 - G, y1 + F - 2 * r], [x0, y1 + F - r]];
  const flapFR: Pt[] = [[x1, y1], [x1 + G, y1 + r], [x1 + G, y1 + F - 2 * r], [x1, y1 + F - r]];
  const outline: Pt[] = [
    [x0, 0], [x1, 0], [x1, r], [x1 + G, 2 * r], [x1 + G, y0 - r], [x1, y0],
    [x1 + H, y0], [x1 + H, y0 + L], [x1 + F, y1], [x1, y1],
    [x1 + G, y1 + r], [x1 + G, y1 + F - 2 * r], [x1, y1 + F - r], [x1, y1 + F],
    [x0, y1 + F], [x0, y1 + F - r], [x0 - G, y1 + F - 2 * r], [x0 - G, y1 + r], [x0, y1],
    [x0 - F, y1], [0, y0 + L], [0, y0], [x0, y0],
    [x0 - G, y0 - r], [x0 - G, 2 * r], [x0, r],
  ];
  const panels: Panel[] = [
    { id: "base", th: "ฐาน", en: "Base", poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] },
    { id: "back", th: "ผนังหลัง", en: "Back wall", poly: [[x0, 0], [x1, 0], [x1, y0], [x0, y0]], parent: "base" },
    { id: "front", th: "ผนังหน้า", en: "Front wall", poly: [[x0, y1], [x1, y1], [x1, y1 + F], [x0, y1 + F]], parent: "base" },
    { id: "left", th: "ผนังซ้าย", en: "Left wall", poly: [[x0, y0], [0, y0], [0, y0 + L], [x0 - F, y1], [x0, y1]], parent: "base" },
    { id: "right", th: "ผนังขวา", en: "Right wall", poly: [[x1, y0], [x1 + H, y0], [x1 + H, y0 + L], [x1 + F, y1], [x1, y1]], parent: "base" },
    { id: "flapBL", th: "ปีกหลังซ้าย", en: "Back-left flap", poly: flapBL, parent: "back" },
    { id: "flapBR", th: "ปีกหลังขวา", en: "Back-right flap", poly: flapBR, parent: "back" },
    { id: "flapFL", th: "ปีกหน้าซ้าย", en: "Front-left flap", poly: flapFL, parent: "front" },
    { id: "flapFR", th: "ปีกหน้าขวา", en: "Front-right flap", poly: flapFR, parent: "front" },
  ];
  const creases: Crease[] = [
    { id: "c-back", a: [x0, y0], b: [x1, y0], panels: ["base", "back"] },
    { id: "c-front", a: [x0, y1], b: [x1, y1], panels: ["base", "front"] },
    { id: "c-left", a: [x0, y0], b: [x0, y1], panels: ["base", "left"] },
    { id: "c-right", a: [x1, y0], b: [x1, y1], panels: ["base", "right"] },
    { id: "c-flapBL", a: [x0, r], b: [x0, y0], panels: ["back", "flapBL"] },
    { id: "c-flapBR", a: [x1, r], b: [x1, y0], panels: ["back", "flapBR"] },
    { id: "c-flapFL", a: [x0, y1], b: [x0, y1 + F - r], panels: ["front", "flapFL"] },
    { id: "c-flapFR", a: [x1, y1], b: [x1, y1 + F - r], panels: ["front", "flapFR"] },
  ];
  return {
    code: "body", th: "ตัวกล่อง", en: "Box body", outline, creases, glue: [flapBL, flapBR, flapFL, flapFR], panels,
    w: W + 2 * H, h: D + H + F, perSet: 1, flute: { th: "ตามความลึก", en: "Along depth" },
  };
}

function railPart(p: BoxParams, o: BoxOptions, s: SlotInfo): Part {
  const pts: Pt[] = [[0, 0]];
  for (const c of s.centersFromHead) {
    const a = round(c - s.width / 2, 4), b = round(c + s.width / 2, 4);
    pts.push([a, 0], [a, s.depth], [b, s.depth], [b, 0]);
  }
  pts.push([s.railLength, 0], [s.railLength, p.railH], [0, p.railH]);
  return {
    code: "rail", th: "ราง", en: "Rail", outline: pts, creases: [], glue: [],
    panels: [{ id: "rail", th: "ราง", en: "Rail", poly: [[0, 0], [s.railLength, 0], [s.railLength, p.railH], [0, p.railH]] }],
    w: s.railLength, h: p.railH, perSet: o.railLayersPerSide * 2, flute: { th: "ตามยาว", en: "Lengthwise" },
    note: `${s.centersFromHead.length} ร่อง กว้าง ${round(s.width, 2)} ลึก ${round(s.depth, 2)} · ประกบข้างละ ${o.railLayersPerSide} ชั้น`,
  };
}

function dividerPart(p: BoxParams, o: BoxOptions, width: number, approx: boolean): Part {
  const w = width, h = p.dividerH, n = p.notch;
  const used = o.dividerPositionsFromFront.length;
  return {
    code: "divider", th: "แผ่นกั้น", en: "Divider",
    outline: [[0, 0], [w, 0], [w, h - n], [w - n, h - n], [w - n, h], [n, h], [n, h - n], [0, h - n]],
    creases: [], glue: [], panels: [{ id: "divider", th: "แผ่นกั้น", en: "Divider", poly: [[0, 0], [w, 0], [w, h], [0, h]] }],
    w, h, perSet: used + o.spareDividers, used, flute: { th: "แนวตั้ง", en: "Vertical" },
    note: `ใช้ ${used} + สำรอง ${o.spareDividers}${approx ? " · กว้างประมาณ (ยังไม่วัดร่องจริง)" : ""}`,
  };
}

function reinfParts(p: BoxParams, o: BoxOptions): Part[] {
  const rs = reinforcementSizes(p);
  const out: Part[] = [];
  if (o.reinforcements.includes("A")) {
    const { w, h } = rs.A;
    out.push({ code: "A", th: "เสริม A (ใต้ก้น)", en: "Reinforcement A (under base)", outline: [[0, 0], [w, 0], [w, h], [0, h]], creases: [], glue: [],
      panels: [{ id: "A", th: "A", en: "A", poly: [[0, 0], [w, 0], [w, h], [0, h]] }], w, h, perSet: 1, flute: { th: "ตามยาว", en: "Lengthwise" }, note: "ติดใต้ก้นด้านนอก" });
  }
  if (o.reinforcements.includes("B")) {
    const { w, h, leg, ridge } = rs.B;
    out.push({ code: "B", th: "เสริม B (ครอบขอบหน้า)", en: "Reinforcement B (front lip)", outline: [[0, 0], [w, 0], [w, h], [0, h]],
      creases: [
        { id: "c-B1", a: [0, leg], b: [w, leg], panels: ["B-out", "B-ridge"] },
        { id: "c-B2", a: [0, leg + ridge], b: [w, leg + ridge], panels: ["B-ridge", "B-in"] },
      ], glue: [],
      panels: [
        { id: "B-out", th: "B ขานอก", en: "B outer leg", poly: [[0, 0], [w, 0], [w, leg], [0, leg]] },
        { id: "B-ridge", th: "B สัน", en: "B ridge", poly: [[0, leg], [w, leg], [w, leg + ridge], [0, leg + ridge]] },
        { id: "B-in", th: "B ขาใน", en: "B inner leg", poly: [[0, leg + ridge], [w, leg + ridge], [w, h], [0, h]] },
      ], w, h, perSet: 1, flute: { th: "ตามกว้าง", en: "Widthwise" }, note: `พับที่ ${round(leg, 2)} และ ${round(leg + ridge, 2)} ครอบขอบหน้า` });
  }
  if (o.reinforcements.includes("C")) {
    const { w, h, front, flat } = rs.C;
    const poly: Pt[] = [[0, 0], [flat, 0], [w, h - front], [w, h], [0, h]];
    out.push({ code: "C", th: "เสริม C (ข้างซ้าย/ขวา)", en: "Reinforcement C (sides)", outline: poly, creases: [], glue: [],
      panels: [{ id: "C", th: "C", en: "C", poly }], w, h, perSet: 2, flute: { th: "ลอนตั้ง", en: "Vertical" }, note: `หน้า ${round(front, 2)} ช่วงราบ ${round(flat, 2)} ประกบผนังนอก` });
  }
  return out;
}

export type Generated = {
  parts: Part[];
  body: Part;
  geo: BodyGeo;
  slots: SlotInfo | null;
  divider: { width: number; approx: boolean } | null;
  /** ขนาดซองครอบภายนอกหลังพับ (ประมาณ) [กว้าง, ลึก, สูง] */
  envelope: [number, number, number];
  /** ขนาดช่องในโดยประมาณ [กว้าง, ลึก] */
  inner: [number, number];
  piecesPerSet: number;
};

export function generateParts(doc: BoxDoc): Generated {
  return templateOf(doc.templateId).generate(doc);
}
/** สร้างชิ้นของทรงลาด — แบบ sloped-bin ในคลัง */
export function generateSloped(doc: BoxDoc): Generated {
  const p = doc.parameters, o = doc.options;
  const body = bodyPart(p);
  const parts: Part[] = [body];
  let slots: SlotInfo | null = null;
  let divider: Generated["divider"] = null;
  if (o.rails) {
    slots = computeSlots(p);
    parts.push(railPart(p, o, slots));
    if (o.dividers) {
      divider = dividerWidth(doc);
      parts.push(dividerPart(p, o, divider.width, divider.approx));
    }
  }
  parts.push(...reinfParts(p, o));
  const hasA = o.reinforcements.includes("A"), hasB = o.reinforcements.includes("B"), hasC = o.reinforcements.includes("C");
  const envelope: [number, number, number] = [
    round(p.W + p.t + (hasC ? 2 * p.t : 0), 2),
    round(p.D + p.t + (hasB ? p.t : 0), 2),
    round(p.H + p.t / 2 + (hasA ? p.t : 0), 2),
  ];
  return { parts, body, geo: bodyGeo(p), slots, divider, envelope, inner: [round(p.W - p.t, 2), round(p.D - p.t, 2)], piecesPerSet: parts.reduce((s, x) => s + x.perSet, 0) };
}

export type PartRow = { code: PartCode; th: string; en: string; w: number; h: number; perSet: number; total: number; used?: number; flute: string; note: string; material?: Part["material"] };
export function partRows(g: Generated, quantity: number, mode: "prototype" | "production" = "production"): PartRow[] {
  return g.parts.map((x) => ({
    code: x.code, th: x.th, en: x.en, w: round(x.w, 2), h: round(x.h, 2), perSet: x.perSet,
    total: mode === "prototype" ? 1 : x.perSet * quantity, used: x.used, flute: x.flute.th, note: x.note ?? "", material: x.material,
  }));
}

// ─── เลือกชิ้น (ส่งเลเซอร์ · ไฟล์มีด · ต้นทุน ใช้ชุดเดียวกัน · เจ้าของเลือก 2026-12-21) ───
/** รหัสชิ้น → จำนวนต่อชุดที่เอา (0 = ไม่เอา · ไม่ระบุ = ตามแบบ) — ไม่แตะแบบกล่อง เปลี่ยนแค่ไฟล์/ต้นทุน */
export type PartPick = Record<string, number>;
export const PART_PICK_MAX = 99;
const pickN = (v: unknown) => Math.max(0, Math.min(PART_PICK_MAX, Math.floor(Number(v) || 0)));
/** ตัดรหัสที่แบบนี้ไม่มี + ค่าที่เท่าแบบอยู่แล้ว (ค่าว่าง = ตามแบบทั้งหมด) */
export function cleanPartPick(g: Pick<Generated, "parts">, pick: PartPick | null | undefined): PartPick {
  const out: PartPick = {};
  if (!pick) return out;
  for (const p of g.parts) if (p.code in pick) { const n = pickN(pick[p.code]); if (n !== p.perSet) out[p.code] = n; }
  return out;
}
/** ชุดชิ้นหลังเลือก: ตัดชิ้นที่ไม่เอาออก · ปรับจำนวนต่อชุด · นับชิ้นต่อชุดใหม่ (ไม่มีการเลือก = คืนตัวเดิม) */
export function applyPartPick(g: Generated, pick: PartPick | null | undefined): Generated {
  const c = cleanPartPick(g, pick);
  if (!Object.keys(c).length) return g;
  const parts = g.parts.flatMap((p) => (p.code in c ? (c[p.code] > 0 ? [{ ...p, perSet: c[p.code] }] : []) : [p]));
  return { ...g, parts, piecesPerSet: parts.reduce((s, x) => s + x.perSet, 0) };
}
/** ชิ้นที่ไม่ตัดครบครั้งนี้ (ไว้บอกช่าง/ผู้ใช้) */
export function partPickSkipped(g: Pick<Generated, "parts">, pick: PartPick | null | undefined): { code: PartCode; th: string; en: string; take: number; of: number }[] {
  const c = cleanPartPick(g, pick);
  return g.parts.filter((p) => p.code in c && c[p.code] < p.perSet).map((p) => ({ code: p.code, th: p.th, en: p.en, take: c[p.code], of: p.perSet }));
}

// ─── ร่องว่าง / ย้ายแผ่นกั้น ───
export function nearestFreeSlot(target: number, slots: number[], taken: number[]): number | null {
  const tk = new Set(taken.map((v) => round(v, 2)));
  let best: number | null = null;
  for (const s of slots) {
    if (tk.has(round(s, 2))) continue;
    if (best == null || Math.abs(s - target) < Math.abs(best - target) - 1e-9) best = s;
  }
  return best;
}
/** หลังเปลี่ยนขนาด: แผ่นไหนไม่มีร่องแล้ว + ร่องว่างที่ใกล้สุดที่เสนอ (รอผู้ใช้ยืนยัน — ไม่ย้ายเอง) */
export function lostDividers(doc: BoxDoc): { index: number; from: number; suggest: number | null }[] {
  if (isKit(doc.templateId) || !doc.options.rails || !doc.options.dividers) return [];
  const s = computeSlots(doc.parameters).centersFromFront;
  const valid = new Set(s.map((v) => round(v, 2)));
  const pos = doc.options.dividerPositionsFromFront;
  const keep = pos.filter((v) => valid.has(round(v, 2)));
  const out: { index: number; from: number; suggest: number | null }[] = [];
  pos.forEach((v, i) => {
    if (valid.has(round(v, 2))) return;
    const sug = nearestFreeSlot(v, s, [...keep, ...out.map((x) => x.suggest ?? -1)]);
    out.push({ index: i, from: v, suggest: sug });
  });
  return out;
}

// ─── ตรวจเส้น (ก่อนส่งออก) ───
export type GeomIssue = { part: PartCode; th: string; en: string };
const samePt = (a: Pt, b: Pt, e = 1e-6) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e;
function segsIntersect(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}
function onSeg(p: Pt, a: Pt, b: Pt, e = 1e-6) {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  if (Math.abs(cross) > e * Math.hypot(b[0] - a[0], b[1] - a[1])) return false;
  return p[0] >= Math.min(a[0], b[0]) - e && p[0] <= Math.max(a[0], b[0]) + e && p[1] >= Math.min(a[1], b[1]) - e && p[1] <= Math.max(a[1], b[1]) + e;
}
export function checkGeometry(parts: Part[]): GeomIssue[] {
  const out: GeomIssue[] = [];
  for (const part of parts) {
    const pts = part.outline;
    const n = pts.length;
    if (n < 3) { out.push({ part: part.code, th: `${part.th}: เส้นตัดไม่ครบ`, en: `${part.en}: incomplete cut line` }); continue; }
    const segs: [Pt, Pt][] = pts.map((p, i) => [p, pts[(i + 1) % n]]);
    segs.forEach(([a, b]) => { if (samePt(a, b)) out.push({ part: part.code, th: `${part.th}: มีเส้นยาวศูนย์`, en: `${part.en}: zero-length segment` }); });
    const keys = new Set<string>();
    for (const [a, b] of segs) {
      const k = [a, b].map((q) => q.map((v) => v.toFixed(4)).join(",")).sort().join("|");
      if (keys.has(k)) out.push({ part: part.code, th: `${part.th}: มีเส้นซ้ำ`, en: `${part.en}: duplicate segment` });
      keys.add(k);
    }
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (segsIntersect(segs[i][0], segs[i][1], segs[j][0], segs[j][1])) { out.push({ part: part.code, th: `${part.th}: เส้นตัดตัดกันเอง`, en: `${part.en}: self-intersecting cut` }); i = n; break; }
    }
    for (const c of part.creases) {
      if (samePt(c.a, c.b)) out.push({ part: part.code, th: `${part.th}: รอยพับยาวศูนย์`, en: `${part.en}: zero-length crease` });
      const mid: Pt = [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2];
      if (segs.some(([a, b]) => onSeg(c.a, a, b) && onSeg(c.b, a, b) && onSeg(mid, a, b)))
        out.push({ part: part.code, th: `${part.th}: เส้นมีดทับรอยพับ (${c.id})`, en: `${part.en}: cut overlaps crease (${c.id})` });
    }
    const ob = polyBounds(pts);
    for (const hole of part.holes ?? []) {
      const hb = polyBounds(hole);
      if (hole.length < 3 || hb.w <= 0 || hb.h <= 0) out.push({ part: part.code, th: `${part.th}: ช่องเจาะไม่ครบ`, en: `${part.en}: incomplete hole` });
      else if (hb.minX <= ob.minX || hb.minY <= ob.minY || hb.maxX >= ob.maxX || hb.maxY >= ob.maxY) out.push({ part: part.code, th: `${part.th}: ช่องเจาะทะลุขอบชิ้น`, en: `${part.en}: hole runs past the edge` });
    }
  }
  return out;
}

export function polyBounds(pts: Pt[]): { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

// ─── การพับ (fold graph) ───
export type PhaseKey = "walls" | "flaps" | "sides" | "extras" | "dividers" | "top" | "assemble" | (string & {});
export const PHASES: { key: PhaseKey; from: number; to: number; th: string; en: string }[] = [
  { key: "walls", from: 0, to: 30, th: "ยกหน้าและหลัง", en: "Raise front and back" },
  { key: "flaps", from: 30, to: 50, th: "พับปีกเข้า", en: "Fold flaps in" },
  { key: "sides", from: 50, to: 75, th: "ยกผนังข้างประกบปีก", en: "Raise sides over flaps" },
  { key: "extras", from: 75, to: 90, th: "วางตัวเสริมและราง", en: "Place reinforcements and rails" },
  { key: "dividers", from: 90, to: 100, th: "เสียบแผ่นกั้น", en: "Insert dividers" },
];
/** ช่วงพับจริงของงานนี้ — ขั้นที่ไม่มีชิ้น (ปิดชิ้นเสริม/ราง/แผ่นกั้น) ถูกข้าม แล้วยืดขั้นที่เหลือเต็ม 0–100% */
export function foldPhases(o: BoxOptions) {
  const has: Partial<Record<PhaseKey, boolean>> = {
    walls: true, flaps: true, sides: true,
    extras: o.rails || o.reinforcements.length > 0,
    dividers: o.rails && o.dividers && o.dividerPositionsFromFront.length > 0,
  };
  const keep = PHASES.filter((ph) => has[ph.key]);
  const total = keep.reduce((s, ph) => s + (ph.to - ph.from), 0);
  let at = 0;
  return keep.map((ph) => { const len = ((ph.to - ph.from) / total) * 100; const r = { ...ph, from: at, to: at + len }; at += len; return r; });
}
/** ความคืบหน้า 0..1 ของขั้นหนึ่ง ที่ระดับพับ pct (0–100) — คำนวณจาก slider ตรง ๆ ทุกเฟรม ไม่สะสม */
export function phaseT(phases: ReturnType<typeof foldPhases>, key: PhaseKey, pct: number): number {
  const ph = phases.find((x) => x.key === key);
  if (!ph) return 1;
  if (pct <= ph.from) return 0;
  if (pct >= ph.to) return 1;
  return (pct - ph.from) / (ph.to - ph.from);
}
export function currentPhase(phases: ReturnType<typeof foldPhases>, pct: number) {
  return phases.find((ph) => pct < ph.to) ?? phases[phases.length - 1];
}

// เมทริกซ์ 4×4 แบบเรียงคอลัมน์ (column-major เหมือน three.js — ส่งเข้า Matrix4.fromArray ได้ตรง)
export type Mat4 = number[];
export const I4 = (): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mul4(a: Mat4, b: Mat4): Mat4 {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
    o[c * 4 + r] = s;
  }
  return o;
}
export const tr4 = (x: number, y: number, z: number): Mat4 => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const rotX4 = (a: number): Mat4 => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
export const rotZ4 = (a: number): Mat4 => { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
export function apply4(m: Mat4, v: [number, number, number]): [number, number, number] {
  return [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]];
}
const about = (pivot: [number, number, number], rot: Mat4) => mul4(tr4(...pivot), mul4(rot, tr4(-pivot[0], -pivot[1], -pivot[2])));

export type FoldNode = { id: string; parent: string | null; hinge: [Pt, Pt] | null; order: number };
/** กราฟการพับ: ฐานไม่เคลื่อน · หน้า/หลัง/ข้าง = ลูกของฐาน · ปีกกาว = ลูกของผนังหน้าและหลัง */
export function buildFoldGraph(body: Part): FoldNode[] {
  const order: Record<string, number> = { base: 0, back: 1, front: 1, flapBL: 2, flapBR: 2, flapFL: 2, flapFR: 2, left: 3, right: 3 };
  return body.panels.map((pn) => {
    const c = body.creases.find((x) => x.panels[1] === pn.id);
    return { id: pn.id, parent: pn.parent ?? null, hinge: c ? [c.a, c.b] : null, order: order[pn.id] ?? 9 };
  });
}

/** แปลงพิกัดกระดาษ → พิกัด 3D ตอนแผ่นราบ */
export const flat3 = (g: BodyGeo, [x, y]: Pt): [number, number, number] => [x - g.cx, 0, y - g.cy];

export type FoldAngles = { walls: number; flaps: number; sides: number };
export function foldAngles(o: BoxOptions, pct: number): FoldAngles & { extras: number; dividers: number } {
  const ph = foldPhases(o);
  const q = Math.PI / 2;
  return { walls: phaseT(ph, "walls", pct) * q, flaps: phaseT(ph, "flaps", pct) * q, sides: phaseT(ph, "sides", pct) * q, extras: phaseT(ph, "extras", pct), dividers: phaseT(ph, "dividers", pct) };
}

/** เมทริกซ์ของแต่ละแผงตัวกล่องที่ระดับพับ — แผงหมุนรอบขอบร่วมกับแผงแม่ · ปีกหลบความหนา t เข้าด้านใน */
export function bodyMatrices(p: BoxParams, a: FoldAngles): Record<string, Mat4> {
  return trayMatrices(bodyGeo(p), p.t, a);
}
/** เมทริกซ์แผงถาด (ฐาน + ผนัง 4 + ปีก 4) จากกรอบฐาน g — ใช้ร่วมทรงลาด ถาด ฝา ลิ้นชัก */
export function trayMatrices(g: BodyGeo, t: number, a: FoldAngles): Record<string, Mat4> {
  const p = { t };
  const X0 = g.x0 - g.cx, X1 = g.x1 - g.cx, Z0 = g.y0 - g.cy, Z1 = g.y1 - g.cy;
  const base = I4();
  const back = about([0, 0, Z0], rotX4(a.walls));
  const front = about([0, 0, Z1], rotX4(-a.walls));
  const left = about([X0, 0, 0], rotZ4(-a.sides));
  const right = about([X1, 0, 0], rotZ4(a.sides));
  const sh = p.t * Math.sin(a.flaps);
  const flapL = mul4(tr4(sh, 0, 0), about([X0, 0, 0], rotZ4(-a.flaps)));
  const flapR = mul4(tr4(-sh, 0, 0), about([X1, 0, 0], rotZ4(a.flaps)));
  return {
    base, back, front, left, right,
    flapBL: mul4(back, flapL), flapBR: mul4(back, flapR),
    flapFL: mul4(front, flapL), flapFR: mul4(front, flapR),
  };
}

/** ตำแหน่ง 3D ของจุดบนแผงหนึ่ง (ไว้เทสต์/คำนวณการชน) */
export function foldPoint(doc: BoxDoc, panel: string, pt: Pt, pct: number): [number, number, number] {
  const p = doc.parameters;
  const m = bodyMatrices(p, foldAngles(doc.options, pct))[panel];
  return apply4(m, flat3(bodyGeo(p), pt));
}

/** เมทริกซ์วางชิ้นอื่น (local: u = แกนยาวชิ้น · y = ความหนา · v = แกนสูงชิ้น จากขอบบน) → โลก 3D ที่พับเสร็จ */
export function placeMatrices(doc: BoxDoc, g: Generated, pct: number, explode = 0): { code: PartCode; index: number; m: Mat4; opacity: number }[] {
  const p = doc.parameters, o = doc.options;
  const geo = g.geo;
  const X0 = geo.x0 - geo.cx, X1 = geo.x1 - geo.cx, Z0 = geo.y0 - geo.cy, Z1 = geo.y1 - geo.cy;
  const A = foldAngles(o, pct);
  const out: { code: PartCode; index: number; m: Mat4; opacity: number }[] = [];
  const lift = (e: number) => (1 - e) * (p.H * 1.2);   // เลื่อนลงจากด้านบนตอนวาง
  const col = (u: [number, number, number], y: [number, number, number], v: [number, number, number], t: [number, number, number]): Mat4 => [...u, 0, ...y, 0, ...v, 0, ...t, 1];
  const ex = explode;
  if (o.rails && g.slots) {
    const e = A.extras;
    const zf = Z1 - p.M;
    for (let k = 0; k < o.railLayersPerSide; k++) {
      const yTop = p.t + p.railH + lift(e) + ex * 0.6;
      out.push({ code: "rail", index: k, opacity: e > 0 ? 1 : 0, m: col([0, 0, -1], [1, 0, 0], [0, -1, 0], [X0 + p.t + k * p.t + ex * 0.4 * (k + 1), yTop, zf]) });
      out.push({ code: "rail", index: o.railLayersPerSide + k, opacity: e > 0 ? 1 : 0, m: col([0, 0, -1], [-1, 0, 0], [0, -1, 0], [X1 - p.t - k * p.t - ex * 0.4 * (k + 1), yTop, zf]) });
    }
    if (o.dividers && g.divider) {
      const e2 = A.dividers;
      o.dividerPositionsFromFront.forEach((s, i) => {
        out.push({ code: "divider", index: i, opacity: e2 > 0 ? 1 : 0,
          m: col([1, 0, 0], [0, 0, 1], [0, -1, 0], [-g.divider!.width / 2, p.t + p.dividerH + lift(e2) + ex * 1.2, Z1 - s - p.dividerT / 2]) });
      });
    }
  }
  const e = A.extras;
  const rs = reinforcementSizes(p);
  const vis = (on: boolean) => (on && e > 0 ? 1 : 0);
  if (o.reinforcements.includes("A")) out.push({ code: "A", index: 0, opacity: vis(true), m: col([1, 0, 0], [0, -1, 0], [0, 0, 1], [-rs.A.w / 2, -(1 - e) * p.H * 0.6 - ex * 0.8, -rs.A.h / 2]) });
  if (o.reinforcements.includes("C")) {
    const top = p.allowC / 2 + rs.C.h;
    const drop = (1 - e) * p.H * 0.8;
    out.push({ code: "C", index: 0, opacity: vis(true), m: col([0, 0, 1], [-1, 0, 0], [0, -1, 0], [X0 - ex * 0.8 - drop * 0.4, top, Z0 + p.allowC / 2]) });
    out.push({ code: "C", index: 1, opacity: vis(true), m: col([0, 0, 1], [1, 0, 0], [0, -1, 0], [X1 + ex * 0.8 + drop * 0.4, top, Z0 + p.allowC / 2]) });
  }
  return out;
}

/** ชิ้น B (ครอบขอบหน้า) 3 แผง: ขานอก · สัน · ขาใน — พับรอบ 2 แกน (ขาหมุนลงรอบขอบสัน) · local u กว้าง · y หนา · v ตามแผ่น */
export function bMatrices(doc: BoxDoc, pct: number, explode = 0): { out: Mat4; ridge: Mat4; inner: Mat4; opacity: number } {
  const p = doc.parameters;
  const g = bodyGeo(p);
  const Z1 = g.y1 - g.cy;
  const rs = reinforcementSizes(p).B;
  const e = foldAngles(doc.options, pct).extras;
  const yTop = p.F + (1 - e) * p.H * 0.6 + explode;
  const zFront = Z1 + p.t;
  const base: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, -rs.w / 2, yTop, zFront + rs.leg, 1];
  const a = e * (Math.PI / 2);
  return {
    ridge: base,
    out: mul4(about([0, yTop, zFront], rotX4(a)), base),
    inner: mul4(about([0, yTop, zFront - rs.ridge], rotX4(-a)), base),
    opacity: e > 0 ? 1 : 0,
  };
}

/* ───────────── แบบชุดใหม่ (เจ้าของเลือก 2026-12-20): ฝาครอบ + หน้าต่าง · ลิ้นชัก · ถาดช่องตาราง ─────────────
 *   ใช้สูตรถาดตัวเดียว (trayPart) ประกอบเป็นตัวกล่อง ฝา ลิ้นชัก · ปลอกลิ้นชักมีสูตรของตัวเอง (sleevePart)
 *   ขนาดฐาน W/D/H = กึ่งกลางรอยพับของตัวกล่อง/ปลอก · ฝาและลิ้นชักคำนวณจากความหนา t + ค่าเผื่อ (ไม่ต้องกรอกเอง)
 *   ฝา: กว้างใน = กว้างนอกตัวกล่อง + หลวม → W + 2t + หลวม · ลิ้นชัก: เล็กกว่าช่องในปลอกด้านละ "เผื่อสไลด์"
 *   ถาดช่องตาราง: แผ่นกั้นแนวยาวบากร่องจากบน · แนวขวางบากร่องจากล่าง · ลึกครึ่งความสูงทั้งคู่ → สอดกันพอดีความสูงเดียว
 */
export const FILM_MATERIAL = { th: "แผ่นใส PET 0.3 มม.", en: "Clear PET 0.3 mm", thickness: 0.3 };
export const MIN_CELL = 10;

export type Rect = { x0: number; y0: number; x1: number; y1: number };
export const rectPts = (r: Rect): Pt[] => [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];

/** กรอบฐานของถาด (พิกัดกระดาษ): ผนังซ้ายกว้าง h · ผนังหลังสูง h อยู่บน */
export function trayGeo(W: number, D: number, h: number): BodyGeo {
  return { x0: h, x1: h + W, y0: h, y1: h + D, cx: h + W / 2, cy: h + D / 2 };
}
/** กรอบฐานของปลอกลิ้นชัก: หลังคา (สูง D) อยู่บนสุด → ผนังหลัง (สูง H) → ฐาน */
export function sleeveGeo(p: BoxParams): BodyGeo {
  return { x0: p.H, x1: p.H + p.W, y0: p.D + p.H, y1: 2 * p.D + p.H, cx: p.H + p.W / 2, cy: p.D + p.H + p.D / 2 };
}
/** ฝา: ใหญ่กว่าตัวกล่องเท่าความหนา 2 ชั้น + หลวม · ลึก lidH */
export function lidSize(p: BoxParams) {
  const W = round(p.W + 2 * p.t + p.lidClear, 3), D = round(p.D + 2 * p.t + p.lidClear, 3);
  return { W, D, h: p.lidH, innerW: round(W - p.t, 3), innerD: round(D - p.t, 3) };
}
/** ลิ้นชัก: ช่องในปลอก (กว้างหักผนัง + ปีกหลังคา · สูงหักฐาน/หลังคา · ลึกหักผนังหลัง) แล้วหักเผื่อสไลด์ */
export function drawerSize(p: BoxParams) {
  const c = p.slideClear;
  const clearW = round(p.W - 3 * p.t, 3), clearH = round(p.H - p.t, 3), clearD = round(p.D - p.t / 2, 3);
  const W = round(p.W - 4 * p.t - 2 * c, 3), H = round(p.H - 1.5 * p.t - c, 3), D = round(p.D - 1.5 * p.t - c, 3);
  return { W, H, D, outerW: round(W + p.t, 3), outerH: round(H + p.t / 2, 3), outerD: round(D + p.t, 3), clearW, clearH, clearD };
}
/** ช่องหน้าต่างในผนังหน้าของถาด (กระดาษ) — y1 ของถาด = รอยพับฐาน = ขอบล่างเมื่อตั้ง */
export function windowRect(W: number, D: number, h: number, p: BoxParams): Rect {
  const g = trayGeo(W, D, h);
  return { x0: round(g.x0 + p.winSide, 4), x1: round(g.x1 - p.winSide, 4), y0: round(g.y1 + p.winBottom, 4), y1: round(g.y1 + h - p.winTop, 4) };
}
/** แผ่นใส = ช่องหน้าต่าง + ขอบทาบกาวรอบด้าน (พิกัดเดียวกับผนังหน้า) */
export function filmRect(win: Rect, ov: number): Rect {
  return { x0: win.x0 - ov, y0: win.y0 - ov, x1: win.x1 + ov, y1: win.y1 + ov };
}
/** รูร้อยสายผ้า 2 รู (บน-ล่าง) กลางผนังหน้า ในช่วงขอบล่างของหน้าต่าง */
export function strapSlots(W: number, D: number, h: number, p: BoxParams): Rect[] {
  const g = trayGeo(W, D, h);
  const cx = (g.x0 + g.x1) / 2, cy = g.y1 + p.winBottom / 2;
  return [-1, 1].map((s) => {
    const y = cy + (s * p.strapGap) / 2;
    return { x0: round(cx - p.strapW / 2, 4), x1: round(cx + p.strapW / 2, 4), y0: round(y - p.strapH / 2, 4), y1: round(y + p.strapH / 2, 4) };
  });
}

/** ถาด (ฐาน + ผนัง 4 + ปีกกาว 4 บนผนังหน้า/หลัง) ผนังตรงสูง h · frontHoles = ช่องเจาะในผนังหน้า */
export function trayPart(code: PartCode, th: string, en: string, W: number, D: number, h: number, p: BoxParams, frontHoles: Pt[][] = [], note?: string): Part {
  const { G, r } = p;
  const { x0, x1, y0, y1 } = trayGeo(W, D, h);
  const flapBL: Pt[] = [[x0, r], [x0 - G, 2 * r], [x0 - G, y0 - r], [x0, y0]];
  const flapBR: Pt[] = [[x1, r], [x1 + G, 2 * r], [x1 + G, y0 - r], [x1, y0]];
  const flapFL: Pt[] = [[x0, y1], [x0 - G, y1 + r], [x0 - G, y1 + h - 2 * r], [x0, y1 + h - r]];
  const flapFR: Pt[] = [[x1, y1], [x1 + G, y1 + r], [x1 + G, y1 + h - 2 * r], [x1, y1 + h - r]];
  const outline: Pt[] = [
    [x0, 0], [x1, 0], [x1, r], [x1 + G, 2 * r], [x1 + G, y0 - r], [x1, y0],
    [x1 + h, y0], [x1 + h, y1], [x1, y1],
    [x1 + G, y1 + r], [x1 + G, y1 + h - 2 * r], [x1, y1 + h - r], [x1, y1 + h],
    [x0, y1 + h], [x0, y1 + h - r], [x0 - G, y1 + h - 2 * r], [x0 - G, y1 + r], [x0, y1],
    [0, y1], [0, y0], [x0, y0],
    [x0 - G, y0 - r], [x0 - G, 2 * r], [x0, r],
  ];
  const panels: Panel[] = [
    { id: "base", th: "ฐาน", en: "Base", poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] },
    { id: "back", th: "ผนังหลัง", en: "Back wall", poly: [[x0, 0], [x1, 0], [x1, y0], [x0, y0]], parent: "base" },
    { id: "front", th: "ผนังหน้า", en: "Front wall", poly: [[x0, y1], [x1, y1], [x1, y1 + h], [x0, y1 + h]], parent: "base", holes: frontHoles.length ? frontHoles : undefined },
    { id: "left", th: "ผนังซ้าย", en: "Left wall", poly: [[x0, y0], [0, y0], [0, y1], [x0, y1]], parent: "base" },
    { id: "right", th: "ผนังขวา", en: "Right wall", poly: [[x1, y0], [x1 + h, y0], [x1 + h, y1], [x1, y1]], parent: "base" },
    { id: "flapBL", th: "ปีกหลังซ้าย", en: "Back-left flap", poly: flapBL, parent: "back" },
    { id: "flapBR", th: "ปีกหลังขวา", en: "Back-right flap", poly: flapBR, parent: "back" },
    { id: "flapFL", th: "ปีกหน้าซ้าย", en: "Front-left flap", poly: flapFL, parent: "front" },
    { id: "flapFR", th: "ปีกหน้าขวา", en: "Front-right flap", poly: flapFR, parent: "front" },
  ];
  const creases: Crease[] = [
    { id: "c-back", a: [x0, y0], b: [x1, y0], panels: ["base", "back"] },
    { id: "c-front", a: [x0, y1], b: [x1, y1], panels: ["base", "front"] },
    { id: "c-left", a: [x0, y0], b: [x0, y1], panels: ["base", "left"] },
    { id: "c-right", a: [x1, y0], b: [x1, y1], panels: ["base", "right"] },
    { id: "c-flapBL", a: [x0, r], b: [x0, y0], panels: ["back", "flapBL"] },
    { id: "c-flapBR", a: [x1, r], b: [x1, y0], panels: ["back", "flapBR"] },
    { id: "c-flapFL", a: [x0, y1], b: [x0, y1 + h - r], panels: ["front", "flapFL"] },
    { id: "c-flapFR", a: [x1, y1], b: [x1, y1 + h - r], panels: ["front", "flapFR"] },
  ];
  return {
    code, th, en, outline, holes: frontHoles.length ? frontHoles : undefined, creases, glue: [flapBL, flapBR, flapFL, flapFR], panels,
    w: round(W + 2 * h, 3), h: round(D + 2 * h, 3), perSet: 1, flute: { th: "ตามความลึก", en: "Along depth" }, note,
  };
}

/** ปลอกลิ้นชัก (เปิดหน้า): หลังคา + ผนังหลัง + ฐาน + ผนังข้าง 2 · ปีกกาวที่ผนังหลังและหลังคา (ปีกหลังคาเว้นช่วงปีกหลัง กันชนกัน) */
function sleevePart(p: BoxParams): Part {
  const { W, D, H, G, r } = p;
  const { x0, x1, y0, y1 } = sleeveGeo(p);
  const yt = D, a = r, b = yt - G - 2 * r;
  const flapTL: Pt[] = [[x0, a], [x0 - G, a + r], [x0 - G, b - r], [x0, b]];
  const flapTR: Pt[] = [[x1, a], [x1 + G, a + r], [x1 + G, b - r], [x1, b]];
  const flapBL: Pt[] = [[x0, yt + r], [x0 - G, yt + 2 * r], [x0 - G, y0 - r], [x0, y0]];
  const flapBR: Pt[] = [[x1, yt + r], [x1 + G, yt + 2 * r], [x1 + G, y0 - r], [x1, y0]];
  const outline: Pt[] = [
    [x0, 0], [x1, 0], [x1, a], [x1 + G, a + r], [x1 + G, b - r], [x1, b],
    [x1, yt + r], [x1 + G, yt + 2 * r], [x1 + G, y0 - r], [x1, y0],
    [x1 + H, y0], [x1 + H, y1], [x1, y1], [x0, y1], [0, y1], [0, y0], [x0, y0],
    [x0 - G, y0 - r], [x0 - G, yt + 2 * r], [x0, yt + r],
    [x0, b], [x0 - G, b - r], [x0 - G, a + r], [x0, a],
  ];
  const panels: Panel[] = [
    { id: "base", th: "ฐานปลอก", en: "Sleeve base", poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] },
    { id: "back", th: "ผนังหลัง", en: "Back wall", poly: [[x0, yt], [x1, yt], [x1, y0], [x0, y0]], parent: "base" },
    { id: "top", th: "หลังคา", en: "Top", poly: [[x0, 0], [x1, 0], [x1, yt], [x0, yt]], parent: "back" },
    { id: "left", th: "ผนังซ้าย", en: "Left wall", poly: [[x0, y0], [0, y0], [0, y1], [x0, y1]], parent: "base" },
    { id: "right", th: "ผนังขวา", en: "Right wall", poly: [[x1, y0], [x1 + H, y0], [x1 + H, y1], [x1, y1]], parent: "base" },
    { id: "flapBL", th: "ปีกหลังซ้าย", en: "Back-left flap", poly: flapBL, parent: "back" },
    { id: "flapBR", th: "ปีกหลังขวา", en: "Back-right flap", poly: flapBR, parent: "back" },
    { id: "flapTL", th: "ปีกหลังคาซ้าย", en: "Top-left flap", poly: flapTL, parent: "top" },
    { id: "flapTR", th: "ปีกหลังคาขวา", en: "Top-right flap", poly: flapTR, parent: "top" },
  ];
  const creases: Crease[] = [
    { id: "c-back", a: [x0, y0], b: [x1, y0], panels: ["base", "back"] },
    { id: "c-top", a: [x0, yt], b: [x1, yt], panels: ["back", "top"] },
    { id: "c-left", a: [x0, y0], b: [x0, y1], panels: ["base", "left"] },
    { id: "c-right", a: [x1, y0], b: [x1, y1], panels: ["base", "right"] },
    { id: "c-flapBL", a: [x0, yt + r], b: [x0, y0], panels: ["back", "flapBL"] },
    { id: "c-flapBR", a: [x1, yt + r], b: [x1, y0], panels: ["back", "flapBR"] },
    { id: "c-flapTL", a: [x0, a], b: [x0, b], panels: ["top", "flapTL"] },
    { id: "c-flapTR", a: [x1, a], b: [x1, b], panels: ["top", "flapTR"] },
  ];
  return {
    code: "body", th: "ปลอกนอก", en: "Outer sleeve", outline, creases, glue: [flapBL, flapBR, flapTL, flapTR], panels,
    w: round(W + 2 * H, 3), h: round(2 * D + H, 3), perSet: 1, flute: { th: "ตามความลึก", en: "Along depth" }, note: "ด้านหน้าเปิด ไว้สอดลิ้นชัก",
  };
}

function filmPart(fr: Rect, ov: number): Part {
  const w = round(fr.x1 - fr.x0, 3), h = round(fr.y1 - fr.y0, 3);
  const poly: Pt[] = [[0, 0], [w, 0], [w, h], [0, h]];
  return {
    code: "film", th: "แผ่นใส (หน้าต่าง)", en: "Clear film (window)", outline: poly, creases: [], glue: [],
    panels: [{ id: "film", th: "แผ่นใส", en: "Film", poly }], w, h, perSet: 1, material: FILM_MATERIAL,
    flute: { th: "-", en: "-" }, note: `ทาบกาวด้านในผนังหน้า ขอบละ ${round(ov, 2)} มม. · ตัดจากแผ่นใส ไม่อยู่ในไฟล์มีดรวม`,
  };
}

/** ช่องว่างภายในถาดช่องตาราง (กว้าง · ลึก) */
export const gridInner = (p: BoxParams) => ({ W: round(p.W - p.t, 3), D: round(p.D - p.t, 3) });
/** ความกว้างแต่ละช่องจากศูนย์แผ่นกั้น (ช่องสุดท้ายรับส่วนที่เหลือ) */
export function cellSizes(inner: number, centers: number[], dt: number): number[] {
  const out: number[] = [];
  let prev = 0;
  centers.forEach((c, i) => { out.push(round(c - dt / 2 - prev, 2)); prev = c + dt / 2; void i; });
  out.push(round(inner - prev, 2));
  return out;
}
/** ตั้งความกว้างช่อง i → ขยับศูนย์แผ่นกั้นถัดไปทั้งชุด (ช่องอื่นคงขนาด ช่องสุดท้ายรับส่วนต่าง) */
export function setCellSize(centers: number[], i: number, width: number, dt: number): number[] {
  const cells = cellSizes(Infinity, centers, dt);
  if (i >= centers.length) return centers;
  const delta = width - cells[i];
  return centers.map((c, j) => (j >= i ? round(c + delta, 2) : c));
}

/** แผ่นกั้นไขว้: slotsFrom = ด้านที่บาก · centers = ศูนย์ร่องตามแนวยาวของแผ่น */
function gridDividerPart(code: "divLong" | "divCross", th: string, en: string, L: number, h: number, centers: number[], sw: number, slotsFrom: "top" | "bottom", count: number, note: string): Part {
  const hh = round(h / 2, 4);
  const cs = [...centers].sort((a, b) => a - b);
  const pts: Pt[] = [[0, 0]];
  if (slotsFrom === "top") for (const c of cs) { const a = round(c - sw / 2, 4), b = round(c + sw / 2, 4); pts.push([a, 0], [a, hh], [b, hh], [b, 0]); }
  pts.push([L, 0], [L, h]);
  if (slotsFrom === "bottom") for (const c of [...cs].reverse()) { const a = round(c - sw / 2, 4), b = round(c + sw / 2, 4); pts.push([b, h], [b, hh], [a, hh], [a, h]); }
  pts.push([0, h]);
  return {
    code, th, en, outline: pts, creases: [], glue: [], panels: [{ id: code, th, en, poly: [[0, 0], [L, 0], [L, h], [0, h]] }],
    w: round(L, 3), h: round(h, 3), perSet: count, flute: { th: "แนวตั้ง", en: "Vertical" }, note,
  };
}

/** ข้อมูลร่องไขว้ของถาดช่องตาราง (ใช้ทั้งสร้างชิ้น · ผัง · เทสต์) */
export function gridSlots(p: BoxParams, o: BoxOptions) {
  const inner = gridInner(p);
  const sw = round(p.dividerT + p.slotExtra, 4);
  const h = p.gridDivH;
  const longLen = round(inner.D - p.clearance, 3), crossLen = round(inner.W - p.clearance, 3);
  return {
    inner, sw, h, longLen, crossLen,
    /** ศูนย์ร่องบนแผ่นแนวยาว (วัดจากปลายหน้า) = ตำแหน่งแผ่นแนวขวาง */
    longSlots: o.gridZ.map((z) => round(z - p.clearance / 2, 4)),
    /** ศูนย์ร่องบนแผ่นแนวขวาง (วัดจากปลายซ้าย) = ตำแหน่งแผ่นแนวยาว */
    crossSlots: o.gridX.map((x) => round(x - p.clearance / 2, 4)),
  };
}

/** สร้างชิ้นของแบบชุด A/B/D (lid-box / drawer-box / grid-tray) */
export function generateKit(doc: BoxDoc): Generated {
  const p = doc.parameters, o = doc.options, id = doc.templateId;
  const parts: Part[] = [];
  let body: Part, geo: BodyGeo, envelope: [number, number, number], inner: [number, number];
  if (id === "drawer-box") {
    body = sleevePart(p); geo = sleeveGeo(p);
    const ds = drawerSize(p);
    const win = windowRect(ds.W, ds.D, ds.H, p);
    const holes: Pt[][] = [];
    if (o.window) holes.push(rectPts(win));
    if (o.pullHoles) holes.push(...strapSlots(ds.W, ds.D, ds.H, p).map(rectPts));
    parts.push(body, trayPart("drawer", "ลิ้นชัก", "Drawer", ds.W, ds.D, ds.H, p, holes, `เล็กกว่าช่องในปลอก ${round(p.slideClear, 2)} มม./ด้าน${o.pullHoles ? " · 2 รูร้อยสายผ้า" : ""}`));
    if (o.window && o.film) parts.push(filmPart(filmRect(win, p.filmOverlap), p.filmOverlap));
    envelope = [p.W + p.t, p.D + p.t / 2, p.H + p.t];
    inner = [ds.W - p.t, ds.D - p.t];
  } else {
    const win = windowRect(p.W, p.D, p.H, p);
    const winOn = id === "lid-box" && o.window;
    body = trayPart("body", "ตัวกล่อง", "Box body", p.W, p.D, p.H, p, winOn ? [rectPts(win)] : []);
    geo = trayGeo(p.W, p.D, p.H);
    parts.push(body);
    const hasLid = id === "lid-box" || o.lid;
    const ls = lidSize(p);
    if (hasLid) parts.push(trayPart("lid", "ฝาครอบ", "Lid", ls.W, ls.D, p.lidH, p, [], `สวมจากบน หลวมรอบกล่อง ${round(p.lidClear, 2)} มม.`));
    if (winOn && o.film) parts.push(filmPart(filmRect(win, p.filmOverlap), p.filmOverlap));
    if (id === "grid-tray") {
      const s = gridSlots(p, o);
      if (o.gridX.length) parts.push(gridDividerPart("divLong", "แผ่นกั้นแนวยาว (หน้า→หลัง)", "Long divider (front→back)", s.longLen, s.h, s.longSlots, s.sw, "top", o.gridX.length, `ร่องจากบน ${s.longSlots.length} ร่อง ลึก ${round(s.h / 2, 2)} กว้าง ${s.sw}`));
      if (o.gridZ.length) parts.push(gridDividerPart("divCross", "แผ่นกั้นแนวขวาง (ซ้าย→ขวา)", "Cross divider (left→right)", s.crossLen, s.h, s.crossSlots, s.sw, "bottom", o.gridZ.length, `ร่องจากล่าง ${s.crossSlots.length} ร่อง ลึก ${round(s.h / 2, 2)} กว้าง ${s.sw}`));
    }
    envelope = hasLid ? [ls.W + p.t, ls.D + p.t, p.H + 1.5 * p.t] : [p.W + p.t, p.D + p.t, p.H + p.t / 2];
    inner = [p.W - p.t, p.D - p.t];
  }
  return {
    parts, body, geo, slots: null, divider: null,
    envelope: envelope.map((v) => round(v, 2)) as [number, number, number],
    inner: inner.map((v) => round(v, 2)) as [number, number],
    piecesPerSet: parts.reduce((s, x) => s + x.perSet, 0),
  };
}

/** ตรวจแบบชุด A/B/D */
export function validateKit(doc: BoxDoc): Issue[] {
  const p = doc.parameters, o = doc.options, id = doc.templateId;
  const out: Issue[] = [];
  const err = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "error", field, th, en, part });
  const warn = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "warning", field, th, en, part });
  if (p.t * 4 >= p.W) err("t", "กระดาษหนาเกินไปเมื่อเทียบกับความกว้าง", "Board is too thick for this width");
  if (2 * p.G >= p.D) err("G", `ปีกกาวสองฝั่งชนกัน: 2G (${2 * p.G}) ต้องน้อยกว่า D (${p.D})`, `Glue flaps collide: 2G (${2 * p.G}) must be less than D (${p.D})`);
  if (3 * p.r >= p.H) err("r", `ระยะหลบปลายปีก r ต้องน้อยกว่า H/3 (${round(p.H / 3, 2)})`, `Flap relief r must be less than H/3 (${round(p.H / 3, 2)})`);
  const hasLid = id === "lid-box" || (id === "grid-tray" && o.lid);
  if (hasLid) {
    if (p.lidH > p.H) err("lidH", `ฝาลึก ${p.lidH} เกินความสูงกล่อง ${p.H}`, `Lid depth ${p.lidH} is more than the box height ${p.H}`, "lid");
    if (3 * p.r >= p.lidH) err("lidH", `ฝาตื้นเกินไปสำหรับปีกกาว (ต้องมากกว่า ${round(3 * p.r, 2)} มม.)`, `Lid is too shallow for its glue flaps (> ${round(3 * p.r, 2)} mm)`, "lid");
    if (p.lidClear < 0.5) warn("lidClear", `ฝาหลวมแค่ ${p.lidClear} มม. — อาจสวมไม่ลง`, `Lid clearance ${p.lidClear} mm — may not fit`, "lid");
    else if (p.lidClear > 4) warn("lidClear", `ฝาหลวม ${p.lidClear} มม. — อาจโยก`, `Lid clearance ${p.lidClear} mm — may wobble`, "lid");
  }
  const ds = drawerSize(p);
  const winOn = (id === "lid-box" || id === "drawer-box") && o.window;
  if (winOn) {
    const fw = id === "drawer-box" ? ds.W : p.W, fh = id === "drawer-box" ? ds.H : p.H;
    const ww = fw - 2 * p.winSide, wh = fh - p.winTop - p.winBottom;
    if (ww < 10) err("winSide", `หน้าต่างแคบเกินไป (${round(ww, 1)} มม.) — ลดขอบซ้าย/ขวา`, `Window is too narrow (${round(ww, 1)} mm) — reduce the side margin`);
    if (wh < 10) err("winTop", `หน้าต่างเตี้ยเกินไป (${round(wh, 1)} มม.) — ลดขอบบน/ล่าง`, `Window is too short (${round(wh, 1)} mm) — reduce top/bottom margins`);
    if (o.film && p.filmOverlap >= Math.min(p.winSide, p.winTop, p.winBottom)) err("filmOverlap", `แผ่นใสเผื่อขอบ ${p.filmOverlap} มม. ล้นผนังหน้า — ต้องน้อยกว่าขอบหน้าต่างที่แคบสุด (${Math.min(p.winSide, p.winTop, p.winBottom)} มม.)`, `Film overlap ${p.filmOverlap} mm runs past the front wall`, "film");
    if (id === "lid-box" && p.winTop < p.lidH) warn("winTop", `ฝาลึก ${p.lidH} มม. บังหน้าต่างส่วนบน — ตั้งขอบหน้าต่างบนอย่างน้อย ${p.lidH} มม.`, `The ${p.lidH} mm lid covers the top of the window — set the top margin to at least ${p.lidH} mm`);
  }
  if (id === "drawer-box") {
    if (ds.W < 20 || ds.D < 20 || ds.H <= 3 * p.r) err("slideClear", `ลิ้นชักเล็กเกินไป (${round(ds.W, 1)} × ${round(ds.D, 1)} × ${round(ds.H, 1)}) — เพิ่มขนาดปลอก`, `Drawer is too small — enlarge the sleeve`, "drawer");
    if (2 * p.G >= ds.D) err("G", "ปีกกาวของลิ้นชักชนกัน — ลด G", "Drawer glue flaps collide — reduce G", "drawer");
    if (p.D <= p.G + 6 * p.r) err("G", `ปลอก: ปีกหลังคาไม่มีที่ — D ต้องมากกว่า G + 6r (${p.G + 6 * p.r})`, `Sleeve: no room for the top flaps — D must exceed G + 6r`);
    if (p.slideClear < 1) warn("slideClear", `เผื่อสไลด์ ${p.slideClear} มม. น้อยไป — ลิ้นชักอาจฝืด (แนะนำ 1.5–3 มม.)`, `Slide clearance ${p.slideClear} mm is tight — the drawer may stick (1.5–3 mm suggested)`, "drawer");
    else if (p.slideClear > 5) warn("slideClear", `เผื่อสไลด์ ${p.slideClear} มม. มากไป — ลิ้นชักจะหลวมโยก (แนะนำ 1.5–3 มม.)`, `Slide clearance ${p.slideClear} mm is loose — the drawer will wobble (1.5–3 mm suggested)`, "drawer");
    if (o.pullHoles) {
      if (p.strapGap + p.strapH + 2 * p.minWeb > p.winBottom) err("strapGap", `รูสายผ้า 2 รูไม่พอที่ใต้หน้าต่าง — ต้องการ ${round(p.strapGap + p.strapH + 2 * p.minWeb, 1)} มม. แต่ขอบล่างมี ${p.winBottom} มม.`, `Strap slots don't fit below the window`, "drawer");
      if (p.strapW + 2 * p.minWeb >= ds.W) err("strapW", "รูสายผ้ายาวเกินหน้าลิ้นชัก", "Strap slot is longer than the drawer front", "drawer");
      if (p.strapGap <= p.strapH + p.minWeb) err("strapGap", "รูสายผ้าบน-ล่างชิดกันเกินไป", "Strap slots are too close together", "drawer");
    }
  }
  if (id === "grid-tray") {
    const s = gridSlots(p, o);
    if (p.gridDivH > p.H) (o.lid ? err : warn)("gridDivH", `แผ่นกั้นสูง ${p.gridDivH} เกินผนัง ${p.H}${o.lid ? " — ฝาปิดไม่ลง" : ""}`, `Dividers (${p.gridDivH}) are taller than the walls (${p.H})${o.lid ? " — the lid won't close" : ""}`, "divLong");
    if (p.gridDivH < 10) err("gridDivH", "แผ่นกั้นเตี้ยเกินไป", "Dividers are too low", "divLong");
    if (p.slotExtra < 0) err("slotExtra", `ร่องแคบกว่าแผ่นกั้น: ร่อง ${s.sw} < แผ่น ${p.dividerT} มม.`, `Slot (${s.sw}) is narrower than the divider (${p.dividerT} mm)`, "divLong");
    if (o.gridX.length + o.gridZ.length === 0) warn("gridX", "ยังไม่มีแผ่นกั้น — เพิ่มจำนวนช่องที่ผังช่อง", "No dividers yet — add cells in the grid plan");
    for (const [key, list, innerLen, th, en] of [["gridX", o.gridX, s.inner.W, "แนวกว้าง", "across"], ["gridZ", o.gridZ, s.inner.D, "แนวลึก", "deep"]] as const) {
      const sorted = list.every((v, i) => i === 0 || v > list[i - 1]);
      if (!sorted) { err(key, `ตำแหน่งแผ่นกั้น${th}สลับกัน — เรียงจากน้อยไปมาก`, `Divider positions (${en}) are out of order`); continue; }
      cellSizes(innerLen, list, p.dividerT).forEach((w, i) => {
        if (w < MIN_CELL) err(key, `ช่องที่ ${i + 1} ${th} กว้างเหลือ ${round(w, 1)} มม. — แคบเกินไป (อย่างน้อย ${MIN_CELL})`, `Cell ${i + 1} (${en}) is only ${round(w, 1)} mm wide (min ${MIN_CELL})`);
      });
    }
  }
  return out;
}

// ─── พับ 3D ของแบบชุดใหม่ ───
export function kitPhases(doc: BoxDoc) {
  const id = doc.templateId;
  const mk = (key: PhaseKey, from: number, to: number, th: string, en: string) => ({ key, from, to, th, en });
  if (id === "drawer-box") return [
    mk("walls", 0, 22, "ยกผนังหลัง", "Raise the back"), mk("flaps", 22, 36, "พับปีกเข้า", "Fold flaps in"),
    mk("sides", 36, 56, "ยกผนังข้าง", "Raise sides"), mk("top", 56, 78, "พับหลังคาปลอก", "Fold the sleeve top"),
    mk("assemble", 78, 100, "สอดลิ้นชัก", "Slide the drawer in"),
  ];
  const last = id === "lid-box" ? ["ติดแผ่นใส สวมฝา", "Fit film and lid"] : doc.options.lid ? ["เสียบแผ่นกั้นไขว้ สวมฝา", "Insert dividers, fit lid"] : ["เสียบแผ่นกั้นไขว้", "Insert dividers"];
  return [
    mk("walls", 0, 30, "ยกผนังหน้าและหลัง", "Raise front and back"), mk("flaps", 30, 50, "พับปีกเข้า", "Fold flaps in"),
    mk("sides", 50, 75, "ยกผนังข้างประกบปีก", "Raise sides over flaps"), mk("assemble", 75, 100, last[0], last[1]),
  ];
}
/** ขั้นการพับของงานนี้ (จากแบบในคลัง) */
export function phasesFor(doc: BoxDoc) {
  return templateOf(doc.templateId).phases(doc) as ReturnType<typeof foldPhases>;
}

/** เมทริกซ์ปลอกลิ้นชัก: ถาดเดิม (ฐาน หลัง ข้าง ปีกหลัง) + หลังคาหมุนต่อจากขอบบนผนังหลัง + ปีกหลังคาพับลง (ครึ่งแรกของขั้น "top") */
export function sleeveMatrices(p: BoxParams, a: FoldAngles, topT: number): Record<string, Mat4> {
  const g = sleeveGeo(p);
  const m = trayMatrices(g, p.t, a);
  const q = Math.PI / 2;
  const fa = Math.min(1, topT * 2) * q, ta = Math.max(0, topT * 2 - 1) * q;
  const Zt = p.D - g.cy;
  const X0 = g.x0 - g.cx, X1 = g.x1 - g.cx;
  const top = mul4(m.back, about([0, 0, Zt], rotX4(ta)));
  const sh = p.t * Math.sin(fa);
  const fl = mul4(tr4(sh, 0, 0), about([X0, 0, 0], rotZ4(-fa)));
  const fr = mul4(tr4(-sh, 0, 0), about([X1, 0, 0], rotZ4(fa)));
  return { ...m, top, flapTL: mul4(top, fl), flapTR: mul4(top, fr) };
}

export type SceneTone = "body" | "flap" | "lid" | "drawer" | "film" | "divider";
/** ชิ้น 3D หนึ่งแผ่น: poly/holes เป็นพิกัดกระดาษของชิ้น · m แปลง (x, หนา, y) → โลก */
export type ScenePiece = { key: string; pick: string; code: PartCode; panel: string; poly: Pt[]; holes: Pt[][]; thick: number; m: Mat4; opacity: number; tone: SceneTone };
const KIT_EXPLODE: Record<string, [number, number, number]> = {
  back: [0, 0, -1], front: [0, 0, 1], left: [-1, 0, 0], right: [1, 0, 0], top: [0, 1, 0],
  flapBL: [0.5, 0, -1], flapBR: [-0.5, 0, -1], flapFL: [0.5, 0, 1], flapFR: [-0.5, 0, 1], flapTL: [0.5, 1, 0], flapTR: [-0.5, 1, 0],
};
const lerp = (a: number, b: number, e: number) => a + (b - a) * e;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** ฉาก 3D ที่ระดับพับ pct (0–100) ของแบบในคลัง — ทุกครั้งคำนวณจากค่า slider ตรง ๆ (ย้อนได้ ไม่สะสม) · ทรงลาด = [] (ใช้ตัววาดเดิม) */
export function kitScene(doc: BoxDoc, g: Generated, pct: number, explode = 0): ScenePiece[] {
  return templateOf(doc.templateId).scene?.(doc, g, pct, explode) ?? [];
}
/** ฉาก 3D ของแบบชุด A/B/D */
export function kitSceneAbd(doc: BoxDoc, g: Generated, pct: number, explode = 0): ScenePiece[] {
  const p = doc.parameters, o = doc.options, id = doc.templateId;
  const ph = kitPhases(doc);
  const q = Math.PI / 2;
  const a: FoldAngles = { walls: phaseT(ph, "walls", pct) * q, flaps: phaseT(ph, "flaps", pct) * q, sides: phaseT(ph, "sides", pct) * q };
  const asm = phaseT(ph, "assemble", pct);
  const ex = explode;
  const out: ScenePiece[] = [];
  const partBy = new Map(g.parts.map((x) => [x.code, x]));
  const addTray = (part: Part, geo: BodyGeo, mats: Record<string, Mat4>, place: Mat4, tone: SceneTone, explodeBody: boolean) => {
    for (const pn of part.panels) {
      const d = explodeBody ? KIT_EXPLODE[pn.id] : undefined;
      const base = mul4(place, mul4(mats[pn.id] ?? I4(), tr4(-geo.cx, 0, -geo.cy)));
      out.push({
        key: `${part.code}:${pn.id}`, pick: part.code === "body" ? pn.id : part.code, code: part.code, panel: pn.id,
        poly: pn.poly, holes: pn.holes ?? [], thick: p.t, opacity: 1, tone: pn.id.startsWith("flap") ? "flap" : tone,
        m: d && ex ? mul4(tr4(d[0] * ex, d[1] * ex, d[2] * ex), base) : base,
      });
    }
  };
  // ตัวกล่อง / ปลอก (ฐานอยู่กับที่)
  const bodyMats = id === "drawer-box" ? sleeveMatrices(p, a, phaseT(ph, "top", pct)) : trayMatrices(g.geo, p.t, a);
  addTray(g.body, g.geo, bodyMats, I4(), "body", true);
  const rightEdge = g.body.w - g.geo.cx;   // ขอบขวาของแผ่นคลี่ตัวกล่อง (วางชิ้นอื่นข้าง ๆ ตอนราบ)
  const filmFor = (hostKey: string, win: Rect) => {
    const film = partBy.get("film"); const host = out.find((x) => x.key === hostKey);
    if (!film || !host) return;
    const fr = filmRect(win, p.filmOverlap);
    out.push({
      key: "film:0", pick: "film", code: "film", panel: "film", poly: rectPts(fr), holes: [], thick: FILM_MATERIAL.thickness, tone: "film",
      opacity: asm > 0 ? 0.45 : 0, m: mul4(host.m, tr4(0, p.t + 0.2 + (1 - asm) * 60 + ex, 0)),
    });
  };
  if (id === "drawer-box") {
    const dr = partBy.get("drawer");
    const ds = drawerSize(p);
    if (dr) {
      const geo = trayGeo(ds.W, ds.D, ds.H);
      const start: [number, number, number] = [rightEdge + 40 + geo.cx, 0, 0];
      const front: [number, number, number] = [0, p.t, p.D / 2 + ds.D / 2 + 30];
      const fin: [number, number, number] = [0, p.t, p.D / 2 - ds.D / 2];
      const e1 = clamp01(asm * 2), e2 = clamp01(asm * 2 - 1);
      const pos = asm < 0.5 ? start.map((v, i) => lerp(v, front[i], e1)) : front.map((v, i) => lerp(v, fin[i], e2));
      addTray(dr, geo, trayMatrices(geo, p.t, a), tr4(pos[0], pos[1], pos[2] + (asm > 0 ? ex * 2 : 0)), "drawer", false);
      if (o.window) filmFor("drawer:front", windowRect(ds.W, ds.D, ds.H, p));
    }
  } else {
    const lid = partBy.get("lid");
    if (lid) {
      const ls = lidSize(p);
      const geo = trayGeo(ls.W, ls.D, ls.h);
      const sx = rightEdge + 40 + geo.cx;
      const y = lerp(0, p.H + p.t + 0.5, asm) + Math.sin(asm * Math.PI) * p.H * 0.6 + (asm > 0 ? ex * 2 : 0);
      addTray(lid, geo, trayMatrices(geo, p.t, a), mul4(tr4(lerp(sx, 0, asm), y, 0), rotX4(asm * Math.PI)), "lid", false);
    }
    if (id === "lid-box" && o.window) filmFor("body:front", windowRect(p.W, p.D, p.H, p));
    if (id === "grid-tray") {
      const s = gridSlots(p, o);
      const Xli = -p.W / 2 + p.t / 2, Zfi = p.D / 2 - p.t / 2;
      const drop = (1 - asm) * p.H * 1.2 + (asm > 0 ? ex * 1.2 : 0);
      const top = p.t + s.h + drop;
      const col = (u: number[], y: number[], v: number[], tt: number[]): Mat4 => [...u, 0, ...y, 0, ...v, 0, ...tt, 1];
      const L = partBy.get("divLong"), C = partBy.get("divCross");
      if (L) o.gridX.forEach((x, i) => out.push({ key: `divLong:${i}`, pick: "divLong", code: "divLong", panel: "divLong", poly: L.outline, holes: [], thick: p.dividerT, tone: "divider",
        opacity: asm > 0 ? 1 : 0, m: col([0, 0, -1], [1, 0, 0], [0, -1, 0], [Xli + x - p.dividerT / 2, top, Zfi - p.clearance / 2]) }));
      if (C) o.gridZ.forEach((z, j) => out.push({ key: `divCross:${j}`, pick: "divCross", code: "divCross", panel: "divCross", poly: C.outline, holes: [], thick: p.dividerT, tone: "divider",
        opacity: asm > 0 ? 1 : 0, m: col([1, 0, 0], [0, 0, 1], [0, -1, 0], [Xli + p.clearance / 2, top, Zfi - z - p.dividerT / 2]) }));
    }
  }
  return out;
}

/** ข้อความคู่มือพิมพ์ (หน้าแรก PDF A4) ตามแบบ — ภาษาไทย (ใบพิมพ์ส่งร้าน) */
export function guideTextTh(doc: BoxDoc): { summary: string; steps: string } {
  const own = templateOf(doc.templateId).guideTh;
  if (own) return own(doc);
  const p = doc.parameters, o = doc.options, id = doc.templateId;
  const base = `กระดาษ ${doc.material} หนา ${p.t} มม. · ขนาดวัดระหว่างแนวกึ่งกลางรอยพับ`;
  if (id === "lid-box") return {
    summary: `กล่องฝาครอบ + หน้าต่าง W ${p.W} × D ${p.D} × สูง ${p.H} มม. · ฝาลึก ${p.lidH} · ${base}`,
    steps: `ตัวกล่องและฝาพับแบบเดียวกัน: ยกผนังหน้า/หลัง → พับปีกกาวเข้าด้านใน → ยกผนังข้างประกบปีก${o.window && o.film ? " → ทากาวขอบแผ่นใสติดด้านในผนังหน้า" : ""} → สวมฝาจากด้านบน`,
  };
  if (id === "drawer-box") return {
    summary: `กล่องลิ้นชัก ปลอก W ${p.W} × D ${p.D} × สูง ${p.H} มม. · เผื่อสไลด์ ${p.slideClear} มม./ด้าน · ${base}`,
    steps: `ปลอก: ยกผนังหลัง → พับปีกหลังเข้า → ยกผนังข้างประกบปีก → พับปีกหลังคาลง แล้วปิดหลังคาทากาวกับผนังข้าง · ลิ้นชัก: พับแบบถาด${o.window && o.film ? " → ติดแผ่นใสด้านในผนังหน้า" : ""}${o.pullHoles ? " → ร้อยสายผ้าเข้ารูบน ออกรูล่าง ผูกปมด้านใน" : ""} → สอดเข้าปลอก`,
  };
  if (id === "grid-tray") return {
    summary: `ถาดช่องตาราง W ${p.W} × D ${p.D} × สูง ${p.H} มม. · ${o.gridX.length + 1} × ${o.gridZ.length + 1} ช่อง · แผ่นกั้นสูง ${p.gridDivH} · ${base}`,
    steps: `พับถาด: ยกผนังหน้า/หลัง → พับปีกกาวเข้า → ยกผนังข้าง → วางแผ่นแนวขวาง (ร่องอยู่ล่าง) ลงบนแผ่นแนวยาว (ร่องอยู่บน) ให้ร่องสอดกัน แล้ววางทั้งชุดลงถาด${o.lid ? " → สวมฝา" : ""}`,
  };
  return {
    summary: `กล่องทรงลาด W ${p.W} × D ${p.D} มม. · สูงหน้า ${p.F} · สูงหลัง ${p.H} · ช่วงราบ ${p.L} · ${base}`,
    steps: "ยกผนังหน้าและหลังขึ้น 90° → พับปีกกาวเข้าด้านใน → ยกผนังข้างประกบปีก (ปีกอยู่ด้านใน) → ติดชิ้นเสริม A ใต้ก้น / C ข้างนอก / B ครอบขอบหน้า และติดรางด้านใน → เสียบแผ่นกั้นจากด้านบน",
  };
}

/* ───────────── ผลทดลองตัดพับ (เก็บใน box_projects.trials) ───────────── */
export type TrialRecord = {
  id: string; at: string; by: string | null; version: number | null;
  measured: { W: number | null; D: number | null; F: number | null; H: number | null; slotSpan: number | null; check50: number | null };
  problems: string; photos: string[];
};
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
/** ทำความสะอาดรายการผลทดลองจากผู้ใช้/ฐานข้อมูล (ไม่เกิน 100 รายการ · รูปไม่เกิน 12 ต่อรายการ) */
export function cleanTrials(raw: unknown): TrialRecord[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).filter((x) => x && typeof x === "object").map((x) => {
    const r = x as Record<string, unknown>;
    const m = (r.measured && typeof r.measured === "object" ? r.measured : {}) as Record<string, unknown>;
    return {
      id: typeof r.id === "string" && r.id ? r.id.slice(0, 40) : Math.random().toString(36).slice(2, 10),
      at: typeof r.at === "string" ? r.at : new Date().toISOString(),
      by: typeof r.by === "string" ? r.by.slice(0, 120) : null,
      version: numOrNull(r.version),
      measured: { W: numOrNull(m.W), D: numOrNull(m.D), F: numOrNull(m.F), H: numOrNull(m.H), slotSpan: numOrNull(m.slotSpan), check50: numOrNull(m.check50) },
      problems: typeof r.problems === "string" ? r.problems.slice(0, 4000) : "",
      photos: Array.isArray(r.photos) ? r.photos.filter((k): k is string => typeof k === "string").slice(0, 12) : [],
    };
  });
}
