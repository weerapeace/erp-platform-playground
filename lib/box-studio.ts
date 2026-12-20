/**
 * 📦 Box Studio — ออกแบบบล็อกตัดกล่อง (แอป "งานอื่นๆ" /misc/box-studio) · สูตรล้วน ไม่มีหน้าจอ
 *
 *   ข้อมูลชุดเดียว (BoxDoc) → แบบคลี่ 2D · โมเดลพับ 3D · รายการชิ้นตัด · ไฟล์ผลิต (SVG/PDF/CSV) — ทุกอย่างอ่านจาก generateParts ตัวนี้
 *   ห้ามใช้ภาพคงที่ / สเกลรูปทั้งรูป: ทุกครั้งที่แก้ขนาด คำนวณพิกัดใหม่ทั้งหมด
 *   ทรงแรก: "sloped-bin" กล่องหยิบอะไหล่ หน้าเตี้ย ข้างลาด หลังสูง (ตั้ง F = H = ถาดผนังตรง)
 *   หน่วยภายใน = มม. เสมอ (แสดงผล ซม. แปลงตอนโชว์) · ค่าฐานวัดระหว่างแนวกึ่งกลางรอยพับ (crease-center)
 *
 *   พิกัดบนกระดาษ: X ไปขวา · Y ลงล่าง · ด้านหลังอยู่บน ด้านหน้าอยู่ล่าง · จุดกำเนิด = มุมซ้ายบนของกรอบชิ้นตัด
 *   พิกัด 3D: X ขวา · Y ขึ้น · Z ไปด้านหน้ากล่อง · (x,y) กระดาษ → (x−กึ่งกลางฐาน, 0, y−กึ่งกลางฐาน) · 1 หน่วย = 1 มม.
 *
 *   ใช้ที่: app/misc/box-studio/* · app/api/box-studio/* · lib/box-studio-export.ts · เทสต์ lib/__tests__/box-studio.test.ts
 *   คู่มือ: docs/box-studio.md · สเปกต้นทาง: Box-Studio.md (รุ่น 1.0)
 */

export const GENERATOR_VERSION = "box-studio/1.0.0";
export const BOX_STUDIO_VIEW = "box_studio.view";
export const BOX_STUDIO_EDIT = "box_studio.edit";

export type Pt = [number, number];
export type DisplayUnit = "mm" | "cm";
export type ReinfCode = "A" | "B" | "C";
export type PartCode = "body" | "rail" | "divider" | ReinfCode;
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
};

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
};

export type BoxDoc = {
  schemaVersion: 1;
  templateId: "sloped-bin";
  unit: "mm";
  displayUnit: DisplayUnit;
  dimensionBasis: "crease-center";
  generatorVersion: string;
  quantity: number;
  material: string;
  parameters: BoxParams;
  options: BoxOptions;
};

export const DEFAULT_PARAMS: BoxParams = {
  W: 130, D: 240, F: 60, H: 120, L: 100, t: 2, G: 25, r: 3,
  M: 30, pitch: 20, railH: 50, bridge: 5, dividerT: 2, slotExtra: 0.5, dividerH: 55, clearance: 1,
  minWeb: 3, notch: 6, allowA: 2, allowB: 6, allowBLeg: 4, allowC: 4, allowCFlat: 2,
};
export const DEFAULT_OPTIONS: BoxOptions = {
  rails: true, railLayersPerSide: 2, dividers: true, dividerPositionsFromFront: [120, 180, 200],
  spareDividers: 1, reinforcements: ["A", "B", "C"], measuredSlotSpan: null,
};

export function defaultDoc(): BoxDoc {
  return {
    schemaVersion: 1, templateId: "sloped-bin", unit: "mm", displayUnit: "mm", dimensionBasis: "crease-center",
    generatorVersion: GENERATOR_VERSION, quantity: 1, material: "กระดาษลูกฟูก 2 มม.",
    parameters: { ...DEFAULT_PARAMS }, options: { ...DEFAULT_OPTIONS, dividerPositionsFromFront: [...DEFAULT_OPTIONS.dividerPositionsFromFront], reinforcements: [...DEFAULT_OPTIONS.reinforcements] },
  };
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
export type FieldDef = { key: keyof BoxParams; th: string; en: string; group: "size" | "material" | "rail" | "reinf"; hint?: string };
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
];
export const FIELD_BY_KEY = Object.fromEntries(PARAM_FIELDS.map((f) => [f.key, f])) as Record<keyof BoxParams, FieldDef>;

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
  if (r.templateId !== undefined && r.templateId !== "sloped-bin") return { ok: false, error: `ยังไม่รองรับทรง ${String(r.templateId)}` };
  if (r.unit !== undefined && r.unit !== "mm") return { ok: false, error: "ไฟล์งานต้องเก็บหน่วยเป็น มม." };
  const d = defaultDoc();
  const p = (r.parameters ?? {}) as Record<string, unknown>;
  for (const k of Object.keys(d.parameters) as (keyof BoxParams)[]) {
    if (p[k] === undefined) continue;
    const n = typeof p[k] === "number" ? (p[k] as number) : Number(p[k]);
    d.parameters[k] = n;   // ไม่แก้ค่าเอง — ค่าผิดให้ validateParameters บอก
  }
  const o = (r.options ?? {}) as Record<string, unknown>;
  if (typeof o.rails === "boolean") d.options.rails = o.rails;
  if (typeof o.dividers === "boolean") d.options.dividers = o.dividers;
  if (Number.isFinite(Number(o.railLayersPerSide))) d.options.railLayersPerSide = Math.max(1, Math.min(4, Math.round(Number(o.railLayersPerSide))));
  if (Number.isFinite(Number(o.spareDividers))) d.options.spareDividers = Math.max(0, Math.min(20, Math.round(Number(o.spareDividers))));
  if (Array.isArray(o.dividerPositionsFromFront)) d.options.dividerPositionsFromFront = o.dividerPositionsFromFront.map(Number).filter(Number.isFinite).slice(0, 50);
  if (Array.isArray(o.reinforcements)) d.options.reinforcements = (["A", "B", "C"] as const).filter((c) => (o.reinforcements as unknown[]).includes(c));
  d.options.measuredSlotSpan = o.measuredSlotSpan == null || o.measuredSlotSpan === "" ? null : Number(o.measuredSlotSpan);
  if (r.displayUnit === "cm" || r.displayUnit === "mm") d.displayUnit = r.displayUnit;
  if (Number.isFinite(Number(r.quantity))) d.quantity = Math.max(1, Math.min(100000, Math.round(Number(r.quantity))));
  if (typeof r.material === "string" && r.material.trim()) d.material = r.material.trim().slice(0, 80);
  return { ok: true, doc: d };
}

// ─── ตรวจแบบ ───
export type Issue = { level: "error" | "warning"; field?: keyof BoxParams | "positions" | "quantity" | "measuredSlotSpan"; part?: PartCode; th: string; en: string };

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

const NUM_KEYS = Object.keys(DEFAULT_PARAMS) as (keyof BoxParams)[];

export function validateParameters(doc: BoxDoc): Issue[] {
  const p = doc.parameters, o = doc.options;
  const out: Issue[] = [];
  const err = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "error", field, th, en, part });
  const warn = (field: Issue["field"], th: string, en: string, part?: PartCode) => out.push({ level: "warning", field, th, en, part });

  for (const k of NUM_KEYS) {
    const v = p[k];
    const f = FIELD_BY_KEY[k];
    if (typeof v !== "number" || !Number.isFinite(v)) { err(k, `${f.th} (${k}) ต้องเป็นตัวเลข`, `${f.en} (${k}) must be a number`); continue; }
    if (v < 0 || (v === 0 && !k.startsWith("allow") && k !== "slotExtra" && k !== "clearance" && k !== "minWeb")) err(k, `${f.th} (${k}) ต้องมากกว่า 0`, `${f.en} (${k}) must be greater than 0`);
  }
  if (!Number.isInteger(doc.quantity) || doc.quantity < 1) err("quantity", "จำนวนผลิตต้องเป็นจำนวนเต็มตั้งแต่ 1", "Quantity must be a whole number ≥ 1");
  if (out.length) return out;   // ค่าพื้นฐานผิด → ไม่ตรวจความสัมพันธ์ต่อ (กันข้อความซ้อน)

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
export type Panel = { id: string; th: string; en: string; poly: Pt[]; parent?: string };
export type Part = {
  code: PartCode; th: string; en: string;
  outline: Pt[];                 // เส้นตัดรอบนอก (ปิด)
  creases: Crease[];             // รอยพับ (แยกแกนตามแผง)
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

export type PartRow = { code: PartCode; th: string; en: string; w: number; h: number; perSet: number; total: number; used?: number; flute: string; note: string };
export function partRows(g: Generated, quantity: number, mode: "prototype" | "production" = "production"): PartRow[] {
  return g.parts.map((x) => ({
    code: x.code, th: x.th, en: x.en, w: round(x.w, 2), h: round(x.h, 2), perSet: x.perSet,
    total: mode === "prototype" ? 1 : x.perSet * quantity, used: x.used, flute: x.flute.th, note: x.note ?? "",
  }));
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
  if (!doc.options.rails || !doc.options.dividers) return [];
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
  }
  return out;
}

export function polyBounds(pts: Pt[]): { minX: number; minY: number; maxX: number; maxY: number; w: number; h: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return { minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY };
}

// ─── การพับ (fold graph) ───
export type PhaseKey = "walls" | "flaps" | "sides" | "extras" | "dividers";
export const PHASES: { key: PhaseKey; from: number; to: number; th: string; en: string }[] = [
  { key: "walls", from: 0, to: 30, th: "ยกหน้าและหลัง", en: "Raise front and back" },
  { key: "flaps", from: 30, to: 50, th: "พับปีกเข้า", en: "Fold flaps in" },
  { key: "sides", from: 50, to: 75, th: "ยกผนังข้างประกบปีก", en: "Raise sides over flaps" },
  { key: "extras", from: 75, to: 90, th: "วางตัวเสริมและราง", en: "Place reinforcements and rails" },
  { key: "dividers", from: 90, to: 100, th: "เสียบแผ่นกั้น", en: "Insert dividers" },
];
/** ช่วงพับจริงของงานนี้ — ขั้นที่ไม่มีชิ้น (ปิดชิ้นเสริม/ราง/แผ่นกั้น) ถูกข้าม แล้วยืดขั้นที่เหลือเต็ม 0–100% */
export function foldPhases(o: BoxOptions) {
  const has: Record<PhaseKey, boolean> = {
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
  const g = bodyGeo(p);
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
