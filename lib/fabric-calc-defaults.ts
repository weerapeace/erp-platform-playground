/**
 * ค่าตั้งผ้า (ของกลาง · สูตรล้วน) — ชุดค่าเริ่มต้นของการคิดผ้าที่ทุกจุดต้องใช้ร่วมกัน
 *
 * เจ้าของสั่ง 2026-12-21: "ทุกที่ที่คำนวณผ้า ต้องใช้กฎเดียวกับแอปคำนวณผ้า (/fabric-calc)"
 *   ชั้นค่า: ของระบบ (FABRIC_CALC_BUILTIN) ← ของบริษัท (ui_config fabric_calc_defaults) ← ของฉัน (user pref fabric_calc_defaults_mine)
 *   ตัวโหลดฝั่งหน้าจอ = hook `useFabricCalcDefaults` (lib/use-fabric-calc-defaults.ts)
 *   ตัวคิด = calcFabricBuy (lib/fabric-buy) · สร้าง input ด้วย `buyInputFromDefaults` ให้ทุกจุดส่งค่าเหมือนกัน
 * ผู้ใช้: หน้า /fabric-calc (ผ้าเดียว · ทั้งตระกูล · คิดเร็ว) · ป๊อป "คำนวณจำนวนผ้า" ในใบออกแบบ · ใบพิมพ์แพทเทิร์น
 * เทสต์: lib/__tests__/fabric-calc-defaults.test.ts
 */
import type { BuyInput, BuyPiece, BuyRound, BuyUnit } from "./fabric-buy";
import type { ShapeMode } from "./piece-outline";

export type FabricCalcDefaults = {
  trim: number;        // หักริม รวม 2 ข้าง (ซม.)
  rotate: boolean;     // หมุนชิ้นได้ (ผ้าไม่มีลายทิศทาง)
  shrink: number;      // ผ้าหดตัว %
  gap: number;         // เว้นรอยตัด (ซม.)
  waste: number;       // เผื่อเสีย %
  unit: BuyUnit;       // ซื้อเป็น หลา/เมตร
  round: BuyRound;     // ปัดขึ้น
  rollLen: number;     // 1 ม้วนยาวกี่หน่วยซื้อ
  panelOn: boolean;    // ตัดเป็นแผ่นก่อน
  panelMax: number;
  panelEdge: number;
  shapeMode: ShapeMode;
};

/** ค่าของระบบ (ชั้นล่างสุด) */
export const FABRIC_CALC_BUILTIN: FabricCalcDefaults = {
  trim: 3, rotate: true, shrink: 0, gap: 1, waste: 3, unit: "yd", round: "unit", rollLen: 50,
  panelOn: false, panelMax: 100, panelEdge: 1.5, shapeMode: "both",
};

export const FABRIC_CALC_COMPANY_KEY = "fabric_calc_defaults";       // ui_config
export const FABRIC_CALC_MINE_KEY = "fabric_calc_defaults_mine";     // user pref
export const FABRIC_PANEL_LEGACY_KEY = "fabric_panel_defaults";      // user pref เดิม (ก่อนมีชุดค่าเริ่มต้น) — อ่านอย่างเดียว

export function cleanFabricDefaults(v: unknown): Partial<FabricCalcDefaults> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Partial<FabricCalcDefaults>) : null;
}

export type PanelLegacy = { on: boolean; max: number; edge: number };

/** รวมชั้นค่า: ระบบ ← ค่าแผ่นเดิม ← บริษัท ← ของฉัน */
export function mergeFabricDefaults(company: Partial<FabricCalcDefaults> | null | undefined, mine: Partial<FabricCalcDefaults> | null | undefined, panelLegacy?: PanelLegacy | null): FabricCalcDefaults {
  return {
    ...FABRIC_CALC_BUILTIN,
    ...(panelLegacy ? { panelOn: panelLegacy.on, panelMax: panelLegacy.max, panelEdge: panelLegacy.edge } : {}),
    ...(company ?? {}),
    ...(mine ?? {}),
  };
}

/** ป้ายบอกว่าใช้ค่าชั้นไหนอยู่ */
export function fabricDefaultsSource(company: Partial<FabricCalcDefaults> | null | undefined, mine: Partial<FabricCalcDefaults> | null | undefined): "mine" | "company" | "system" {
  if (mine && Object.keys(mine).length) return "mine";
  if (company && Object.keys(company).length) return "company";
  return "system";
}

/**
 * สร้าง input ของ calcFabricBuy จากค่าตั้งผ้า — ทุกจุดที่คิดผ้าใช้ตัวนี้ จะได้ส่งค่าเหมือนแอปเสมอ
 *   ค่าที่ override ได้ (ผู้ใช้แก้ในหน้านั้น) ส่งมาใน over
 */
export function buyInputFromDefaults(d: FabricCalcDefaults, job: {
  pieces: BuyPiece[]; qty: number; face_width_cm: number;
  form?: "roll" | "sheet"; sheet_length_cm?: number | null;
  price?: number | null; stock?: number | null; repeat_cm?: number;
}, over?: Partial<Pick<FabricCalcDefaults, "trim" | "rotate" | "shrink" | "gap" | "waste" | "unit" | "round" | "rollLen" | "panelOn" | "panelMax" | "panelEdge">>): BuyInput {
  const s = { ...d, ...(over ?? {}) };
  const form = job.form ?? "roll";
  return {
    pieces: job.pieces, qty: job.qty, face_width_cm: job.face_width_cm, trim_cm: s.trim, form,
    sheet_length_cm: form === "sheet" ? job.sheet_length_cm ?? null : null,
    allow_rotate: s.rotate, gap_cm: s.gap, waste_pct: s.waste, shrink_pct: s.shrink, repeat_cm: job.repeat_cm ?? 0,
    unit: s.unit, round: s.round, roll_length: s.rollLen, price: job.price ?? null, stock: job.stock ?? null,
    panel: s.panelOn && form !== "sheet" && Number(s.panelMax) > 0 ? { max_cm: Number(s.panelMax), edge_cm: Number(s.panelEdge) || 0, length_cm: null } : null,
  };
}

// ── ส่งงานเข้าแอปคิดผ้า (คิดเร็ว / ป๊อปในใบออกแบบ → /fabric-calc แท็บคิดผ้าก่อนซื้อ ขั้น ②) ──
export type FabricHandoff = {
  pieces: Omit<BuyPiece, "key">[]; face: number; qty: number;
  /** ป้ายที่มา (โชว์ในแอป) */ source?: string;
  form?: "roll" | "sheet"; sheetLen?: number | null;
};
export const FABRIC_HANDOFF_KEY = "fabric-quick-handoff";
const HANDOFF_TTL_MS = 10 * 60 * 1000;
/** ฝากงาน — sessionStorage (แท็บเดียวกัน) + localStorage (เปิดแท็บใหม่) */
export function putFabricHandoff(h: FabricHandoff): void {
  try { sessionStorage.setItem(FABRIC_HANDOFF_KEY, JSON.stringify(h)); } catch { /* ไม่ได้ก็แค่ไม่ยกค่า */ }
  try { localStorage.setItem(FABRIC_HANDOFF_KEY, JSON.stringify({ h, at: Date.now() })); } catch { /* ไม่ได้ก็แค่ไม่ยกค่า */ }
}
/** หยิบงานที่ฝากไว้ครั้งเดียว (ของเก่ากว่า 10 นาทีทิ้ง) */
export function takeFabricHandoff(): FabricHandoff | null {
  let h: FabricHandoff | null = null;
  try {
    const raw = sessionStorage.getItem(FABRIC_HANDOFF_KEY);
    if (raw) h = JSON.parse(raw) as FabricHandoff;
    sessionStorage.removeItem(FABRIC_HANDOFF_KEY);
  } catch { /* ค่าเสีย = ข้าม */ }
  try {
    const raw = localStorage.getItem(FABRIC_HANDOFF_KEY);
    if (raw) {
      const j = JSON.parse(raw) as { h?: FabricHandoff; at?: number };
      if (!h && j.h && Date.now() - (Number(j.at) || 0) < HANDOFF_TTL_MS) h = j.h;
    }
    localStorage.removeItem(FABRIC_HANDOFF_KEY);
  } catch { /* ค่าเสีย = ข้าม */ }
  return h && Array.isArray(h.pieces) && h.pieces.length ? h : null;
}
