// ============================================================
// ของเต็มชั้น (2026-12-17 เจ้าของเลือก) — ใส่ของประดับ/ของจริงในชั้นวางให้ภาพดูเหมือนจริง
//   เก็บที่ erp_wh_racks.fill (jsonb) · key "ระดับ" = ทั้งชั้น · "ระดับ:ช่อง" = เฉพาะช่อง (ช่องชนะทั้งชั้น)
//   ชนิด: ม้วนผ้า · ม้วนซิป · ม้วนสายกระเป๋า · ม้วนหนัง · แผ่นโฟม · กระสอบ · พาเลท · ราวแขวน
//   "กล่อง" ไม่อยู่ที่นี่ — กล่องเป็นกล่องจริง (erp_wh_boxes) ค้นเจอในหน้า "ของอยู่ไหน" ผูกของ+จำนวนได้
//   ของประดับไม่แตะสต๊อก/รอบนับเลย · ม้วนที่ผูกวัตถุดิบ (sku_id) แค่ "อ่าน" สต๊อกมาย่อขนาดม้วน
// ============================================================

export type WhFillKind = "fabric" | "zip" | "webbing" | "leather" | "foam" | "sack" | "pallet" | "hanger";
export type WhFillSpec = {
  kind: WhFillKind;
  /** สีทีละชิ้น (วนซ้ำถ้าน้อยกว่าจำนวน) · ว่าง = สีเริ่มของชนิด */
  colors?: string[];
  /** จำนวนชิ้น · ไม่ใส่ = เต็มช่องพอดี */
  n?: number | null;
  /** ผูกวัตถุดิบ (ม้วนผ้า/สาย/หนัง) → ขนาดม้วนตามสต๊อกจริง */
  sku_id?: string | null; sku_code?: string | null; sku_name?: string | null;
  /** เมตรเต็มม้วน (ไว้เทียบสต๊อก) · ไม่ใส่ = 50 */
  full_m?: number | null;
  /** ใกล้หมดเมื่อเหลือไม่ถึง (% ของเต็มม้วน) · ไม่ใส่ = 20 */
  low_pct?: number | null;
};
export type WhRackFill = Record<string, WhFillSpec>;

type T = (th: string, en: string) => string;
export const FILL_KINDS: { kind: WhFillKind; th: string; en: string; color: string; roll: boolean }[] = [
  { kind: "fabric", th: "ม้วนผ้า", en: "Fabric rolls", color: "#5B7FB5", roll: true },
  { kind: "zip", th: "ม้วนซิป", en: "Zip spools", color: "#D4537E", roll: true },
  { kind: "webbing", th: "ม้วนสายกระเป๋า", en: "Webbing rolls", color: "#444444", roll: true },
  { kind: "leather", th: "ม้วนหนัง", en: "Leather rolls", color: "#8B5A2B", roll: true },
  { kind: "foam", th: "แผ่นโฟม", en: "Foam sheets", color: "#E8E2C8", roll: false },
  { kind: "sack", th: "กระสอบ", en: "Sacks", color: "#C9B58A", roll: false },
  { kind: "pallet", th: "พาเลท", en: "Pallet", color: "#B98B57", roll: false },
  { kind: "hanger", th: "ราวแขวน", en: "Hanging rail", color: "#7F77DD", roll: false },
];
export const FILL_BY_KIND = Object.fromEntries(FILL_KINDS.map((k) => [k.kind, k])) as Record<WhFillKind, (typeof FILL_KINDS)[number]>;
export const fillLabel = (t: T, k: WhFillKind) => t(FILL_BY_KIND[k].th, FILL_BY_KIND[k].en);

const HEX = /^#[0-9a-f]{6}$/i;
const KEY = /^(\d{1,2})(?::(\d{1,2}))?$/;
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** อ่าน/ล้างค่าที่จะบันทึก: ตัด key ที่เกินระดับ/ช่องของชั้นวาง · ชนิดไม่รู้จัก = ทิ้ง · ว่างทั้งหมด = null */
export function cleanFill(v: unknown, levels: number, bins: number): WhRackFill | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: WhRackFill = {};
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const m = KEY.exec(k); if (!m) continue;
    const lv = Number(m[1]), bn = m[2] ? Number(m[2]) : null;
    if (lv < 1 || lv > levels || (bn != null && (bn < 1 || bn > bins))) continue;
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (!FILL_BY_KIND[r.kind as WhFillKind]) continue;
    const spec: WhFillSpec = { kind: r.kind as WhFillKind };
    const colors = Array.isArray(r.colors) ? r.colors.filter((c): c is string => typeof c === "string" && HEX.test(c)).map((c) => c.toLowerCase()).slice(0, 60) : [];
    if (colors.length) spec.colors = colors;
    const n = Number(r.n); if (r.n != null && Number.isFinite(n) && n >= 0) spec.n = Math.min(60, Math.round(n));
    const sku = str(r.sku_id, 64); if (sku) { spec.sku_id = sku; spec.sku_code = str(r.sku_code, 64); spec.sku_name = str(r.sku_name, 120); }
    const fm = Number(r.full_m); if (r.full_m != null && fm > 0) spec.full_m = Math.min(100000, fm);
    const lp = Number(r.low_pct); if (r.low_pct != null && lp >= 0 && lp <= 100) spec.low_pct = Math.round(lp);
    out[bn == null ? String(lv) : `${lv}:${bn}`] = spec;
  }
  return Object.keys(out).length ? out : null;
}

/** ของในช่องนี้: ตั้งเฉพาะช่องก่อน แล้วค่อยทั้งชั้น */
export const fillAt = (fill: WhRackFill | null | undefined, level: number, bin: number): WhFillSpec | null =>
  fill?.[`${level}:${bin}`] ?? fill?.[String(level)] ?? null;

/** สีชิ้นที่ i */
export const fillColor = (s: WhFillSpec, i: number) => (s.colors?.length ? s.colors[i % s.colors.length] : FILL_BY_KIND[s.kind].color);

/** ม้วนตามสต๊อก: สัดส่วนขนาด (0.35-1) + ใกล้หมดไหม · ไม่ผูก/ไม่รู้สต๊อก = เต็มม้วน */
export function rollScale(s: WhFillSpec, stockM: number | null | undefined): { k: number; low: boolean } {
  if (!s.sku_id || stockM == null || !Number.isFinite(stockM)) return { k: 1, low: false };
  const full = s.full_m && s.full_m > 0 ? s.full_m : 50;
  const ratio = Math.max(0, stockM) / full;
  return { k: Math.max(0.35, Math.min(1, Math.sqrt(Math.min(1, ratio)))), low: ratio * 100 < (s.low_pct ?? 20) };
}

/** คัดลอกรูปแบบของชั้น → ชั้นอื่น: เอาชนิด/จำนวน/สี · ไม่เอาวัตถุดิบที่ผูก (กันสับสนสต๊อก) */
export const copyFillPattern = (s: WhFillSpec): WhFillSpec => ({ kind: s.kind, ...(s.colors?.length ? { colors: [...s.colors] } : {}), ...(s.n != null ? { n: s.n } : {}) });

/** ความเต็มของแต่ละระดับ (0-100): ช่องที่มีของ (ของประดับ · กล่อง · ของวางตรง) / ช่องทั้งหมด */
export function levelFullness(r: { id: string; levels: number; bins: number; fill?: WhRackFill | null },
  boxes: { rack_id: string | null; level: number | null; bin: number | null }[], items: { rack_id?: string | null; level: number; bin: number }[]): number[] {
  const used = new Set<string>();
  for (const b of boxes) if (b.rack_id === r.id && b.level && b.bin) used.add(`${b.level}:${b.bin}`);
  for (const it of items) if (it.rack_id === r.id) used.add(`${it.level}:${it.bin}`);
  return Array.from({ length: r.levels }, (_, i) => {
    let n = 0;
    for (let b = 1; b <= r.bins; b++) if (used.has(`${i + 1}:${b}`) || fillAt(r.fill, i + 1, b)) n++;
    return Math.round((n / Math.max(1, r.bins)) * 100);
  });
}
