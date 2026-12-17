/**
 * ขั้นตอนรอบนับ (/api/inventory/count/round) — ต่อยอดจาก /api/inventory/count (ไม่ใช่ระบบนับที่สอง)
 *   สเปกหน้านับ ข้อ 2-6 + ภาคผนวก A (เจ้าของเลือก 2026-12-07) · กติกา pure: lib/stock-count-round.ts
 *
 * GET ?id=<รอบ>  → ข้อมูลขั้นตอนของรอบ: เกณฑ์ · พัก · ช่องที่ข้าม · ช่องทั้งหมดบนผัง · แถวตรวจ (นับซ้ำ/อนุมัติ) · สรุปหลังปรับ · สิทธิ์
 *                   (ผังคลัง 3D ใช้ได้: bins + skipped + reviews บอกว่าช่องไหนเหลือ / SKU ไหนรอนับซ้ำ)
 * GET            → รอบที่กำลังนับ + ความคืบหน้า (นับต่อจากช่องไหน · ค้างกี่วัน)
 * POST { action }
 *   pause / resume          พักนับ (จำช่องล่าสุด ใช้ข้ามเครื่องได้) / นับต่อ            stock.view
 *   skip_bin / unskip_bin   ข้ามช่อง (ต้องมีเหตุผล) / เลิกข้าม                          stock.view
 *   recount                 ยอดนับซ้ำ (ยอดในช่อง · ไม่บังคับ) ของ SKU ที่ต่างเกินเกณฑ์   stock.view
 *   decide / undo_decision  ยืนยันยอด หรือ ไม่ปรับ (หลายรายการ · ไม่บังคับ) / ย้อน      stock.count_approve
 *   set_thresholds          เกณฑ์ผลต่างของรอบ (% · ชิ้น)                              stock.count_approve
 *   apply                   ปิดรอบ: ปรับยอด + ของเสียเข้า WH-SCRAP + ตัดจ่ายตัวอย่าง (ต้องครบทุกช่อง)  stock.adjust
 *                           + floor_id = ปรับจากรอบนับชั้น (แบบ B): ครบเฉพาะช่องของชั้นนั้น · โซนมีช่องชั้นอื่นค้าง = พิมพ์ยืนยัน
 *   revert                  ปรับกลับทั้งรอบ (รายการปรับสวนทาง ไม่ลบประวัติ)            stock.adjust + stock.count_approve
 * ทุกการแก้ลง audit_logs (changes: auditDiff)
 * 2026-12-09: นับซ้ำ/อนุมัติไม่บังคับแล้ว (เกินเกณฑ์ = ป้ายเตือน) · บรรทัดนับมี damaged_qty / sample_qty
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { loadWarehouseBins } from "@/lib/stock-count-round-server";
import { buildBinSyncPlan } from "@/lib/stock-count-bins-server";
import { binSyncOf, type BinSyncResult } from "@/lib/stock-count-bins";
import { zoneFloorSplit } from "@/lib/floor-count";
import {
  skuTotals, varianceOf, reviewOf, binProgress, nextBin, lastCountedBin, roundReadiness, applyPreview, staleInfo, cleanThresholds,
  sameCounterWarning, TYPED_CONFIRM_OVER, TYPED_CONFIRM_WORD,
  type RoundLine, type CountReview, type SkippedBin, type Thresholds,
} from "@/lib/stock-count-round";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type CountRow = {
  id: string; count_no: string | null; warehouse_id: string | null; status: string; actor: string | null; created_at: string; note: string | null;
  paused_at: string | null; paused_by: string | null; last_location: string | null; variance_pct: number; variance_abs: number;
  skipped_locations: SkippedBin[] | null; apply_summary: unknown; applied_at: string | null; applied_by: string | null;
  reverted_at: string | null; reverted_by: string | null;
  is_trial?: boolean | null; bin_sync?: unknown;
};
export type RoundInfo = {
  id: string; count_no: string | null; status: string; created_at: string; actor: string | null;
  thresholds: Thresholds; paused_at: string | null; paused_by: string | null; last_location: string | null;
  skipped: SkippedBin[]; apply_summary: { product_id: string; sku: string; system: number; before: number; after: number; physical?: number; damaged?: number; sample?: number; adjusted?: boolean; moved?: number; applied?: number; clamped?: boolean }[] | null;
  applied_at: string | null; applied_by: string | null; reverted_at: string | null; reverted_by: string | null;
  /** ปิดรอบแล้วอัปเดตของในช่อง (ผังคลัง 3D) กี่ช่อง — lib/stock-count-bins */
  bin_sync: BinSyncResult | null;
};
export type RoundResume = {
  id: string; count_no: string | null; warehouse_name: string | null; created_at: string; stale_days: number; stale: boolean;
  paused_at: string | null; paused_by: string | null; last_location: string | null; last_at: string | null; last_by: string | null;
  bins_total: number; bins_done: number; next_bin: string | null; skus_counted: number; skus_total: number;
  /** รอบทดลอง (lib/stock-count-trial) — ไม่เตือนรอบค้าง */
  is_trial: boolean;
};

const LINE_COLS = "product_id, new_item_id, product_sku, product_name, system_qty, counted_qty, damaged_qty, sample_qty, location_code, counted_by, counted_at";
const REVIEW_COLS = "id, product_id, product_sku, system_qty, first_qty, first_by, recount_qty, recount_by, recount_at, status, decided_by, decided_at, note";
const num = (v: unknown) => Number(v ?? 0) || 0;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function loadCount(admin: Admin, id: unknown): Promise<CountRow | null> {
  if (typeof id !== "string" || !id) return null;
  const { data } = await admin.from("erp_stock_counts").select("*").eq("id", id).maybeSingle();
  return (data as CountRow | null) ?? null;
}
function lockedReason(c: CountRow | null): string | null {
  if (!c) return "ไม่พบรอบนับ";
  if (c.status === "cancelled") return `รอบนับ ${c.count_no ?? ""} ถูกยกเลิกแล้ว — ถ้าจะนับต่อ กด "เปิดกลับมานับต่อ" ก่อน`;
  if (c.status === "applied") return `รอบนับ ${c.count_no ?? ""} ปรับสต๊อกไปแล้ว แก้ไม่ได้`;
  return null;
}
const loadLines = (admin: Admin, countId: string) => fetchAllPages<RoundLine>((from, to) =>
  admin.from("erp_stock_count_lines").select(LINE_COLS).eq("count_id", countId).order("id", { ascending: true }).range(from, to));
async function loadReviews(admin: Admin, countId: string): Promise<CountReview[]> {
  const { data } = await admin.from("erp_stock_count_reviews").select(REVIEW_COLS).eq("count_id", countId);
  return ((data ?? []) as CountReview[]).map((r) => ({ ...r, system_qty: num(r.system_qty), first_qty: num(r.first_qty), recount_qty: r.recount_qty == null ? null : num(r.recount_qty) }));
}
const thOf = (c: CountRow): Thresholds => ({ pct: num(c.variance_pct), abs: num(c.variance_abs) });
const skippedOf = (c: CountRow): SkippedBin[] => (Array.isArray(c.skipped_locations) ? c.skipped_locations : []);
function roundInfo(c: CountRow): RoundInfo {
  return {
    id: c.id, count_no: c.count_no, status: c.status, created_at: c.created_at, actor: c.actor, thresholds: thOf(c),
    paused_at: c.paused_at, paused_by: c.paused_by, last_location: c.last_location, skipped: skippedOf(c),
    apply_summary: Array.isArray(c.apply_summary) ? (c.apply_summary as RoundInfo["apply_summary"]) : null,
    applied_at: c.applied_at, applied_by: c.applied_by, reverted_at: c.reverted_at, reverted_by: c.reverted_by,
    bin_sync: binSyncOf(c.bin_sync),
  };
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const id = request.nextUrl.searchParams.get("id");

  if (id) {
    const c = await loadCount(admin, id);
    if (!c) return bad("ไม่พบรอบนับ", 404);
    const [bins, reviews, canApprove, canAdjust] = await Promise.all([
      c.warehouse_id ? loadWarehouseBins(admin, [c.warehouse_id]) : Promise.resolve(new Map<string, string[]>()),
      loadReviews(admin, c.id), apiCan(request, "stock.count_approve"), apiCan(request, "stock.adjust"),
    ]);
    return NextResponse.json({ round: roundInfo(c), bins: bins.get(c.warehouse_id ?? "") ?? [], reviews, canApprove, canAdjust, error: null },
      { headers: { "Cache-Control": "no-store" } });
  }

  // รอบที่กำลังนับ → การ์ด "นับต่อ" + เตือนรอบค้าง
  const { data } = await admin.from("erp_stock_counts").select("*").eq("status", "counting").order("created_at", { ascending: false }).limit(30);
  const rows = (data ?? []) as CountRow[];
  if (!rows.length) return NextResponse.json({ rounds: [], error: null });
  const whIds = [...new Set(rows.map((r) => r.warehouse_id).filter(Boolean) as string[])];
  const [binsByWh, { data: whs }] = await Promise.all([
    loadWarehouseBins(admin, whIds),
    admin.from("erp_playground_warehouses").select("id, code, name").in("id", whIds),
  ]);
  const whName = new Map(((whs ?? []) as { id: string; code: string; name: string | null }[]).map((w) => [w.id, w.name ?? w.code]));
  const rounds: RoundResume[] = [];
  for (const c of rows) {
    const lines = await loadLines(admin, c.id);
    const all = binsByWh.get(c.warehouse_id ?? "") ?? [];
    const p = binProgress(all, lines, skippedOf(c));
    const last = lastCountedBin(lines);
    const lastLoc = c.paused_at && c.last_location ? c.last_location : last?.code ?? c.last_location;
    const totals = skuTotals(lines);
    const st = c.is_trial ? { days: staleInfo(c.created_at).days, stale: false } : staleInfo(c.created_at);
    rounds.push({
      id: c.id, count_no: c.count_no, warehouse_name: whName.get(c.warehouse_id ?? "") ?? null, created_at: c.created_at,
      stale_days: st.days, stale: st.stale, paused_at: c.paused_at, paused_by: c.paused_by,
      last_location: lastLoc ?? null, last_at: c.paused_at ?? last?.at ?? null, last_by: c.paused_by ?? last?.by ?? null,
      bins_total: p.total, bins_done: p.counted + p.skipped, next_bin: nextBin(all, p.remaining, lastLoc),
      skus_counted: totals.filter((t) => t.counted != null).length, skus_total: totals.length, is_trial: !!c.is_trial,
    });
  }
  return NextResponse.json({ rounds, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? null;
  const audit = (act: string, metadata: Record<string, unknown>, entityType = "erp_stock_counts", entityId?: string) =>
    writeAudit(admin, { action: act, entityType, entityId: entityId ?? String(body.count_id ?? ""), actorId: user?.id ?? null, actorName: actor, metadata });

  const perm = action === "decide" || action === "undo_decision" || action === "set_thresholds" ? "stock.count_approve"
    : action === "apply" || action === "revert" ? "stock.adjust" : "stock.view";
  const denied = await guardApi(request, perm); if (denied) return denied;

  const c = await loadCount(admin, body.count_id);
  if (!c) return bad("ไม่พบรอบนับ", 404);

  // ปรับกลับ (รอบที่ปรับแล้วเท่านั้น)
  if (action === "revert") {
    if (!(await apiCan(request, "stock.count_approve"))) return bad("ปรับกลับต้องมีสิทธิ์อนุมัติผลต่างนับ", 403);
    if (body.confirm !== TYPED_CONFIRM_WORD) return bad(`พิมพ์ "${TYPED_CONFIRM_WORD}" เพื่อปรับกลับ`);
    const { data, error } = await admin.rpc("erp_stock_count_revert", { p_count_id: c.id, p_actor: actor });
    if (error) return bad(error.message);
    const bs = binSyncOf(c.bin_sync);
    await audit("count_revert", { count_no: c.count_no, reverted: data, ...(bs ? { bins_restored: bs.bins } : {}), changes: auditDiff({ reverted_at: null }, { reverted_at: new Date().toISOString() }) });
    return NextResponse.json({ reverted: data, error: null });
  }

  const locked = lockedReason(c);
  if (locked) return bad(locked);

  if (action === "pause" || action === "resume") {
    const before = { paused_at: c.paused_at, paused_by: c.paused_by, last_location: c.last_location };
    const loc = typeof body.location === "string" && body.location.trim() ? body.location.trim().toUpperCase() : c.last_location;
    const after = action === "pause"
      ? { paused_at: new Date().toISOString(), paused_by: actor, last_location: loc }
      : { paused_at: null, paused_by: null, last_location: loc };
    const { error } = await admin.from("erp_stock_counts").update({ ...after, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit(action === "pause" ? "count_pause" : "count_resume", { count_no: c.count_no, changes: auditDiff(before, after) });
    return NextResponse.json({ ...after, error: null });
  }

  if (action === "skip_bin" || action === "unskip_bin") {
    const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
    if (!code) return bad("ระบุช่อง");
    const before = skippedOf(c);
    let next: SkippedBin[];
    if (action === "skip_bin") {
      const reason = typeof body.reason === "string" ? body.reason.trim() : "";
      if (!reason) return bad("ใส่เหตุผลที่ข้ามช่องนี้ (เช่น ช่องว่าง · เข้าไม่ถึง)");
      next = [...before.filter((x) => x.code.toUpperCase() !== code), { code, reason: reason.slice(0, 200), by: actor, at: new Date().toISOString() }];
    } else next = before.filter((x) => x.code.toUpperCase() !== code);
    const { error } = await admin.from("erp_stock_counts").update({ skipped_locations: next, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit(action === "skip_bin" ? "count_skip_bin" : "count_unskip_bin", { count_no: c.count_no, code, changes: auditDiff({ skipped: before.map((x) => x.code) }, { skipped: next.map((x) => x.code) }) });
    return NextResponse.json({ skipped: next, error: null });
  }

  if (action === "set_thresholds") {
    const th = cleanThresholds({ pct: body.pct, abs: body.abs });
    if (!th) return bad("เกณฑ์ต้องเป็นตัวเลข 0 ขึ้นไป");
    const before = thOf(c);
    const { error } = await admin.from("erp_stock_counts").update({ variance_pct: th.pct, variance_abs: th.abs, updated_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit("count_set_thresholds", { count_no: c.count_no, changes: auditDiff(before, th) });
    return NextResponse.json({ thresholds: th, error: null });
  }

  // ต่อจากนี้ต้องใช้ยอดนับ
  const lines = await loadLines(admin, c.id);
  const totals = skuTotals(lines);
  const reviews = await loadReviews(admin, c.id);
  const th = thOf(c);

  if (action === "recount") {
    const pid = typeof body.product_id === "string" ? body.product_id : "";
    const t = totals.find((x) => x.product_id === pid);
    if (!t || t.counted == null) return bad("สินค้านี้ยังไม่ถูกนับในรอบนี้");
    const qty = Number(body.qty);
    if (body.qty === null || body.qty === "" || !isFinite(qty) || qty < 0) return bad("ยอดนับซ้ำต้องเป็น 0 ขึ้นไป");
    const prev = reviews.find((r) => r.product_id === pid);
    const row = {
      count_id: c.id, product_id: pid, product_sku: t.sku, system_qty: t.system, first_qty: t.counted, first_by: t.counters.join(", ") || null,
      recount_qty: qty, recount_by: actor, recount_at: new Date().toISOString(), status: "recounted", decided_by: null, decided_at: null,
      note: typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : prev?.note ?? null, updated_at: new Date().toISOString(),
    };
    const { data, error } = await admin.from("erp_stock_count_reviews").upsert(row, { onConflict: "count_id,product_id" }).select(REVIEW_COLS).single();
    if (error) return bad("บันทึกยอดนับซ้ำไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit("count_recount", { count_id: c.id, count_no: c.count_no, product_sku: t.sku, changes: auditDiff({ recount_qty: prev?.recount_qty ?? null, status: prev?.status ?? null }, { recount_qty: qty, status: "recounted" }) }, "erp_stock_count_reviews", String((data as { id: string }).id));
    return NextResponse.json({ review: data, same_counter: sameCounterWarning(t, actor), error: null });
  }

  if (action === "decide") {
    const decision = body.decision === "excluded" ? "excluded" : body.decision === "approved" ? "approved" : null;
    const ids = Array.isArray(body.product_ids) ? (body.product_ids as unknown[]).filter((x): x is string => typeof x === "string") : [];
    if (!decision || !ids.length) return bad("เลือกรายการและผลตัดสินก่อน");
    const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 300) : null;
    const rm = new Map(reviews.map((r) => [r.product_id, r]));
    const done: string[] = [], skipped: string[] = [];
    for (const pid of ids.slice(0, 500)) {
      const t = totals.find((x) => x.product_id === pid);
      if (!t || t.counted == null) { skipped.push(pid); continue; }
      const prev = rm.get(pid);
      const rv = reviewOf(t, prev);
      // นับซ้ำไม่บังคับแล้ว (2026-12-09) · "ยืนยันยอด" ได้เลยโดยไม่นับซ้ำ = ใช้ยอดนับแรก + ปิดป้ายเตือน
      const row = {
        count_id: c.id, product_id: pid, product_sku: t.sku, system_qty: t.system, first_qty: t.counted,
        first_by: prev?.first_by ?? (t.counters.join(", ") || null), recount_qty: rv.stale ? null : prev?.recount_qty ?? null,
        recount_by: rv.stale ? null : prev?.recount_by ?? null, status: decision, decided_by: actor, decided_at: new Date().toISOString(),
        note: note ?? prev?.note ?? null, updated_at: new Date().toISOString(),
      };
      const { data, error } = await admin.from("erp_stock_count_reviews").upsert(row, { onConflict: "count_id,product_id" }).select("id").single();
      if (error) { skipped.push(t.sku); continue; }
      done.push(t.sku);
      await audit("count_decide", { count_id: c.id, count_no: c.count_no, product_sku: t.sku, changes: auditDiff({ status: prev?.status ?? null }, { status: decision }), note }, "erp_stock_count_reviews", String((data as { id: string }).id));
    }
    return NextResponse.json({ done: done.length, skipped, error: null });
  }

  if (action === "undo_decision") {
    const pid = typeof body.product_id === "string" ? body.product_id : "";
    const prev = reviews.find((r) => r.product_id === pid);
    if (!prev || (prev.status !== "approved" && prev.status !== "excluded")) return bad("รายการนี้ยังไม่ได้ตัดสิน");
    const status = prev.recount_qty != null ? "recounted" : "recount";
    const { error } = await admin.from("erp_stock_count_reviews").update({ status, decided_by: null, decided_at: null, updated_at: new Date().toISOString() }).eq("id", prev.id as string);
    if (error) return bad("ย้อนไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit("count_undo_decision", { count_id: c.id, count_no: c.count_no, product_sku: prev.product_sku, changes: auditDiff({ status: prev.status }, { status }) }, "erp_stock_count_reviews", String(prev.id));
    return NextResponse.json({ status, error: null });
  }

  if (action === "apply") {
    // รอบทดลอง (lib/stock-count-trial) ปรับสต๊อกจริงไม่ได้ — ฐานข้อมูลกันซ้ำอีกชั้น (trigger erp_stock_counts_trial_guard)
    if (c.is_trial) return bad("รอบนี้เป็นรอบทดลอง ปรับสต๊อกจริงไม่ได้ — กด \"เปลี่ยนเป็นรอบจริง\" ก่อน");
    // แถวตรวจที่ยอดครั้งแรกเปลี่ยนไปแล้ว และ SKU นั้นไม่เกินเกณฑ์แล้ว = ไม่ใช้แล้ว (ลบ) — กันฐานข้อมูลใช้ยอดนับซ้ำเก่า
    const stale = reviews.filter((r) => { const t = totals.find((x) => x.product_id === r.product_id); return !!t && num(r.first_qty) !== (t.counted ?? 0) && varianceOf(t, th) !== "over"; });
    if (stale.length) {
      await admin.from("erp_stock_count_reviews").delete().in("id", stale.map((r) => r.id as string));
      await audit("count_review_cleanup", { count_no: c.count_no, removed: stale.map((r) => ({ sku: r.product_sku, status: r.status, recount_qty: r.recount_qty })) });
    }
    const live = reviews.filter((r) => !stale.includes(r));
    let all = c.warehouse_id ? (await loadWarehouseBins(admin, [c.warehouse_id])).get(c.warehouse_id) ?? [] : [];
    // ปรับจากรอบนับชั้น (แบบ B · /api/inventory/count/floor) — เช็กครบเฉพาะช่องของชั้นนั้น
    //   โซนนี้มีช่องที่ชั้นอื่นยังไม่นับ = เสี่ยงยอดเพี้ยน (ของที่วางชั้นอื่นจะไม่ถูกนับรวม) → ต้องพิมพ์ยืนยัน
    let floorRisk: string[] = [];
    if (typeof body.floor_id === "string" && body.floor_id) {
      const { data: fl } = await admin.from("erp_wh_floors").select("id, name, building_id").eq("id", body.floor_id).maybeSingle();
      const { data: bd } = fl ? await admin.from("erp_wh_buildings").select("code").eq("id", (fl as { building_id: string }).building_id).maybeSingle() : { data: null };
      if (!fl || !bd) return bad("ไม่พบชั้นนี้", 404);
      const split = zoneFloorSplit(all, `${(bd as { code: string }).code}-${(fl as { name: string }).name}-`);
      floorRisk = binProgress(split.elsewhere, lines, skippedOf(c)).remaining;
      if (floorRisk.length && body.confirm !== TYPED_CONFIRM_WORD)
        return NextResponse.json({ error: `โซนนี้ยังมี ${floorRisk.length} ช่องที่ชั้นอื่นยังไม่นับ — พิมพ์ "${TYPED_CONFIRM_WORD}" ถ้าจะปรับยอดจากชั้นนี้เลย`, need_confirm: true, elsewhere: floorRisk.length }, { status: 400 });
      all = split.onFloor;
    }
    const p = binProgress(all, lines, skippedOf(c));
    const ready = roundReadiness({ status: c.status, totals, reviews: live, th, bins: p });
    if (!ready.ready) return NextResponse.json({ error: "ยังปรับยอดไม่ได้", blockers: ready.blockers }, { status: 400 });
    const preview = applyPreview(totals, live);
    if (preview.length > TYPED_CONFIRM_OVER && body.confirm !== TYPED_CONFIRM_WORD) return bad(`ปรับเกิน ${TYPED_CONFIRM_OVER} รายการ — พิมพ์ "${TYPED_CONFIRM_WORD}" ก่อน`);
    // ตำแหน่งของในช่องตามผลนับ (ผังคลัง 3D · หน้าของอยู่ไหน) — ทำในทรานแซกชันเดียวกับปรับยอด · อ่านไม่ครบ = ยังไม่ปิดรอบ
    let plan: Awaited<ReturnType<typeof buildBinSyncPlan>>;
    try { plan = await buildBinSyncPlan(admin, c.id); }
    catch { return NextResponse.json({ error: "อ่านรายการนับ/ผังคลังไม่ครบ ลองใหม่อีกครั้ง (ยังไม่ได้ปรับยอด)" }, { status: 503 }); }
    const { data, error } = await admin.rpc("erp_stock_count_apply_bins", { p_count_id: c.id, p_actor: actor, p_bins: plan.bins.length ? plan.bins : null });
    if (error) return bad(error.message);
    const after = await loadCount(admin, c.id);
    const binSync = binSyncOf(after?.bin_sync);
    if (binSync && binSync.bins > 0) {
      await writeAudit(admin, {
        action: "count_bin_sync", entityType: "erp_stock_counts", entityId: c.id, actorId: user?.id ?? null, actorName: actor,
        metadata: { count_no: c.count_no, bins: binSync.bins, inserted: binSync.inserted, updated: binSync.updated, removed: binSync.removed,
          unmapped_bins: plan.unmapped.slice(0, 50), boxed_skus: plan.boxed,
          changes: auditDiff({ bins_updated: 0 }, { bins_updated: binSync.bins }) },
      });
    }
    await audit("count_apply", {
      count_no: c.count_no, adjusted: data, increase: preview.filter((x) => x.delta > 0).reduce((s, x) => s + x.delta, 0),
      decrease: preview.filter((x) => x.delta < 0).reduce((s, x) => s + x.delta, 0), skipped_bins: skippedOf(c).length,
      to_scrap: preview.reduce((s, x) => s + x.damaged, 0), samples_out: preview.reduce((s, x) => s + x.sample, 0),
      over_unchecked: ready.overUnchecked, ...(typeof body.floor_id === "string" && body.floor_id ? { floor_id: body.floor_id, floor_risk_bins: floorRisk.length } : {}),
      changes: auditDiff({ status: "counting" }, { status: "applied" }),
    });
    return NextResponse.json({ adjusted: data, bin_sync: binSync, unmapped_bins: plan.unmapped.length, error: null });
  }

  return bad("ไม่รู้จัก action");
}
