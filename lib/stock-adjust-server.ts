/**
 * ปรับสต๊อก / โอนคลัง ฝั่ง server (หน้าสต๊อกรวม · เจ้าของเลือก 2026-12-03 ข้อ 2, 3, 6) — กติกา lib/stock-adjust
 *   ลง ledger กลางเดิมผ่าน erp_stock_post_internal (เข้า/ออก/โอน · มี audit ในตัว) — ไม่มีระบบสต๊อกตัวที่ 2
 *   "ตั้งยอด" = ลงเป็นส่วนต่าง → ย้อนได้ · ทุกครั้งเป็น "ชุด" (ui_config stock_adjust_batches + stock_adjust_batch:<id>) → ย้อนทั้งชุดได้
 *   ชุดสินค้า/Gift set (session อื่น) ใช้ ledger เดียวกันนี้ — ห้ามลงสต๊อกทางอื่น
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { ONLINE_WAREHOUSE_CODE } from "@/lib/online-stock-server";
import { adjustDelta, ADJUST_REASON_LABEL, type AdjustMode, type AdjustReason } from "@/lib/stock-adjust";
import { loadSetRecipes } from "@/lib/sku-set-server";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Admin = SupabaseClient<any, any, any>;
type Actor = { id: string | null; name: string | null };
const chunks = <T,>(xs: T[], n: number): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n)); return out; };
const BATCHES_KEY = "stock_adjust_batches";
const batchKey = (id: string) => `stock_adjust_batch:${id}`;
export const REF_ADJUST = "stock_adjust";
export const REF_ADJUST_UNDO = "stock_adjust_undo";
export const REF_TRANSFER = "stock_transfer";

export type AdjustInput = { sku_id?: string | null; code?: string | null; warehouse?: string | null; mode: AdjustMode; qty: number };
export type AdjustPreviewLine = { i: number; sku_id: string | null; code: string; warehouse: string; before: number; after: number; delta: number; error: string | null };
export type AdjustBatch = { id: string; at: string; by: string | null; reason: AdjustReason; note: string | null; source: string; lines: number; up: number; down: number; undone_at: string | null };
type BatchDetail = { lines: { sku_id: string; code: string; warehouse_id: string; warehouse: string; delta: number; before: number; after: number }[] };

async function warehouses(admin: Admin) {
  const { data } = await admin.from("erp_playground_warehouses").select("id, code, name");
  const byCode = new Map<string, { id: string; code: string; name: string | null }>();
  for (const w of (data ?? []) as { id: string; code: string; name: string | null }[]) byCode.set(w.code.toUpperCase(), w);
  return byCode;
}

/** ตรวจก่อนบันทึก: หา SKU (id หรือรหัส) + คลัง (ค่าเริ่มคลังออนไลน์) + ยอดเดิม → ยอดใหม่/ส่วนต่าง/ข้อผิดพลาด */
export async function previewAdjust(admin: Admin, input: AdjustInput[]): Promise<AdjustPreviewLine[]> {
  const whs = await warehouses(admin);
  const ids = [...new Set(input.map((l) => l.sku_id).filter((x): x is string => !!x))];
  const codes = [...new Set(input.filter((l) => !l.sku_id && l.code).map((l) => l.code!.trim()))];
  const skuById = new Map<string, { id: string; code: string }>(); const skuByCode = new Map<string, { id: string; code: string }>();
  for (const c of chunks(ids, 300)) { const { data } = await admin.from("skus_v2").select("id, code").in("id", c); for (const s of (data ?? []) as { id: string; code: string }[]) skuById.set(s.id, s); }
  for (const c of chunks(codes, 300)) {
    const { data } = await admin.from("skus_v2").select("id, code, is_active").in("code", [...c, ...c.map((x) => x.toUpperCase())]);
    for (const s of (data ?? []) as { id: string; code: string; is_active: boolean | null }[]) { const k = s.code.trim().toUpperCase(); if (!skuByCode.has(k) || s.is_active !== false) skuByCode.set(k, s); }
  }
  const resolved = input.map((l, i) => {
    const s = l.sku_id ? skuById.get(l.sku_id) : l.code ? skuByCode.get(l.code.trim().toUpperCase()) : undefined;
    const w = whs.get((l.warehouse?.trim() || ONLINE_WAREHOUSE_CODE).toUpperCase());
    return { i, l, s, w };
  });
  // ยอดเดิม
  const bal = new Map<string, number>();
  const pairs = resolved.filter((r) => r.s && r.w);
  for (const c of chunks([...new Set(pairs.map((r) => r.s!.id))], 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, warehouse_id, qty_on_hand").in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; warehouse_id: string; qty_on_hand: number | string | null }[]) bal.set(`${b.product_id}|${b.warehouse_id}`, Number(b.qty_on_hand) || 0);
  }
  // ชุดสินค้า (Gift set) ไม่มียอดของตัวเอง (ยอดชุด = ชิ้นที่น้อยสุด · session ชุดสินค้า) → ปรับที่ชิ้นในชุด ห้ามลงยอดที่ตัวชุด
  const sets = await loadSetRecipes(admin, pairs.map((r) => r.s!.id)).catch(() => new Map());
  // บรรทัดซ้ำ (SKU+คลังเดียวกัน) = ต่อจากยอดของบรรทัดก่อน
  const running = new Map<string, number>();
  return resolved.map(({ i, l, s, w }) => {
    const code = s?.code ?? l.code ?? "";
    const whCode = w?.code ?? (l.warehouse || ONLINE_WAREHOUSE_CODE);
    if (!s) return { i, sku_id: null, code, warehouse: whCode, before: 0, after: 0, delta: 0, error: "ไม่พบ SKU" };
    if (!w) return { i, sku_id: s.id, code, warehouse: whCode, before: 0, after: 0, delta: 0, error: `ไม่พบคลัง ${whCode}` };
    if (sets.has(s.id)) return { i, sku_id: s.id, code, warehouse: w.code, before: 0, after: 0, delta: 0, error: "เป็นชุดสินค้า — ปรับที่ชิ้นในชุดแทน" };
    const k = `${s.id}|${w.id}`;
    const before = running.has(k) ? running.get(k)! : bal.get(k) ?? 0;
    const r = adjustDelta(l.mode, Number(l.qty), before);
    if (!r.error) running.set(k, r.after);
    return { i, sku_id: s.id, code, warehouse: w.code, before, after: r.after, delta: r.delta, error: r.error };
  });
}

async function post(admin: Admin, a: { type: "in" | "out" | "transfer"; sku_id: string; from: string | null; to: string | null; qty: number; ref: string; refId: string; label: string; note: string | null; actor: string | null }) {
  if (a.from) {   // ตัดจากคลังที่ยังไม่มีแถวยอด → สร้างแถว 0 ก่อน (แบบเดียวกับ QC)
    const now = new Date().toISOString();
    await admin.from("erp_playground_stock_balances").upsert({ product_id: a.sku_id, warehouse_id: a.from, qty_on_hand: 0, qty_reserved: 0, avg_cost: 0, last_movement_at: now, updated_at: now }, { onConflict: "product_id,warehouse_id", ignoreDuplicates: true });
  }
  const { error } = await admin.rpc("erp_stock_post_internal", {
    p_movement_type: a.type, p_product_id: a.sku_id, p_to_warehouse_id: a.to, p_from_warehouse_id: a.from, p_qty: a.qty, p_unit_cost: 0,
    p_reference_type: a.ref, p_reference_id: a.refId, p_reference_label: a.label, p_note: a.note, p_actor: a.actor, p_movement_date: null,
  });
  return error?.message ?? null;
}

/** ลงสต๊อก 1 รายการผ่าน ledger กลาง (สร้างแถวยอด 0 ให้คลังต้นทางก่อน) — ใช้ร่วมกับใบส่งของไปคลังแพลตฟอร์ม (lib/platform-warehouse-server) · คืนข้อความผิดพลาด หรือ null */
export const postStockMovement = post;

async function loadBatches(admin: Admin): Promise<AdjustBatch[]> {
  const { data } = await admin.from("ui_config").select("value").eq("key", BATCHES_KEY).maybeSingle();
  const v = (data as { value?: unknown } | null)?.value;
  return Array.isArray(v) ? (v as AdjustBatch[]) : [];
}
async function writeKey(admin: Admin, key: string, value: unknown) {
  const { error } = await admin.from("ui_config").upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(error.message);
}
export async function listAdjustBatches(admin: Admin) { return (await loadBatches(admin)).slice(0, 50); }

/** บันทึกการปรับ (ทั้งชุด) — บรรทัดที่ผิดข้าม · คืน id ชุดไว้ย้อน */
export async function applyAdjust(admin: Admin, opts: { lines: AdjustInput[]; reason: AdjustReason; note?: string | null; source: string; actor: Actor }): Promise<{ batch: string | null; applied: number; skipped: { code: string; error: string }[] }> {
  const preview = await previewAdjust(admin, opts.lines);
  const whs = await warehouses(admin);
  const batch = crypto.randomUUID();
  const label = `ปรับสต๊อก: ${ADJUST_REASON_LABEL[opts.reason]}${opts.note ? ` · ${opts.note}` : ""}`.slice(0, 200);
  const done: BatchDetail["lines"] = []; const skipped: { code: string; error: string }[] = [];
  for (const p of preview) {
    if (p.error) { skipped.push({ code: p.code, error: p.error }); continue; }
    if (!p.delta) continue;
    const w = whs.get(p.warehouse.toUpperCase())!;
    const err = await post(admin, { type: p.delta > 0 ? "in" : "out", sku_id: p.sku_id!, from: p.delta < 0 ? w.id : null, to: p.delta > 0 ? w.id : null, qty: Math.abs(p.delta), ref: REF_ADJUST, refId: batch, label, note: opts.note ?? null, actor: opts.actor.name });
    if (err) { skipped.push({ code: p.code, error: err }); continue; }
    done.push({ sku_id: p.sku_id!, code: p.code, warehouse_id: w.id, warehouse: w.code, delta: p.delta, before: p.before, after: p.after });
  }
  if (!done.length) return { batch: null, applied: 0, skipped };
  await writeKey(admin, batchKey(batch), { lines: done } satisfies BatchDetail);
  const list = await loadBatches(admin);
  list.unshift({ id: batch, at: new Date().toISOString(), by: opts.actor.name, reason: opts.reason, note: opts.note ?? null, source: opts.source, lines: done.length, up: done.filter((d) => d.delta > 0).reduce((a, d) => a + d.delta, 0), down: done.filter((d) => d.delta < 0).reduce((a, d) => a - d.delta, 0), undone_at: null });
  await writeKey(admin, BATCHES_KEY, list.slice(0, 100));
  await writeAudit(admin, { action: "update", entityType: "erp_playground_stock_balances", entityId: null, actorId: opts.actor.id, actorName: opts.actor.name, metadata: { what: "stock_adjust", batch, reason: opts.reason, source: opts.source, lines: done.length, changes: done.slice(0, 50).map((d) => ({ field: `${d.code}@${d.warehouse}`, old: d.before, new: d.after })) } });
  return { batch, applied: done.length, skipped };
}

/** ย้อนทั้งชุด: ลงส่วนต่างกลับ (กันติดลบ — ถ้าของถูกใช้ไปแล้วจนย้อนไม่ได้ จะแจ้งรายการนั้น) */
export async function undoAdjust(admin: Admin, batchId: string, actor: Actor): Promise<{ undone: number; skipped: { code: string; error: string }[] }> {
  const list = await loadBatches(admin);
  const b = list.find((x) => x.id === batchId);
  if (!b) throw new Error("ไม่พบชุด");
  if (b.undone_at) return { undone: 0, skipped: [] };
  const { data } = await admin.from("ui_config").select("value").eq("key", batchKey(batchId)).maybeSingle();
  const det = ((data as { value?: BatchDetail } | null)?.value ?? { lines: [] }) as BatchDetail;
  const skipped: { code: string; error: string }[] = []; let undone = 0;
  for (const l of det.lines) {
    if (l.delta < 0) {
      const err = await post(admin, { type: "in", sku_id: l.sku_id, from: null, to: l.warehouse_id, qty: -l.delta, ref: REF_ADJUST_UNDO, refId: batchId, label: "ย้อนการปรับสต๊อก", note: null, actor: actor.name });
      if (err) skipped.push({ code: l.code, error: err }); else undone++;
    } else {
      const { data: bal } = await admin.from("erp_playground_stock_balances").select("qty_on_hand").eq("product_id", l.sku_id).eq("warehouse_id", l.warehouse_id).maybeSingle();
      const have = Number((bal as { qty_on_hand?: number } | null)?.qty_on_hand) || 0;
      if (have < l.delta) { skipped.push({ code: l.code, error: `เหลือ ${have} ย้อน ${l.delta} ไม่ได้ (ของถูกใช้ไปแล้ว)` }); continue; }
      const err = await post(admin, { type: "out", sku_id: l.sku_id, from: l.warehouse_id, to: null, qty: l.delta, ref: REF_ADJUST_UNDO, refId: batchId, label: "ย้อนการปรับสต๊อก", note: null, actor: actor.name });
      if (err) skipped.push({ code: l.code, error: err }); else undone++;
    }
  }
  b.undone_at = new Date().toISOString();
  await writeKey(admin, BATCHES_KEY, list);
  await writeAudit(admin, { action: "update", entityType: "erp_playground_stock_balances", entityId: null, actorId: actor.id, actorName: actor.name, metadata: { what: "stock_adjust_undo", batch: batchId, undone, skipped: skipped.slice(0, 20), changes: det.lines.slice(0, 50).map((d) => ({ field: `${d.code}@${d.warehouse}`, old: d.after, new: d.before })) } });
  return { undone, skipped };
}

/** โอนคลัง (เช่น คลังสินค้าสำเร็จ → คลังออนไลน์) — ทีละหลายรายการ · ย้อน = โอนกลับ (ชุดเดียวกัน)
 *  note ต่อบรรทัด (ไม่บังคับ) = เลขใบสั่งงาน — หน้ารับสินค้าเข้า (ออนไลน์) ใช้นับว่าใบสั่งงานไหนเข้าออนไลน์ไปแล้วเท่าไร */
export async function transferStock(admin: Admin, opts: { lines: { sku_id: string; qty: number; note?: string | null }[]; from: string; to: string; actor: Actor; undoOf?: string | null }): Promise<{ batch: string; moved: number; skipped: { sku_id: string; error: string }[] }> {
  const whs = await warehouses(admin);
  const f = whs.get(opts.from.toUpperCase()); const t = whs.get(opts.to.toUpperCase());
  if (!f || !t || f.id === t.id) throw new Error("เลือกคลังต้นทาง/ปลายทางให้ถูก");
  const batch = crypto.randomUUID();
  const skipped: { sku_id: string; error: string }[] = []; let moved = 0;
  const ids = [...new Set(opts.lines.map((l) => l.sku_id))];
  const sets = await loadSetRecipes(admin, ids).catch(() => new Map());
  const have = new Map<string, number>();
  for (const c of chunks(ids, 300)) {
    const { data } = await admin.from("erp_playground_stock_balances").select("product_id, qty_on_hand").eq("warehouse_id", f.id).in("product_id", c);
    for (const b of (data ?? []) as { product_id: string; qty_on_hand: number | string | null }[]) have.set(b.product_id, Number(b.qty_on_hand) || 0);
  }
  for (const l of opts.lines) {
    const q = Math.floor(Number(l.qty));
    if (!(q > 0)) { skipped.push({ sku_id: l.sku_id, error: "จำนวนต้องมากกว่า 0" }); continue; }
    if (sets.has(l.sku_id)) { skipped.push({ sku_id: l.sku_id, error: "เป็นชุดสินค้า — โอนที่ชิ้นในชุดแทน" }); continue; }
    if ((have.get(l.sku_id) ?? 0) < q) { skipped.push({ sku_id: l.sku_id, error: `${f.code} มีไม่พอ (${have.get(l.sku_id) ?? 0})` }); continue; }
    const err = await post(admin, { type: "transfer", sku_id: l.sku_id, from: f.id, to: t.id, qty: q, ref: REF_TRANSFER, refId: opts.undoOf ?? batch, label: opts.undoOf ? `ย้อนโอน ${t.code} → ${f.code}` : `โอน ${f.code} → ${t.code}`, note: l.note ? String(l.note).slice(0, 80) : null, actor: opts.actor.name });
    if (err) skipped.push({ sku_id: l.sku_id, error: err }); else { moved++; have.set(l.sku_id, (have.get(l.sku_id) ?? 0) - q); }
  }
  await writeAudit(admin, { action: "update", entityType: "erp_playground_stock_movements", entityId: null, actorId: opts.actor.id, actorName: opts.actor.name, metadata: { what: opts.undoOf ? "stock_transfer_undo" : "stock_transfer", batch, from: f.code, to: t.code, moved, skipped: skipped.slice(0, 20), changes: opts.lines.slice(0, 50).map((l) => ({ field: `${l.sku_id}`, old: f.code, new: `${t.code} ×${l.qty}` })) } });
  return { batch, moved, skipped };
}
