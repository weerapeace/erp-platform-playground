/**
 * เทียบยอดกับโปรแกรมเดิม (หน้าสต๊อกรวม · เจ้าของเลือก 2026-12-03 ข้อ 4) — อ่านอย่างเดียว ไม่ต้องใช้รหัส/API key
 *   Louis Montini = Zort · IG International = BigSeller → อัปโหลดไฟล์ Export (รหัส + ยอด) → เทียบกับคลังออนไลน์ในระบบ
 *   หา SKU: รหัสตรง (ไม่สนตัวพิมพ์/ช่องว่าง) → คู่รหัสที่หน้าซิงค์สต๊อก BigSeller เคยจับไว้ (platform='bigseller')
 *   สรุปล่าสุดต่อโปรแกรม = ui_config stock_compare_last (เช็กลิสต์ก่อนย้ายระบบใช้ % ตรง)
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ONLINE_WAREHOUSE_CODE } from "@/lib/online-stock-server";
import { fetchAllPages } from "@/lib/fetch-all";
import { STOCK_SHOP_LABEL } from "@/lib/online-stock";
import { suggestSku, normalizeShopCode, slashlessKey, engraveBase, type MatchSku, type MatchConfidence } from "@/lib/online-stock-match";
import { baseOfCode } from "@/lib/product-listing-context";
import { loadShopVariants, loadEngraveRules } from "@/lib/online-stock-match-server";
import { loadSoldMap } from "@/lib/sku-sale-signal-server";
import { listingState } from "@/lib/sku-auto-match";
import { isSkipped, pctSame, recommendDecision, type Decision } from "@/lib/stock-compare-decision";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
export const COMPARE_KEY = "stock_compare_last";
export const COMPARE_TOOLS = ["zort", "bigseller"] as const;
export type CompareTool = (typeof COMPARE_TOOLS)[number];

export type CompareSuggestion = { sku_id: string; code: string; color: string | null; confidence: MatchConfidence; why: string; why_en: string };
export type CompareRow = {
  code: string; sku_id: string | null; sku_code: string | null; erp: number | null; ext: number; diff: number | null; status: "same" | "diff" | "no_sku";
  /** ชื่อสินค้าจากไฟล์ (ข้อ 4) */
  name?: string | null;
  /** คำตัดสินที่บันทึกไว้ (ข้อ 1) */
  decision?: Decision | null;
  /** หลักฐาน + คำแนะนำ + SKU ที่เดา (เฉพาะ no_sku · ข้อ 2, 6) */
  shops?: string[]; open?: boolean; sold_30?: number; recommend?: "use" | "stop"; suggestion?: CompareSuggestion | null;
};
export type CompareSummary = {
  tool: CompareTool; at: string; by: string | null; file: string | null; total: number; same: number; diff: number;
  /** ไม่พบ SKU ที่ยังไม่ได้ตัดออก (ยังไม่ตัดสิน / ยังใช้แต่ยังไม่จับคู่ / ไว้ก่อน) */
  no_sku: number;
  /** % ตรง คิดจากรายการที่ไม่ได้ตัดออก (เลิกขาย/ไม่ใช่สินค้า ไม่นับ) */
  pct_same: number;
  /** ตัดออกแล้ว (เลิกขาย + ไม่ใช่สินค้าขาย) */
  skipped?: number;
};

/**
 * หา SKU จากรหัสในไฟล์โปรแกรมเดิม (ใช้ร่วม: เทียบยอด + ตั้งสต๊อกกลางเติมจากไฟล์ · lib/stock-migration-server)
 *   รหัสตรง (ไม่สนตัวพิมพ์/ช่องว่าง · SKU ที่ใช้อยู่ชนะ) → คู่รหัสที่หน้าซิงค์สต๊อก BigSeller เคยจับไว้
 *   key ของแผนที่ = รหัสตัวพิมพ์ใหญ่ (trim)
 */
export async function resolveExternalCodes(admin: Admin, codes: string[], opts?: { /** ใส่ = ใช้คู่ที่จับไว้ตอนเทียบยอด (คำตัดสิน "ยังใช้" + SKU) ด้วย */ tool?: CompareTool }) {
  const orig = new Map<string, string>();
  for (const c of codes) { const code = String(c ?? "").trim(); if (code && !orig.has(code.toUpperCase())) orig.set(code.toUpperCase(), code); }
  const keys = [...orig.keys()];
  const byCode = new Map<string, { id: string; code: string }>();
  for (const c of chunks(keys, 300)) {
    const variants = [...new Set(c.flatMap((k) => [k, orig.get(k)!]))];
    const { data } = await admin.from("skus_v2").select("id, code, is_active").in("code", variants);
    for (const s of (data ?? []) as { id: string; code: string; is_active: boolean | null }[]) { const k = s.code.trim().toUpperCase(); if (!byCode.has(k) || s.is_active !== false) byCode.set(k, s); }
  }
  // คู่รหัสจากหน้าซิงค์สต๊อก BigSeller (รหัสในโปรแกรมเดิม → SKU)
  const viaMap = new Map<string, string>();
  const missing = keys.filter((k) => !byCode.has(k));
  for (const c of chunks(missing, 200)) {
    const variants = [...new Set(c.flatMap((k) => [k, orig.get(k)!]))];
    const { data } = await admin.from("marketplace_sku_mappings").select("marketplace_sku, sku_id").eq("platform", "bigseller").in("marketplace_sku", variants).not("sku_id", "is", null);
    for (const m of (data ?? []) as { marketplace_sku: string; sku_id: string }[]) viaMap.set(m.marketplace_sku.trim().toUpperCase(), m.sku_id);
  }
  // คู่ที่จับไว้จากแท็บเทียบโปรแกรมเดิม (คำตัดสิน "ยังใช้" + SKU)
  if (opts?.tool) for (const c of chunks(missing.filter((k) => !viaMap.has(k)), 300)) {
    const { data } = await admin.from("stock_compare_decisions").select("code_key, sku_id").eq("tool", opts.tool).eq("decision", "use").in("code_key", c).not("sku_id", "is", null);
    for (const d of (data ?? []) as { code_key: string; sku_id: string }[]) viaMap.set(d.code_key, d.sku_id);
  }
  const idCode = new Map<string, string>();
  for (const c of chunks([...new Set(viaMap.values())], 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("id", c); for (const s of (data ?? []) as { id: string; code: string }[]) idCode.set(s.id, s.code); }
  /** รหัสในไฟล์ → SKU (หรือ null) */
  const skuOf = (code: string): { id: string; code: string | null } | null => {
    const k = String(code ?? "").trim().toUpperCase();
    const s = byCode.get(k); if (s) return s;
    const id = viaMap.get(k); return id ? { id, code: idCode.get(id) ?? null } : null;
  };
  return { byCode, viaMap, idCode, skuOf };
}

/** คำตัดสินที่บันทึกไว้ของรหัสชุดนี้ (key = รหัสตัวพิมพ์ใหญ่) */
export async function loadDecisions(admin: Admin, tool: CompareTool, keys: string[]): Promise<Map<string, { decision: Decision; sku_id: string | null }>> {
  const out = new Map<string, { decision: Decision; sku_id: string | null }>();
  for (const c of chunks(keys, 300)) {
    const { data, error } = await admin.from("stock_compare_decisions").select("code_key, decision, sku_id").eq("tool", tool).in("code_key", c);
    if (error) throw new Error(error.message);
    for (const d of (data ?? []) as { code_key: string; decision: Decision; sku_id: string | null }[]) out.set(d.code_key, { decision: d.decision, sku_id: d.sku_id });
  }
  return out;
}

/**
 * หลักฐาน "ยังใช้อยู่ไหม" + SKU ที่เดา ของรหัสที่ไม่พบ SKU (ข้อ 2, 6)
 *   อยู่บนร้าน = รหัสตัวเลือกบนร้าน (ตัวโหลดเดียวกับแท็บจับคู่รหัสร้าน) · ขาย 30 วัน = ออเดอร์จากร้าน · เดา = กติกาจับคู่รหัสร้าน (suggestSku)
 */
async function evidenceFor(admin: Admin, codes: string[]): Promise<Map<string, { shops: string[]; open: boolean; sold_30: number; suggestion: CompareSuggestion | null }>> {
  const keyOf = (c: string) => normalizeShopCode(c).toUpperCase();
  const want = new Set(codes.map(keyOf));
  const [variants, sold, engrave] = await Promise.all([loadShopVariants(admin), loadSoldMap(admin, 30), loadEngraveRules(admin)]);
  const onShop = new Map<string, { shops: Set<string>; open: boolean }>();
  for (const v of variants.values()) {
    const k = keyOf(v.code); if (!want.has(k)) continue;
    const cur = onShop.get(k) ?? { shops: new Set<string>(), open: false };
    cur.shops.add(STOCK_SHOP_LABEL[v.shop]); if (listingState(v.listing_status) === "open") cur.open = true;
    onShop.set(k, cur);
  }
  const sold30 = new Map<string, number>();
  for (const [k, s] of sold) { const code = keyOf(k.slice(k.indexOf("|") + 1)); if (want.has(code)) sold30.set(code, (sold30.get(code) ?? 0) + (s.qty30 ?? s.qty)); }

  // SKU ที่อาจใช่: รหัส · ตัดตัวอักษรไซซ์ท้าย · รหัสสลักชื่อ · รหัสที่มี /เลข
  type Sku = { id: string; code: string; color_th: string | null; parent_sku_id: string | null; is_active: boolean | null };
  const look = new Set<string>();
  for (const c of codes) { const n = normalizeShopCode(c); look.add(n); look.add(n.toUpperCase()); const b = baseOfCode(n); if (b) look.add(b); const e = engraveBase(n, engrave); if (e) look.add(e.base); }
  const toM = (s: Sku): MatchSku => ({ id: s.id, code: s.code, color: s.color_th, parent_id: s.parent_sku_id });
  const byCode = new Map<string, MatchSku>();
  for (const c of chunks([...look], 300)) {
    const { data } = await admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").in("code", c);
    for (const s of (data ?? []) as Sku[]) if (!byCode.has(s.code) || s.is_active !== false) byCode.set(s.code, toM(s));
  }
  const slashRows = await fetchAllPages<Sku>((a, b) => admin.from("skus_v2").select("id, code, color_th, parent_sku_id, is_active").like("code", "%/%").eq("is_active", true).order("id", { ascending: true }).range(a, b) as unknown as PromiseLike<{ data: Sku[] | null; error: unknown }>);
  const bySlashless = new Map<string, MatchSku>();
  for (const s of slashRows) { const k = slashlessKey(s.code); if (k !== s.code.toUpperCase() && !bySlashless.has(k)) bySlashless.set(k, toM(s)); }

  const out = new Map<string, { shops: string[]; open: boolean; sold_30: number; suggestion: CompareSuggestion | null }>();
  for (const c of codes) {
    const k = keyOf(c); const sh = onShop.get(k);
    const sug = suggestSku(c, null, byCode, [], bySlashless, engrave);
    out.set(c.trim().toUpperCase(), {
      shops: sh ? [...sh.shops] : [], open: !!sh?.open, sold_30: sold30.get(k) ?? 0,
      suggestion: sug ? { sku_id: sug.sku.id, code: sug.sku.code, color: sug.sku.color, confidence: sug.confidence, why: sug.why, why_en: sug.why_en } : null,
    });
  }
  return out;
}

export async function compareExternal(admin: Admin, opts: { tool: CompareTool; rows: { code: string; qty: number; name?: string | null }[]; file?: string | null; actor: { name: string | null } }): Promise<{ rows: CompareRow[]; summary: CompareSummary }> {
  // รวมรหัสซ้ำในไฟล์ (หลายคลังในโปรแกรมเดิม = รวมยอด)
  const ext = new Map<string, { code: string; qty: number; name: string | null }>();
  for (const r of opts.rows) {
    const code = String(r.code ?? "").trim(); if (!code) continue;
    const k = code.toUpperCase();
    const cur = ext.get(k);
    ext.set(k, { code: cur?.code ?? code, qty: (cur?.qty ?? 0) + (Number(r.qty) || 0), name: cur?.name || (r.name ? String(r.name).trim().slice(0, 200) : null) });
  }
  const keys = [...ext.keys()];
  const [{ byCode, viaMap, idCode }, decisions] = await Promise.all([
    resolveExternalCodes(admin, keys.map((k) => ext.get(k)!.code), { tool: opts.tool }),
    loadDecisions(admin, opts.tool, keys),
  ]);
  const mappedIds = [...new Set(viaMap.values())];
  // ยอดคลังออนไลน์
  const { data: wh } = await admin.from("erp_playground_warehouses").select("id").eq("code", ONLINE_WAREHOUSE_CODE).maybeSingle();
  const whId = (wh as { id?: string } | null)?.id;
  const skuIds = [...new Set([...byCode.values()].map((s) => s.id).concat(mappedIds))];
  const bal = new Map<string, number>();
  if (whId) for (const c of chunks(skuIds, 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", whId).in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string | null }[]) bal.set(b.product_id, Number(b.qty_on_hand) || 0);
  }
  const rows: CompareRow[] = keys.map((k): CompareRow => {
    const e = ext.get(k)!;
    const s = byCode.get(k); const mid = s ? null : viaMap.get(k);
    const id = s?.id ?? mid ?? null;
    const decision = decisions.get(k)?.decision ?? null;
    if (!id) return { code: e.code, name: e.name, decision, sku_id: null, sku_code: null, erp: null, ext: e.qty, diff: null, status: "no_sku" };
    const erp = bal.get(id) ?? 0;
    return { code: e.code, name: e.name, decision, sku_id: id, sku_code: s?.code ?? idCode.get(id) ?? null, erp, ext: e.qty, diff: erp - e.qty, status: erp === e.qty ? "same" : "diff" };
  });
  // หลักฐาน + เดา SKU เฉพาะตัวที่ยังต้องตัดสิน (ตัดออกแล้วไม่ต้องโหลด)
  const open = rows.filter((r) => r.status === "no_sku" && !isSkipped(r.decision));
  if (open.length) {
    const ev = await evidenceFor(admin, open.map((r) => r.code));
    for (const r of open) { const x = ev.get(r.code.toUpperCase()); if (!x) continue; Object.assign(r, x, { recommend: recommendDecision(r.ext, x) }); }
  }
  const noSkuRank = (r: CompareRow) => (isSkipped(r.decision) ? 3 : r.decision === "later" ? 2 : r.decision === "use" ? 1 : 0);
  rows.sort((a, b) => (a.status === b.status
    ? (a.status === "no_sku" ? noSkuRank(a) - noSkuRank(b) || (b.sold_30 ?? 0) - (a.sold_30 ?? 0) || (b.shops?.length ?? 0) - (a.shops?.length ?? 0) || b.ext - a.ext : Math.abs(b.diff ?? 0) - Math.abs(a.diff ?? 0))
    : a.status === "diff" ? -1 : b.status === "diff" ? 1 : a.status === "no_sku" ? 1 : -1));
  const same = rows.filter((r) => r.status === "same").length, diff = rows.filter((r) => r.status === "diff").length;
  const skipped = rows.filter((r) => r.status === "no_sku" && isSkipped(r.decision)).length;
  const noSku = rows.filter((r) => r.status === "no_sku").length - skipped;
  const summary: CompareSummary = { tool: opts.tool, at: new Date().toISOString(), by: opts.actor.name, file: opts.file ?? null, total: rows.length, same, diff, no_sku: noSku, skipped, pct_same: pctSame(same, rows.length, skipped) };
  const { data: prev } = await admin.from("ui_config").select("value").eq("key", COMPARE_KEY).maybeSingle();
  const all = { ...(((prev as { value?: Record<string, CompareSummary> } | null)?.value) ?? {}), [opts.tool]: summary };
  await admin.from("ui_config").upsert({ key: COMPARE_KEY, value: all, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return { rows, summary };
}

export type DecisionSave = { code: string; decision: Decision | null; sku_id?: string | null; name?: string | null };
const DECISION_TH: Record<Decision, string> = { use: "ยังใช้", stop: "เลิกขายแล้ว", non: "ไม่ใช่สินค้าขาย", later: "ไว้ก่อน" };

/**
 * บันทึกคำตัดสินหลายรหัส (decision null = ล้าง → กลับเป็นยังไม่ตัดสิน) — คืนค่าก่อนแก้ไว้ย้อนกลับ + changes ไว้ลงประวัติ
 *   ยังใช้ + sku_id = จับคู่ (เทียบรอบหน้านับเป็นตรง/ไม่ตรงตามยอด)
 */
export async function saveDecisions(admin: Admin, tool: CompareTool, list: DecisionSave[], actor: { name: string | null }): Promise<{ saved: number; previous: DecisionSave[]; changes: { field: string; old: unknown; new: unknown }[] }> {
  const items = new Map<string, DecisionSave>();
  for (const x of list) { const code = String(x.code ?? "").trim(); if (code) items.set(code.toUpperCase(), { ...x, code }); }
  const keys = [...items.keys()];
  if (!keys.length) return { saved: 0, previous: [], changes: [] };
  type Ex = { code_key: string; code: string; decision: Decision; sku_id: string | null; name: string | null };
  const existing = new Map<string, Ex>();
  for (const c of chunks(keys, 300)) {
    const { data, error } = await admin.from("stock_compare_decisions").select("code_key, code, decision, sku_id, name").eq("tool", tool).in("code_key", c);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Ex[]) existing.set(r.code_key, r);
  }
  const skuIds = [...new Set([...items.values(), ...existing.values()].map((x) => x.sku_id).filter((x): x is string => !!x))];
  const codeOf = new Map<string, string>();
  for (const c of chunks(skuIds, 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("id", c); for (const s of (data ?? []) as { id: string; code: string }[]) codeOf.set(s.id, s.code); }
  const label = (d: Decision | null | undefined, sku: string | null | undefined) => (d ? DECISION_TH[d] + (sku ? ` → ${codeOf.get(sku) ?? sku}` : "") : "ยังไม่ตัดสิน");

  const previous: DecisionSave[] = []; const changes: { field: string; old: unknown; new: unknown }[] = [];
  const upserts: Record<string, unknown>[] = []; const deletes: string[] = [];
  const now = new Date().toISOString();
  for (const [k, x] of items) {
    const ex = existing.get(k);
    const sku = x.decision === "use" && x.sku_id && codeOf.has(x.sku_id) ? x.sku_id : null;
    previous.push({ code: x.code, decision: ex?.decision ?? null, sku_id: ex?.sku_id ?? null, name: ex?.name ?? null });
    changes.push({ field: `${tool}:${x.code}`, old: label(ex?.decision, ex?.sku_id), new: label(x.decision, sku) });
    if (!x.decision) { if (ex) deletes.push(k); continue; }
    upserts.push({ tool, code_key: k, code: x.code, decision: x.decision, sku_id: sku, name: x.name ? String(x.name).slice(0, 200) : ex?.name ?? null, decided_by: actor.name, decided_at: now });
  }
  for (const part of chunks(upserts, 300)) { const { error } = await admin.from("stock_compare_decisions").upsert(part, { onConflict: "tool,code_key" }); if (error) throw new Error(error.message); }
  for (const part of chunks(deletes, 300)) { const { error } = await admin.from("stock_compare_decisions").delete().eq("tool", tool).in("code_key", part); if (error) throw new Error(error.message); }
  return { saved: upserts.length + deletes.length, previous, changes };
}

export async function loadCompareSummaries(admin: Admin): Promise<Partial<Record<CompareTool, CompareSummary>>> {
  const { data } = await admin.from("ui_config").select("value").eq("key", COMPARE_KEY).maybeSingle();
  return ((data as { value?: Partial<Record<CompareTool, CompareSummary>> } | null)?.value) ?? {};
}
