/**
 * 🔗 สูตร BOM ตาม SKU — ตัวตรวจ "บรรทัดสูตรไม่ตรงกับ SKU" (ของกลาง · ใช้ทั้งหน้าแก้สูตรและหน้ารวม /master/bom/sku-sync)
 *
 * กติกา (เจ้าของเลือก 2026-12-03):
 *  - ชื่อ = ตาม SKU เสมอ (DB trigger trg_bom_lines_follow_sku + API เติมชื่อสด) → ไม่ต้องเตือน
 *  - รหัส = เปลี่ยนรหัส SKU แล้วสูตรตามเอง (trigger เดียวกัน) · รหัสที่หาไม่เจอ = "orphan" ให้เลือก SKU ใหม่
 *  - ค่าที่กระทบการคำนวณ (หน้ากว้าง · ขนาดผืน · หน่วย · มาเป็น) ห้ามทับเงียบ → เตือน + ปุ่ม อัปเดต / คงค่าสูตร
 *  - "คงค่าสูตร" = เก็บค่าของ SKU ตอนนั้นใน bom_lines.sku_ack → ไม่เตือนซ้ำจนกว่า SKU เปลี่ยนจากค่านั้นอีก
 *  - SKU ว่าง หรือบรรทัดว่าง = ไม่เตือน (บรรทัดว่างใช้ค่าของ SKU อยู่แล้วตอนเปิดสูตร)
 * ต้องตรงกับ view public.bom_lines_sku_status (migration 202701031210)
 */

export type SkuLive = {
  name: string | null;
  face_width_cm: number | null;
  sheet_width: number | null;
  sheet_length: number | null;
  uom: string | null;
  uom_id?: string | null;
  supply_form: string | null;
};
export type SkuAck = Partial<Record<DriftField, number | string | null>>;
export type DriftField = "face_width_cm" | "sheet_width" | "sheet_length" | "uom" | "supply_form";
export type DriftLine = {
  face_width_cm?: number | null; sheet_width?: number | null; sheet_length?: number | null;
  uom?: string | null; supply_form?: string | null; sku_ack?: SkuAck | null;
};
export type DriftItem = { field: DriftField; label: string; from: string; to: string; value: number | string };

/** หน่วยที่สะกดต่างแต่ความหมายเดียวกัน (ข้อมูลเก่าจาก Odoo) — ไม่นับว่าเปลี่ยน */
const UOM_ALIAS: Record<string, string> = { "pcs.": "ชิ้น", pcs: "ชิ้น", units: "ชิ้น", unit: "ชิ้น", yard: "หลา", yards: "หลา", yd: "หลา" };
export const normUom = (u: string | null | undefined): string => { const s = (u ?? "").trim(); return UOM_ALIAS[s.toLowerCase()] ?? s; };

const FIELDS: { field: DriftField; th: string; en: string; unit?: string; num: boolean }[] = [
  { field: "face_width_cm", th: "หน้ากว้าง", en: "Fabric width", unit: "cm", num: true },
  { field: "sheet_width", th: "ผืนกว้าง", en: "Sheet W", unit: "cm", num: true },
  { field: "sheet_length", th: "ผืนยาว", en: "Sheet L", unit: "cm", num: true },
  { field: "uom", th: "หน่วย", en: "Unit", num: false },
  { field: "supply_form", th: "มาเป็น", en: "Comes as", num: false },
];
const FORM: Record<string, [string, string]> = { roll: ["ม้วน", "Roll"], sheet: ["ผืน", "Sheet"] };

/** ค่าของ SKU ที่ใช้เทียบ (คีย์เดียวกับบรรทัด) */
export function skuValues(s: SkuLive): Record<DriftField, number | string | null> {
  return { face_width_cm: s.face_width_cm, sheet_width: s.sheet_width, sheet_length: s.sheet_length, uom: s.uom, supply_form: s.supply_form };
}

/** บรรทัดนี้มีค่าอะไรไม่ตรง SKU บ้าง (ที่ยังไม่ได้กด "คงค่าสูตร") — ว่าง = ตรงแล้ว */
export function skuDrift(line: DriftLine, sku: SkuLive | null | undefined, lang: "th" | "en" = "th"): DriftItem[] {
  if (!sku) return [];
  const sv = skuValues(sku);
  const ack = line.sku_ack ?? {};
  const out: DriftItem[] = [];
  for (const f of FIELDS) {
    const s = sv[f.field]; const l = line[f.field];
    if (f.num) {
      const sn = Number(s) || 0; const ln = Number(l) || 0;
      if (sn <= 0 || ln <= 0 || sn === ln) continue;
      if (ack[f.field] != null && Number(ack[f.field]) === sn) continue;
      const u = f.unit ? (lang === "en" ? " cm" : " ซม.") : "";
      out.push({ field: f.field, label: lang === "en" ? f.en : f.th, from: `${ln}${u}`, to: `${sn}${u}`, value: sn });
    } else {
      const ss = String(s ?? "").trim(); const ls = String(l ?? "").trim();
      if (!ss || !ls) continue;
      const same = f.field === "uom" ? normUom(ss) === normUom(ls) : ss === ls;
      if (same) continue;
      if (ack[f.field] != null && String(ack[f.field]) === ss) continue;
      const show = (v: string) => (f.field === "supply_form" ? (FORM[v]?.[lang === "en" ? 1 : 0] ?? v) : v);
      out.push({ field: f.field, label: lang === "en" ? f.en : f.th, from: show(ls), to: show(ss), value: ss });
    }
  }
  return out;
}

/** "คงค่าสูตร" → จำค่าของ SKU ณ ตอนนี้ (รวมกับที่จำไว้เดิม) */
export function ackFrom(sku: SkuLive, prev?: SkuAck | null): SkuAck {
  const sv = skuValues(sku);
  return { ...(prev ?? {}), ...Object.fromEntries(Object.entries(sv).filter(([, v]) => v != null && v !== "")) };
}

/** ตรวจ/ทำความสะอาด sku_ack ก่อนบันทึก (รับเฉพาะคีย์ที่รู้จัก) */
export function cleanSkuAck(v: unknown): SkuAck | null {
  if (!v || typeof v !== "object") return null;
  const out: SkuAck = {};
  for (const f of FIELDS) {
    const x = (v as Record<string, unknown>)[f.field];
    if (x == null || x === "") continue;
    if (f.num) { const n = Number(x); if (Number.isFinite(n)) out[f.field] = n; }
    else out[f.field] = String(x).slice(0, 40);
  }
  return Object.keys(out).length ? out : null;
}
