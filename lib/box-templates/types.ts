/**
 * 📦 Box Studio — ชนิดข้อมูลของ "คลังแบบกล่อง" (template registry)
 *   1 แบบ = 1 ไฟล์ใน lib/box-templates/ ที่ export ค่า BoxTemplate · ลงทะเบียนใน lib/box-templates/index.ts
 *   ⚠️ ไฟล์แบบห้ามเรียกค่าจาก @/lib/box-studio ตอนโหลดไฟล์ (นอกฟังก์ชัน) — ใช้ได้เฉพาะในฟังก์ชัน
 *      เพราะ box-studio กับคลังแบบอ้างถึงกันไปมา (วิธีเพิ่มแบบใหม่: docs/box-studio.md หัวข้อ "เพิ่มแบบกล่องใหม่")
 */
import type { BoxDoc, FieldDef, FieldGroup, Generated, Issue, Part, PhaseKey, Pt, ScenePiece } from "@/lib/box-studio";

export type Phase = { key: PhaseKey | string; from: number; to: number; th: string; en: string };

/** เส้นบอกขนาดบนแบบคลี่ 2D (ตัวกล่อง) — label = ชื่อช่อง (เช่น "W") ถ้ามี value จะต่อท้ายเป็นความยาวตามหน่วยที่แสดง */
export type FlatDim = { a: Pt; b: Pt; off: number; label?: string; value: number; vertical?: boolean; /** เส้นขนาดรวมรอบนอก (ระยะห่างคงที่บนจอ ไม่ย่อตามซูม) */ outer?: boolean };
/** จุดลากปรับขนาดบน 2D: ลากตามแกน axis ทิศ dir (+1 = ลากไปทางบวกแล้วค่าเพิ่ม) */
export type FlatHandle = { at: Pt; key: string; axis: "x" | "y"; dir: 1 | -1 };

/** สวิตช์เปิด/ปิดในแผงซ้าย — key = ช่องใน options (window/film/lid/pullHoles) หรือ "flag:<ชื่อ>" (options.flags) */
export type TemplateToggle = { key: string; group: FieldGroup | string; th: string; en: string; hidesGroup?: boolean; requires?: string };

export type TemplateCategory = { id: string; th: string; en: string; order: number };

export interface BoxTemplate {
  id: string;
  th: string; en: string;
  hintTh: string; hintEn: string;
  /** รหัสแบบมาตรฐานที่ใกล้เคียง เช่น "FEFCO 0201" · "ECMA A20.20" · "≈ FEFCO 05xx" (อ้างอิงคุยกับโรงงาน) · null = ไม่มี */
  code: string | null;
  /** หมวด (CATEGORIES ใน index.ts) */
  category: string;
  /** ลำดับในแถบ "ยอดฮิต" (น้อย = ขึ้นก่อน) · ไม่ใส่ = ไม่อยู่ในยอดฮิต */
  popular?: number;
  /** ไอคอน "i:<ชื่อ>" จากชุด lib/erp-icons (ต้องมีจริง) */
  icon: string;
  /** กลุ่มช่องที่แผงซ้ายแสดง ตามลำดับ (คีย์ = ช่องใน doc.parameters) */
  fields: Partial<Record<FieldGroup | (string & {}), string[]>>;
  /** ช่องเฉพาะแบบนี้ (ค่าเก็บใน doc.parameters · ค่าเริ่มอยู่ใน defaults()) */
  extraFields?: FieldDef[];
  /** หัวข้อกลุ่มช่องเฉพาะแบบนี้ (กลุ่มที่ไม่มีในตัวกลาง เช่น size/material/lid/window/flaps) */
  groups?: Record<string, { th: string; en: string; icon: string }>;
  /** สวิตช์ที่แผงซ้าย (ค่าเริ่มของ "flag:*" ให้ใส่ใน defaults().options.flags) */
  toggles?: TemplateToggle[];
  /** ด้านใน/ด้านนอก ↔ แนวกึ่งกลางรอยพับ: จำนวนเท่าของค่าเผื่อพับที่หัก (ด้านใน) / บวก (ด้านนอก) ต่อแกน · ไม่ใส่ = W 1 · D 1 · H 0.5 */
  sizeAllow?: { W: number; D: number; H: number };
  /** งานใหม่จากแบบนี้ (ขนาดตั้งต้น) — ต้องตั้ง templateId = id */
  defaults(): BoxDoc;
  /** ตรวจความสัมพันธ์ของค่า (ตัวเลขพื้นฐาน > 0 ตรวจให้แล้ว) */
  validate(doc: BoxDoc): Issue[];
  /** สร้างชิ้นทั้งหมด (ตัวกล่อง = parts[0] = body) */
  generate(doc: BoxDoc): Generated;
  /** ขั้นการพับ 0–100% */
  phases(doc: BoxDoc): Phase[];
  /** ฉาก 3D ที่ระดับพับ pct (ไม่มี = ใช้ตัววาดทรงลาดเดิม — เฉพาะ sloped-bin) */
  scene?(doc: BoxDoc, g: Generated, pct: number, explode?: number): ScenePiece[];
  /** เส้นบอกขนาด + จุดลากบนตัวกล่อง 2D (ไม่มี = ไม่แสดง) */
  dims?(doc: BoxDoc, g: Generated): FlatDim[];
  handles?(doc: BoxDoc, g: Generated): FlatHandle[];
  /** คลิกแผงใน 2D/3D → ช่องที่ไฮไลต์ในแผงซ้าย (id แผง หรือรหัสชิ้น → คีย์ช่อง) */
  panelField?: Record<string, string>;
  /** คู่มือพิมพ์ A4 หน้าแรก (ภาษาไทย) */
  guideTh?(doc: BoxDoc): { summary: string; steps: string };
  /** ชิ้นที่ใส่ลายได้ (ไม่ใส่ = ชิ้นกระดาษที่มีรอยพับทั้งหมด) */
  printable?(doc: BoxDoc, g: Generated): Part[];
  /** ด้านที่ถูกบังเมื่อประกอบ → คำเตือนในหน้าใส่ลาย (คีย์ "ชิ้น:แผง") */
  coverNotes?(doc: BoxDoc): Record<string, { th: string; en: string }>;
  /** ขนาดตั้งต้นอื่นในคลัง (การ์ดแยก) เช่น ถาดผนังตรงของทรงลาด */
  presets?: TemplatePreset[];
}

export type TemplatePreset = { id: string; th: string; en: string; hintTh: string; hintEn: string; icon?: string; popular?: number; doc(): BoxDoc };

/** การ์ด 1 ใบในคลัง (แบบ หรือ ขนาดตั้งต้นของแบบ) */
export type LibraryEntry = {
  key: string; templateId: string; th: string; en: string; hintTh: string; hintEn: string;
  code: string | null; category: string; popular?: number; icon: string; doc(): BoxDoc;
};
