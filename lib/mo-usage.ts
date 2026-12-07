/**
 * ตัวคำนวณ "ใช้วัสดุจริง" ของใบสั่งผลิต (สเปก BOM Enhancement §6 + ส่วน 2 §2 · เจ้าของเลือก 2026-12-07)
 *   - summarizeUsage   รวมสมุดบันทึก (เบิก/คืน/เศษใช้ต่อได้/ของเสีย) ต่อวัสดุ → สุทธิ · ใช้จริงต่อใบ · % เทียบมาตรฐาน + เตือนเมื่อข้อมูลไม่ครบ
 *       สุทธิ = เบิก − คืน − เศษใช้ต่อได้ (ข้อเสนอ 1: เศษที่เก็บไว้ใช้ต่อไม่นับเป็นของที่ใช้ไป) · ของเสียนับรวมในสุทธิอยู่แล้ว (แสดงแยกให้เห็น)
 *       ใช้จริงต่อใบ = สุทธิ ÷ จำนวนดี — คิดเฉพาะตอน มีเบิก + มีจำนวนดี + หน่วยตรงกับมาตรฐาน
 *   - suggestFromHistory  เลือกงานก่อนหน้าที่ใกล้เคียง (สินค้าเดียวกัน · สูตรเดียวกัน · หน้ากว้างใกล้กัน) → ยอดแนะนำ = ค่ากลาง (median)
 *       ต้องมีงานเทียบได้อย่างน้อย 2 งานถึงแนะนำ · ไม่แก้สูตรเอง (ส่งผ่านคำขอแก้สูตรเดิมเท่านั้น)
 *   - sameUnit / normUnit  เทียบหน่วยที่สะกดต่างกัน (หลา = Yard = yd …)
 * ใช้ที่: app/api/mo/[id]/usage · app/api/mo/usage-history · components/mo-actual-usage
 * เทส: lib/__tests__/mo-usage.test.ts
 */

export type UsageKind = "issue" | "return" | "reusable_scrap" | "waste";
export const USAGE_KINDS: { key: UsageKind; label: string }[] = [
  { key: "issue", label: "เบิก" },
  { key: "return", label: "คืน" },
  { key: "reusable_scrap", label: "เศษใช้ต่อได้" },
  { key: "waste", label: "ของเสีย" },
];
export const usageKindLabel = (k: string) => USAGE_KINDS.find((x) => x.key === k)?.label ?? k;

export type UsageEntry = {
  id: string; component_sku: string; kind: UsageKind; qty: number; uom: string | null;
  lot_no?: string | null; actual_width_cm?: number | null; note?: string | null;
  actor_name?: string | null; created_at?: string; stock_movement_id?: string | null;
};
export type StdMaterial = { component_sku: string; component_name?: string | null; uom: string | null; required_qty: number };

const UNIT_ALIASES: Record<string, string> = {
  "หลา": "yd", yard: "yd", yards: "yd", yd: "yd", "yd.": "yd",
  m: "m", "เมตร": "m", meter: "m", metre: "m", "m.": "m",
  cm: "cm", "ซม": "cm", "ซม.": "cm", "เซนติเมตร": "cm",
  "cm²": "cm2", cm2: "cm2", "ตร.ซม.": "cm2",
  ft2: "ft2", "ft2.": "ft2", "ตร.ฟุต": "ft2", sqft: "ft2",
  units: "pcs", unit: "pcs", pcs: "pcs", "pcs.": "pcs", "ชิ้น": "pcs", "อัน": "pcs", "ea": "pcs",
  kg: "kg", "กก": "kg", "กก.": "kg", "กิโลกรัม": "kg",
};
/** หน่วยมาตรฐานสำหรับเทียบ ("หลา" → "yd") · ไม่รู้จัก = ตัวพิมพ์เล็กตัดช่องว่าง */
export function normUnit(u: string | null | undefined): string {
  const s = String(u ?? "").trim().toLowerCase();
  return UNIT_ALIASES[s] ?? s;
}
export const sameUnit = (a: string | null | undefined, b: string | null | undefined) => normUnit(a) === normUnit(b);

const r4 = (n: number) => Math.round(n * 10000) / 10000;

export type UsageSummary = {
  component_sku: string; component_name: string | null; uom: string | null;
  std_total: number; std_per_unit: number | null;
  issue: number; ret: number; reusable: number; waste: number;
  net: number | null; actual_per_unit: number | null; variance_pct: number | null;
  lots: string[]; widths_cm: number[];
  /** ข้อความเตือนว่าทำไมยังคิดใช้จริงต่อใบไม่ได้ / ข้อมูลน่าสงสัย */
  warnings: string[];
  complete: boolean;
};

/**
 * รวมบันทึกต่อวัสดุ · moQty = จำนวนสั่ง (ไว้คิดมาตรฐานต่อใบ) · goodQty = จำนวนดี (null = ยังไม่กรอก)
 * วัสดุที่มีบันทึกแต่ไม่อยู่ในมาตรฐานก็โชว์ (มาตรฐาน 0)
 */
export function summarizeUsage(std: StdMaterial[], entries: UsageEntry[], moQty: number, goodQty: number | null): UsageSummary[] {
  const bySku = new Map<string, UsageEntry[]>();
  for (const e of entries) { const a = bySku.get(e.component_sku) ?? []; a.push(e); bySku.set(e.component_sku, a); }
  const skus = [...std.map((s) => s.component_sku), ...[...bySku.keys()].filter((k) => !std.some((s) => s.component_sku === k))];
  return skus.map((sku) => {
    const s = std.find((x) => x.component_sku === sku);
    const es = bySku.get(sku) ?? [];
    const uom = s?.uom ?? es[0]?.uom ?? null;
    const sum = (k: UsageKind) => r4(es.filter((e) => e.kind === k).reduce((t, e) => t + (Number(e.qty) || 0), 0));
    const issue = sum("issue"), ret = sum("return"), reusable = sum("reusable_scrap"), waste = sum("waste");
    const stdTotal = Number(s?.required_qty) || 0;
    const stdPer = moQty > 0 && stdTotal > 0 ? r4(stdTotal / moQty) : null;
    const warnings: string[] = [];
    const badUnit = es.filter((e) => e.uom && uom && !sameUnit(e.uom, uom));
    if (badUnit.length) warnings.push(`หน่วยไม่ตรง: บันทึกเป็น "${badUnit[0].uom}" แต่มาตรฐานเป็น "${uom}"`);
    if (issue <= 0) warnings.push("ยังไม่บันทึกเบิก");
    if (goodQty == null) warnings.push("ยังไม่กรอกจำนวนดี");
    else if (!(goodQty > 0)) warnings.push("จำนวนดีเป็น 0");
    const net = issue > 0 ? r4(issue - ret - reusable) : null;
    if (net != null && net < 0) warnings.push("คืน + เศษ มากกว่ายอดเบิก — ตรวจตัวเลขอีกครั้ง");
    if (!s) warnings.push("วัสดุนี้ไม่อยู่ในสูตรของใบนี้");
    const complete = issue > 0 && goodQty != null && goodQty > 0 && badUnit.length === 0 && net != null && net >= 0;
    const per = complete ? r4((net as number) / (goodQty as number)) : null;
    const variance = per != null && stdPer != null && stdPer > 0 ? Math.round(((per - stdPer) / stdPer) * 1000) / 10 : null;
    return {
      component_sku: sku, component_name: s?.component_name ?? null, uom,
      std_total: stdTotal, std_per_unit: stdPer, issue, ret, reusable, waste,
      net, actual_per_unit: per, variance_pct: variance,
      lots: [...new Set(es.map((e) => (e.lot_no ?? "").trim()).filter(Boolean))],
      widths_cm: [...new Set(es.map((e) => Number(e.actual_width_cm) || 0).filter((w) => w > 0))],
      warnings, complete,
    };
  });
}

// ── ประวัติ + ยอดแนะนำ ─────────────────────────────────────────────
export type HistoryJob = {
  source: "mo" | "cut_check";
  ref: string;               // MO-xxxx หรือ "วัดผ้า 13 พ.ย."
  date: string | null;
  product_sku: string | null;
  bom_version: string | null;
  good_qty: number | null;
  std_per_unit: number | null;
  actual_per_unit: number;
  uom: string | null;
  width_cm: number | null;
};
export type ScoredJob = HistoryJob & { variance_pct: number | null; score: number; reasons: string[] };
export type Suggestion = {
  jobs: ScoredJob[];
  per_unit: number | null;      // null = ยังไม่แนะนำ (งานเทียบได้น้อยกว่า 2)
  basis: string;                // อธิบายที่มาของยอดแนะนำ / ทำไมยังไม่แนะนำ
};

const median = (xs: number[]) => {
  const a = [...xs].sort((x, y) => x - y); const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/**
 * ctx = งานปัจจุบัน (สินค้า · สูตร · หน้ากว้าง · หน่วย) · ตัดงานหน่วยไม่ตรงทิ้ง · คะแนน: สินค้าเดียวกัน 3 · สูตรเดียวกัน 2 · หน้ากว้างต่างไม่เกิน 1 ซม. 2
 * ใช้ได้เฉพาะงานที่ได้ ≥ 3 คะแนน (อย่างน้อยสินค้าเดียวกัน หรือ สูตร+หน้ากว้างตรง) · ≥ 2 งาน ถึงคิดยอดแนะนำ
 */
export function suggestFromHistory(
  ctx: { product_sku: string | null; bom_version: string | null; width_cm: number | null; uom: string | null },
  history: HistoryJob[], minJobs = 2,
): Suggestion {
  const jobs: ScoredJob[] = history
    .filter((h) => h.actual_per_unit > 0 && (!ctx.uom || !h.uom || sameUnit(ctx.uom, h.uom)))
    .map((h) => {
      let score = 0; const reasons: string[] = [];
      if (ctx.product_sku && h.product_sku === ctx.product_sku) { score += 3; reasons.push("สินค้าเดียวกัน"); }
      if (ctx.bom_version && h.bom_version && h.bom_version === ctx.bom_version) { score += 2; reasons.push(`สูตร ${h.bom_version}`); }
      if (ctx.width_cm && h.width_cm) {
        if (Math.abs(ctx.width_cm - h.width_cm) <= 1) { score += 2; reasons.push(`กว้าง ${Math.round(h.width_cm / 2.54)}"`); }
        else reasons.push(`กว้างต่าง (${Math.round(h.width_cm / 2.54)}")`);
      }
      if (h.source === "cut_check") reasons.push("ผลวัดหน้าคิดผ้า");
      const variance = h.std_per_unit && h.std_per_unit > 0 ? Math.round(((h.actual_per_unit - h.std_per_unit) / h.std_per_unit) * 1000) / 10 : null;
      return { ...h, variance_pct: variance, score, reasons };
    })
    .sort((a, b) => b.score - a.score || String(b.date ?? "").localeCompare(String(a.date ?? "")));
  const usable = jobs.filter((j) => j.score >= 3);
  if (usable.length < minJobs) {
    return { jobs, per_unit: null, basis: jobs.length === 0 ? "ยังไม่มีงานก่อนหน้าที่บันทึกใช้จริงครบ" : `มีงานเทียบได้ ${usable.length} งาน — น้อยเกินไป ยังไม่แนะนำยอด` };
  }
  const per = r4(median(usable.map((j) => j.actual_per_unit)));
  return { jobs, per_unit: per, basis: `ค่ากลางของ ${usable.length} งานที่ใกล้เคียง` };
}
