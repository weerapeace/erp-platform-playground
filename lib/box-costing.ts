/**
 * 💰 Box Studio — ต้นทุนกล่อง (รอบ 4 · เจ้าของเลือก 2026-12-20: ตารางราคา R1 หน้าข้อมูลหลัก + ข้อเสนอ 3 ค่าปั๊ม/ตั้งเครื่อง/เผื่อเสีย)
 *
 *   ราคาเป็นตารางที่ผู้ใช้กรอกเอง (box_cost_rates · ยังไม่เชื่อมระบบจัดซื้อ) — ข้อมูลอ่อนไหว: ดู = box_studio.cost_view · แก้ = box_studio.cost_edit
 *   1 แถว = 1 ราคา · ชนิด (kind) บอกหน่วยคิดเงิน:
 *     paper         กระดาษ          ต่อแผ่น  (ผูกวัสดุ + ขนาดแผ่น)
 *     print         ค่าพิมพ์          ต่อแผ่น
 *     print_setup   ค่าตั้งเครื่องพิมพ์   ต่อล็อต
 *     diecut        ค่าปั๊ม/ไดคัท      ต่อแผ่น
 *     diecut_setup  ค่าตั้งเครื่องปั๊ม    ต่อล็อต
 *     block_cut     ค่าบล็อก เส้นตัด    ต่อเมตร
 *     block_crease  ค่าบล็อก เส้นพับ    ต่อเมตร
 *     glue          ค่าปะกาว          ต่อชุด
 *     spoilage      เผื่อเสีย          % ของแผ่น (ปัดขึ้น) → แผ่นที่ซื้อ/พิมพ์/ปั๊ม = แผ่นตามผัง + เผื่อเสีย
 *   วัสดุว่าง = ใช้ได้ทุกวัสดุ · ชนิดที่มีหลายแถว (เช่น พิมพ์ 1 สี / 4 สี) ผู้ใช้เลือกแถวเองในแท็บ (ค่าเริ่ม = ลำดับน้อยสุด)
 *   ชนิดที่ไม่มีแถวเลย = ไม่คิด (ยกเว้นกระดาษ ขึ้นว่า "ยังไม่ตั้งราคา")
 *
 *   ใช้ที่: app/misc/box-studio/nesting-panel.tsx · app/api/box-studio/rates/* (ตรวจค่า) · เทสต์ lib/__tests__/box-nesting.test.ts
 */
import { round } from "@/lib/box-studio";

export const BOX_COST_VIEW = "box_studio.cost_view";
export const BOX_COST_EDIT = "box_studio.cost_edit";

export type RateKind = "paper" | "print" | "print_setup" | "diecut" | "diecut_setup" | "block_cut" | "block_crease" | "glue" | "spoilage";
export type RatePer = "sheet" | "lot" | "m" | "set" | "pct";
export const RATE_KINDS: Record<RateKind, { th: string; en: string; per: RatePer }> = {
  paper:        { th: "กระดาษ", en: "Board", per: "sheet" },
  print:        { th: "ค่าพิมพ์", en: "Printing", per: "sheet" },
  print_setup:  { th: "ตั้งเครื่องพิมพ์", en: "Print setup", per: "lot" },
  diecut:       { th: "ค่าปั๊ม/ไดคัท", en: "Die-cutting", per: "sheet" },
  diecut_setup: { th: "ตั้งเครื่องปั๊ม", en: "Die-cut setup", per: "lot" },
  block_cut:    { th: "บล็อก เส้นตัด", en: "Die block: cut", per: "m" },
  block_crease: { th: "บล็อก เส้นพับ", en: "Die block: crease", per: "m" },
  glue:         { th: "ค่าปะกาว", en: "Gluing", per: "set" },
  spoilage:     { th: "เผื่อเสีย", en: "Spoilage", per: "pct" },
};
export const RATE_KIND_ORDER = Object.keys(RATE_KINDS) as RateKind[];
export const PER_LABEL: Record<RatePer, { th: string; en: string }> = {
  sheet: { th: "แผ่น", en: "sheet" }, lot: { th: "ล็อต", en: "lot" }, m: { th: "เมตร", en: "m" }, set: { th: "ชุด", en: "set" }, pct: { th: "%", en: "%" },
};

export type CostRate = {
  id: string; kind: RateKind; name: string; name_en?: string | null;
  material?: string | null; sheet_w?: number | null; sheet_h?: number | null;
  price: number; sort_order?: number | null; is_active?: boolean | null;
};

/** ตรวจค่าแถวราคา (API ใช้ก่อนเขียน · partial = PATCH) */
export function validateRate(b: Record<string, unknown>, opts: { partial?: boolean } = {}): { ok: true } | { ok: false; errors: string[] } {
  const e: string[] = [];
  const has = (k: string) => k in b;
  if (!opts.partial || has("kind")) if (!RATE_KINDS[b.kind as RateKind]) e.push("เลือกชนิดราคา");
  if (!opts.partial || has("name")) if (!String(b.name ?? "").trim()) e.push("ใส่ชื่อรายการ");
  if (!opts.partial || has("price")) {
    const p = Number(b.price);
    if (b.price == null || !Number.isFinite(p) || p < 0) e.push("ราคาต้องเป็นตัวเลข 0 ขึ้นไป");
    else if (b.kind === "spoilage" && p > 100) e.push("เผื่อเสียต้องไม่เกิน 100%");
  }
  for (const k of ["sheet_w", "sheet_h"]) if (has(k) && b[k] != null && b[k] !== "") { const v = Number(b[k]); if (!Number.isFinite(v) || v < 50 || v > 5000) e.push("ขนาดแผ่นต้องอยู่ระหว่าง 50–5000 มม."); }
  if (!opts.partial && b.kind === "paper" && (!(Number(b.sheet_w) > 0) || !(Number(b.sheet_h) > 0))) e.push("ราคากระดาษต้องใส่ขนาดแผ่น (กว้าง × ยาว มม.)");
  return e.length ? { ok: false, errors: [...new Set(e)] } : { ok: true };
}

const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, "");
export const materialMatches = (r: Pick<CostRate, "material">, material: string) => !norm(r.material) || norm(r.material) === norm(material);
const sameSize = (r: CostRate, w: number, h: number) => Math.abs((r.sheet_w ?? 0) - w) <= 1 && Math.abs((r.sheet_h ?? 0) - h) <= 1;

/** แถวราคาที่ใช้ได้กับชนิดนี้ (เรียงลำดับ) — กระดาษต้องตรงขนาดแผ่นด้วย */
export function rateCandidates(rates: CostRate[], kind: RateKind, ctx: { material: string; sheetW: number; sheetH: number }): CostRate[] {
  return rates
    .filter((r) => r.is_active !== false && r.kind === kind && materialMatches(r, ctx.material) && (kind !== "paper" || sameSize(r, ctx.sheetW, ctx.sheetH)))
    .sort((a, b) => (norm(b.material) ? 1 : 0) - (norm(a.material) ? 1 : 0) || (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.name.localeCompare(b.name));
}

/** ขนาดแผ่นที่มีราคากระดาษของวัสดุนี้ (ไว้เติมรายการขนาดแผ่น) */
export function paperSizes(rates: CostRate[], material: string): { w: number; h: number; label: string }[] {
  return rates.filter((r) => r.is_active !== false && r.kind === "paper" && materialMatches(r, material) && (r.sheet_w ?? 0) > 0 && (r.sheet_h ?? 0) > 0)
    .map((r) => ({ w: Number(r.sheet_w), h: Number(r.sheet_h), label: r.name }));
}

export type CostInput = {
  sets: number;
  sheets: number;            // แผ่นตามผัง (ยังไม่เผื่อเสีย)
  sheetW: number; sheetH: number;
  material: string;
  blockCutM: number; blockCreaseM: number;   // ความยาวเส้นบนบล็อก (เมตร)
  pick?: Partial<Record<RateKind, string>>;  // id แถวที่ผู้ใช้เลือก (ชนิดที่มีหลายแถว)
};
export type CostLine = { kind: RateKind; qty: number; per: RatePer; price: number; amount: number; rateId: string | null; rateName: string; missing: boolean; options: { id: string; name: string }[] };
export type CostResult = { lines: CostLine[]; spoilPct: number; extraSheets: number; sheetsTotal: number; lot: number; perSet: number; missing: RateKind[] };

export function computeCost(rates: CostRate[], i: CostInput): CostResult {
  const ctx = { material: i.material, sheetW: i.sheetW, sheetH: i.sheetH };
  const pickOf = (kind: RateKind) => {
    const cand = rateCandidates(rates, kind, ctx);
    const chosen = cand.find((r) => r.id === i.pick?.[kind]) ?? cand[0] ?? null;
    return { chosen, options: cand.map((r) => ({ id: r.id, name: r.name })) };
  };
  const sp = pickOf("spoilage");
  const spoilPct = sp.chosen ? Math.max(0, Math.min(100, Number(sp.chosen.price) || 0)) : 0;
  const extraSheets = Math.ceil((i.sheets * spoilPct) / 100 - 1e-9);
  const sheetsTotal = i.sheets + extraSheets;
  const qtyOf: Record<Exclude<RateKind, "spoilage">, number> = {
    paper: sheetsTotal, print: sheetsTotal, print_setup: 1, diecut: sheetsTotal, diecut_setup: 1,
    block_cut: round(i.blockCutM, 2), block_crease: round(i.blockCreaseM, 2), glue: i.sets,
  };
  const lines: CostLine[] = [];
  const missing: RateKind[] = [];
  for (const kind of RATE_KIND_ORDER) {
    if (kind === "spoilage") continue;
    const { chosen, options } = pickOf(kind);
    if (!chosen && kind !== "paper") continue;
    if (!chosen) missing.push(kind);
    const price = chosen ? Number(chosen.price) || 0 : 0;
    const qty = qtyOf[kind];
    lines.push({ kind, qty, per: RATE_KINDS[kind].per, price, amount: round(qty * price, 2), rateId: chosen?.id ?? null, rateName: chosen?.name ?? "", missing: !chosen, options });
  }
  const lot = round(lines.reduce((s, l) => s + l.amount, 0), 2);
  return { lines, spoilPct, extraSheets, sheetsTotal, lot, perSet: i.sets > 0 ? round(lot / i.sets, 4) : 0, missing };
}
