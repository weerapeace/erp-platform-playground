/**
 * กติกากลาง "เทียบใบสั่งผลิต ↔ ใบสั่งขาย" — แดชบอร์ดผลิต (เจ้าของเลือกจาก widget 2026-12-10)
 *
 *   งานของแบรนด์ลูกค้า (brands.is_customer_job — รวม "อื่นๆ") ใบสั่งผลิตกับใบสั่งขายต้องตรงกัน "เป๊ะ"
 *   ไฟล์ pure (ไม่แตะฐานข้อมูล) — API `GET /api/mo/so-match` ดึงข้อมูลแล้วส่งมาจัดกอง · มีเทสต์ lib/__tests__/mo-so-match.test.ts
 *   ยอดต่อรายการใช้ของกลาง lib/mo-so-rule (soLineProgress / soLineQtyState) — ไม่คิดซ้ำเอง
 *
 * กอง:
 *   noso     ใบสั่งผลิตของลูกค้า ยังไม่ผูกใบสั่งขาย (และยังส่งไม่ครบ)
 *   shipped  ใบสั่งผลิตของลูกค้า ไม่ผูกใบสั่งขาย แต่ออกบิลส่งครบแล้ว (ใบเก่า — แยกกองไว้ดู)
 *   nomo     รายการในใบสั่งขาย (ยังไม่ส่ง) ที่ยังไม่มีใบสั่งผลิต
 *   qty      รายการที่เปิดผลิตแล้ว แต่จำนวนไม่เท่าที่ลูกค้าสั่ง (ขาด/เกิน)
 *   nobrand  ใบสั่งผลิตที่สินค้ายังไม่มีแบรนด์ (ระบบตัดสินไม่ได้ว่าต้องมีใบสั่งขายไหม)
 *   broken   ผูกไม่ตรง: ฝั่งหนึ่งยกเลิกแล้วอีกฝั่งยังเดิน · ใบสั่งผลิตผูกใบสั่งขายแต่รหัสไม่ตรงรายการไหน
 *   ok       ตรงกัน
 *   ignored  กด "ไม่ต้องตรวจ" ไว้ (พร้อมเหตุผล · กดคืนได้)
 */
import { soLineProgress, soLineQtyState } from "@/lib/mo-so-rule";

export type MatchPile = "noso" | "nomo" | "qty" | "nobrand" | "broken" | "shipped" | "ok" | "ignored";
export const MATCH_PILES: MatchPile[] = ["noso", "nomo", "qty", "nobrand", "broken", "shipped", "ok", "ignored"];

/** ป้ายกอง 2 ภาษา (เรียกตอน render) */
export function pileLabel(p: MatchPile, t: (th: string, en: string) => string): string {
  switch (p) {
    case "noso": return t("ไม่มีใบสั่งขาย", "No sales order");
    case "nomo": return t("สั่งแล้วยังไม่เปิดผลิต", "Ordered, not in production");
    case "qty": return t("จำนวนไม่ตรง", "Quantity mismatch");
    case "nobrand": return t("ไม่มีแบรนด์", "No brand");
    case "broken": return t("ผูกไม่ตรง / ยกเลิกไม่พร้อมกัน", "Broken link / cancelled one side");
    case "shipped": return t("ส่งครบแล้ว (ไม่ได้ผูก)", "Fully shipped (unlinked)");
    case "ok": return t("ตรงกัน", "Matched");
    case "ignored": return t("ไม่ต้องตรวจ", "Ignored");
  }
}

export type MoIn = {
  id: string; mo_no: string; product_sku: string | null; product_name: string | null; qty: number;
  status: string | null; due_date: string | null; is_active: boolean | null;
  so_order_id: string | null; so_order_no: string | null;
};
export type BrandIn = { brand_name: string; is_customer_job: boolean } | null;
export type SoOrderIn = {
  id: string; order_no: string | null; status: string | null; customer_name: string | null;
  due_date: string | null; merged_into_id?: string | null;
};
export type SoLineIn = {
  id: string; order_id: string; sku: string | null; product_name: string | null; qty: number;
  due_date: string | null; mo_id: string | null; mo_no: string | null;
};
export type IgnoreIn = { issue_key: string; reason: string; created_by_name: string | null; created_at: string };

export type MatchSuggest = { so_order_id: string; so_order_no: string | null; so_line_id: string; customer_name: string | null; remaining: number };

export type MatchRow = {
  /** คีย์ปัญหา (ใช้กับ "ไม่ต้องตรวจ") — mo:<id> หรือ sol:<so_order_id>:<sku> */
  key: string;
  pile: MatchPile;
  /** กองจริงก่อนถูกกด "ไม่ต้องตรวจ" */
  was: MatchPile;
  kind: "mo" | "so_line";
  sku: string | null;
  product_name: string | null;
  brand_name: string | null;
  mo_id: string | null; mo_no: string | null; mo_nos: string[];
  so_order_id: string | null; so_order_no: string | null; so_line_id: string | null; so_status: string | null;
  customer_name: string | null;
  /** ลูกค้าสั่ง (รายการใบสั่งขาย) */
  ordered: number | null;
  /** เปิดผลิตแล้ว (รวมทุกใบสั่งผลิตของรายการ) / จำนวนในใบสั่งผลิต */
  opened: number;
  /** ออกบิลส่งแล้ว (mo_sales_links) */
  shipped: number;
  due_date: string | null;
  /** เหตุผลสั้น ๆ ว่าทำไมอยู่กองนี้ (2 ภาษา) */
  note_th: string; note_en: string;
  /** ใบสั่งขายที่น่าจะใช่ (รหัสตรง · ยังเปิดผลิตไม่ครบ) — ให้กดยืนยันผูก */
  suggest: MatchSuggest | null;
  /** รายการรหัสใกล้เคียง (ต่างแค่ไซซ์) — โชว์ให้ตรวจเอง ไม่ผูกให้ */
  near: string | null;
  ignored: { reason: string; by: string | null; at: string } | null;
};

const EPS = 0.0001;
export const normSku = (s: string | null | undefined): string => String(s ?? "").trim().toUpperCase();

/** ตัดไซซ์ออกจากรหัส (CTL008S-01-2 ≈ CTL008XS-01-2) — ใช้แค่ชี้ "รหัสใกล้เคียง" ไม่ใช้ผูกจริง */
export function sizelessSku(s: string | null | undefined): string {
  return normSku(s).replace(/(\d)(XXXL|XXL|XL|XS|S|M|L)(?=-|$)/g, "$1").replace(/-(XXXL|XXL|XL|XS|S|M|L)(?=-|$)/g, "");
}

export const moIssueKey = (moId: string) => `mo:${moId}`;
export const lineIssueKey = (orderId: string, sku: string | null) => `sol:${orderId}:${normSku(sku)}`;

export function classifyMoSoMatch(input: {
  mos: MoIn[];
  brandOfSku: Map<string, BrandIn>;
  orders: SoOrderIn[];
  lines: SoLineIn[];
  /** ออกบิลแล้วกี่ชิ้นต่อใบสั่งผลิต (mo_id → qty) */
  shippedByMo: Map<string, number>;
  ignores: IgnoreIn[];
}): { rows: MatchRow[]; counts: Record<MatchPile, number> } {
  const { mos, brandOfSku, orders, lines, shippedByMo, ignores } = input;
  const orderById = new Map(orders.map((o) => [o.id, o]));
  const moById = new Map(mos.map((m) => [m.id, m]));
  const brandOf = (sku: string | null): BrandIn => brandOfSku.get(normSku(sku)) ?? brandOfSku.get(String(sku ?? "").trim()) ?? null;
  const rows: MatchRow[] = [];
  const base = (r: Partial<MatchRow> & Pick<MatchRow, "key" | "pile" | "kind">): MatchRow => ({
    was: r.pile, sku: null, product_name: null, brand_name: null, mo_id: null, mo_no: null, mo_nos: [],
    so_order_id: null, so_order_no: null, so_line_id: null, so_status: null, customer_name: null,
    ordered: null, opened: 0, shipped: 0, due_date: null, note_th: "", note_en: "", suggest: null, near: null, ignored: null, ...r,
  });

  // ── ฝั่งใบสั่งขาย: ทุกใบที่ยังไม่ยกเลิก → ยอดต่อรายการ ───────────────
  const liveOrderIds = new Set(orders.filter((o) => o.status !== "cancelled").map((o) => o.id));
  const linesByOrder = new Map<string, SoLineIn[]>();
  for (const l of lines) if (liveOrderIds.has(l.order_id)) (linesByOrder.get(l.order_id) ?? linesByOrder.set(l.order_id, []).get(l.order_id)!).push(l);
  const activeMosByOrder = new Map<string, MoIn[]>();
  for (const m of mos) if (m.is_active !== false && m.so_order_id) (activeMosByOrder.get(m.so_order_id) ?? activeMosByOrder.set(m.so_order_id, []).get(m.so_order_id)!).push(m);

  /** รายการที่ยังเปิดผลิตไม่ครบ (ไว้เดาคู่ให้ใบสั่งผลิตที่ไม่มีใบสั่งขาย) */
  const openSlots: { line: SoLineIn; order: SoOrderIn; remaining: number }[] = [];

  for (const [orderId, ls] of linesByOrder) {
    const order = orderById.get(orderId)!;
    const omos = activeMosByOrder.get(orderId) ?? [];
    const { byLine, orphans } = soLineProgress(
      ls.map((l) => ({ id: l.id, sku: l.sku, qty: Number(l.qty) || 0, mo_id: l.mo_id && moById.get(l.mo_id)?.is_active !== false ? l.mo_id : null })),
      omos.map((m) => ({ id: m.id, mo_no: m.mo_no, product_sku: m.product_sku, qty: Number(m.qty) || 0, status: m.status, shipped: shippedByMo.get(m.id) ?? 0 })),
    );
    for (const l of ls) {
      const p = byLine[l.id];
      const st = soLineQtyState(p);
      const deadMo = l.mo_id ? moById.get(l.mo_id) : undefined;
      const common = {
        kind: "so_line" as const, key: lineIssueKey(orderId, l.sku), sku: l.sku, product_name: l.product_name,
        brand_name: brandOf(l.sku)?.brand_name ?? null, so_order_id: orderId, so_order_no: order.order_no, so_line_id: l.id,
        so_status: order.status, customer_name: order.customer_name, ordered: p.ordered, opened: p.opened, shipped: p.shipped,
        mo_nos: p.mos.map((m) => m.mo_no), mo_id: p.mos[0]?.id ?? null, mo_no: p.mos[0]?.mo_no ?? null,
        due_date: l.due_date ?? order.due_date,
      };
      if (st === "none" && deadMo && deadMo.is_active === false && order.status !== "shipped") {
        rows.push(base({ ...common, pile: "broken", mo_no: deadMo.mo_no, mo_nos: [deadMo.mo_no],
          note_th: `ใบสั่งผลิต ${deadMo.mo_no} ถูกยกเลิกแล้ว แต่ใบสั่งขายยังรออยู่`,
          note_en: `${deadMo.mo_no} was cancelled but the sales order is still waiting` }));
        continue;
      }
      if (st === "none") {
        if (order.status === "shipped") continue;   // ส่งของไปแล้ว (ขายจากสต๊อก) — ไม่ต้องมีใบสั่งผลิต
        rows.push(base({ ...common, pile: "nomo", note_th: "ลูกค้าสั่งแล้ว ยังไม่มีใบสั่งผลิต", note_en: "Ordered but no production order yet" }));
        openSlots.push({ line: l, order, remaining: p.ordered });
        continue;
      }
      if (st === "under" || st === "over") {
        const diff = Math.abs(p.opened - p.ordered);
        rows.push(base({ ...common, pile: "qty",
          note_th: st === "under" ? `ขาด ${fmtN(diff)}` : `เกิน ${fmtN(diff)}`,
          note_en: st === "under" ? `Short by ${fmtN(diff)}` : `Over by ${fmtN(diff)}` }));
        if (st === "under" && order.status !== "shipped") openSlots.push({ line: l, order, remaining: p.ordered - p.opened });
        continue;
      }
      rows.push(base({ ...common, pile: "ok", note_th: "ตรงกัน", note_en: "Matched" }));
    }
    for (const o of orphans) {
      const m = moById.get(o.id)!;
      rows.push(base({ kind: "mo", key: moIssueKey(m.id), pile: "broken", sku: m.product_sku, product_name: m.product_name,
        brand_name: brandOf(m.product_sku)?.brand_name ?? null, mo_id: m.id, mo_no: m.mo_no, mo_nos: [m.mo_no],
        so_order_id: orderId, so_order_no: order.order_no, so_status: order.status, customer_name: order.customer_name,
        opened: Number(m.qty) || 0, shipped: shippedByMo.get(m.id) ?? 0, due_date: m.due_date,
        note_th: `ผูกใบสั่งขาย ${order.order_no ?? ""} แต่ไม่มีรายการรหัส ${m.product_sku ?? "-"}`,
        note_en: `Linked to ${order.order_no ?? ""} but no line with code ${m.product_sku ?? "-"}` }));
    }
  }

  // ── ฝั่งใบสั่งผลิต ───────────────────────────────────────────
  for (const m of mos) {
    if (m.is_active === false) continue;
    const brand = brandOf(m.product_sku);
    const shipped = shippedByMo.get(m.id) ?? 0;
    const common = {
      kind: "mo" as const, key: moIssueKey(m.id), sku: m.product_sku, product_name: m.product_name, brand_name: brand?.brand_name ?? null,
      mo_id: m.id, mo_no: m.mo_no, mo_nos: [m.mo_no], opened: Number(m.qty) || 0, shipped, due_date: m.due_date,
    };
    if (m.so_order_id) {
      const o = orderById.get(m.so_order_id);
      if (!o || o.status === "cancelled") {
        rows.push(base({ ...common, pile: "broken", so_order_id: m.so_order_id, so_order_no: m.so_order_no, so_status: o?.status ?? null,
          customer_name: o?.customer_name ?? null,
          note_th: o ? `ใบสั่งขาย ${o.order_no ?? ""} ถูกยกเลิก${o.merged_into_id ? " (รวมเข้าใบอื่น)" : ""} แต่ใบสั่งผลิตยังเดินอยู่` : "ใบสั่งขายที่ผูกไว้หาไม่เจอ",
          note_en: o ? `Sales order ${o.order_no ?? ""} was cancelled${o.merged_into_id ? " (merged)" : ""} but production is still active` : "Linked sales order not found" }));
      }
      continue;   // ผูกแล้ว → ตรวจจำนวนที่ฝั่งรายการใบสั่งขาย
    }
    if (!brand) {
      rows.push(base({ ...common, pile: "nobrand", note_th: "สินค้ายังไม่มีแบรนด์", note_en: "Product has no brand" }));
      continue;
    }
    if (!brand.is_customer_job) continue;   // แบรนด์ของเราเอง — ไม่บังคับใบสั่งขาย
    const qty = Number(m.qty) || 0;
    if (qty > EPS && shipped + EPS >= qty) {
      rows.push(base({ ...common, pile: "shipped", note_th: `ออกบิลส่งครบ ${fmtN(shipped)} ชิ้นแล้ว`, note_en: `Billed in full (${fmtN(shipped)})` }));
      continue;
    }
    // เดาคู่: รายการรหัสเดียวกันที่ยังเปิดผลิตไม่ครบ (จำนวนเท่ากันก่อน → ใบเก่าก่อน)
    const sku = normSku(m.product_sku);
    const cands = openSlots.filter((s) => normSku(s.line.sku) === sku && s.remaining > EPS)
      .sort((a, b) => Number(Math.abs(a.remaining - qty) > EPS) - Number(Math.abs(b.remaining - qty) > EPS) || String(a.order.order_no ?? "").localeCompare(String(b.order.order_no ?? "")));
    const best = cands[0];
    const nearSlot = best ? null : openSlots.find((s) => normSku(s.line.sku) !== sku && sizelessSku(s.line.sku) === sizelessSku(m.product_sku));
    rows.push(base({ ...common, pile: "noso",
      note_th: shipped > EPS ? `ยังไม่มีใบสั่งขาย · ออกบิลแล้ว ${fmtN(shipped)}/${fmtN(qty)}` : "ยังไม่มีใบสั่งขาย",
      note_en: shipped > EPS ? `No sales order · billed ${fmtN(shipped)}/${fmtN(qty)}` : "No sales order",
      suggest: best ? { so_order_id: best.order.id, so_order_no: best.order.order_no, so_line_id: best.line.id, customer_name: best.order.customer_name, remaining: best.remaining } : null,
      near: nearSlot ? `${nearSlot.order.order_no ?? ""} · ${nearSlot.line.sku ?? ""}` : null }));
  }

  // ── "ไม่ต้องตรวจ" ────────────────────────────────────────────
  const ig = new Map(ignores.map((i) => [i.issue_key, i]));
  for (const r of rows) {
    const i = r.pile !== "ok" ? ig.get(r.key) : undefined;
    if (i) { r.ignored = { reason: i.reason, by: i.created_by_name, at: i.created_at }; r.pile = "ignored"; }
  }

  const counts = Object.fromEntries(MATCH_PILES.map((p) => [p, 0])) as Record<MatchPile, number>;
  for (const r of rows) counts[r.pile]++;
  return { rows, counts };
}

function fmtN(v: number): string { return (Math.round(v * 100) / 100).toLocaleString("en-US"); }
