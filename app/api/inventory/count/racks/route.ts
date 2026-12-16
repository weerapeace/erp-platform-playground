/**
 * สถานะนับสต๊อกต่อชั้นวาง/ตู้ ของชั้นหนึ่งในผังคลัง 3D (โหมดดูของ · เจ้าของเลือก 2026-12-16)
 *   ต่อยอดรอบนับเดิม (/api/inventory/count · /round) — ไม่ใช่ระบบนับที่สอง · กติกา pure: lib/rack-count-status.ts
 *
 * GET ?floor=<id>   → { racks: RackCountInfo[], canReopen }                                       stock.view
 * POST { action }
 *   reopen   { holder_id, reason? }  เปิดให้นับใหม่ (ผลเดิมยังอยู่ในประวัติ)                  stock.count_approve
 *   undo     { reset_id }            ย้อน "เปิดให้นับใหม่" (ใส่ undone_at ไม่ลบแถว)          stock.count_approve
 * ทุกการแก้ลง audit_logs (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { floorBinIndex, type WhBuilding, type WhFloor, type WhRack, type WhFloorItem } from "@/lib/warehouse-layout";
import { rackCountStatus, type RackCountLine, type RackCountReset, type RackCountSession, type RackHolderBins } from "@/lib/rack-count-status";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const LINE_COLS = "count_id, product_id, new_item_id, product_sku, system_qty, counted_qty, damaged_qty, sample_qty, location_code, counted_by, counted_at";
const SES_COLS = "id, count_no, status, warehouse_id, created_at, applied_at, reverted_at, skipped_locations, parts, is_trial";
/** ผลต่างระดับ SKU ต้องใช้บรรทัดทั้งรอบ — โหลดเต็มเฉพาะรอบล่าสุดไม่เกินเท่านี้ (รอบเก่ากว่าดูผลต่างจากบรรทัดของชั้นนี้) */
const FULL_ROUNDS = 4;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const likeEsc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const floorId = request.nextUrl.searchParams.get("floor");
  if (!floorId) return bad("ระบุชั้นก่อน");
  const admin = supabaseAdmin();
  try {
    const { data: floor } = await admin.from("erp_wh_floors").select("*").eq("id", floorId).maybeSingle();
    if (!floor) return bad("ไม่พบชั้นนี้", 404);
    const [{ data: building }, { data: racks }, { data: items }] = await Promise.all([
      admin.from("erp_wh_buildings").select("*").eq("id", (floor as WhFloor).building_id).maybeSingle(),
      admin.from("erp_wh_racks").select("*").eq("floor_id", floorId).is("deleted_at", null),
      admin.from("erp_wh_floor_items").select("*").eq("floor_id", floorId).is("deleted_at", null),
    ]);
    if (!building) return bad("ไม่พบตึกของชั้นนี้", 404);
    const tree = { racks: ((racks ?? []) as WhRack[]).filter((r) => !r.parked), items: ((items ?? []) as (WhFloorItem & { parked?: boolean })[]).filter((x) => !x.parked) };
    const idx = floorBinIndex(tree, building as WhBuilding, floor as WhFloor);
    const byHolder = new Map<string, string[]>();
    for (const [code, b] of idx) { const a = byHolder.get(b.holder.id) ?? []; a.push(code); byHolder.set(b.holder.id, a); }
    const holders: RackHolderBins[] = [...byHolder].map(([id, bins]) => ({ id, bins }));
    const prefix = `${(building as WhBuilding).code}-${(floor as WhFloor).name}-`;

    const [floorLines0, { data: open }, { data: resets }] = await Promise.all([
      fetchAllPages<RackCountLine>((from, to) => admin.from("erp_stock_count_lines").select(LINE_COLS).ilike("location_code", `${likeEsc(prefix)}%`).order("id").range(from, to), { strict: true }),
      admin.from("erp_stock_counts").select(SES_COLS).eq("status", "counting").eq("is_trial", false),
      admin.from("erp_wh_rack_count_resets").select("*").eq("floor_id", floorId).order("reopened_at", { ascending: false }).limit(500),
    ]);
    const ids0 = [...new Set(floorLines0.map((l) => l.count_id))];
    const { data: touched0 } = ids0.length ? await admin.from("erp_stock_counts").select(SES_COLS).in("id", ids0) : { data: [] };
    // รอบทดลอง (lib/stock-count-trial) ไม่นับเป็นสถานะการนับของผังคลัง
    const trial = new Set(((touched0 ?? []) as { id: string; is_trial?: boolean }[]).filter((s) => s.is_trial).map((s) => s.id));
    const touched = ((touched0 ?? []) as unknown as (RackCountSession & { is_trial?: boolean })[]).filter((s) => !trial.has(s.id));
    const floorLines = floorLines0.filter((l) => !trial.has(l.count_id));
    const ids = ids0.filter((id) => !trial.has(id));
    const sessions = new Map<string, RackCountSession>();
    for (const s of [...(touched ?? []), ...(open ?? [])] as RackCountSession[]) sessions.set(s.id, s);
    // ผลต่างระดับ SKU: รอบล่าสุดที่ยังไม่ยกเลิก โหลดบรรทัดทั้งรอบ
    const recent = [...sessions.values()].filter((s) => s.status !== "cancelled" && ids.includes(s.id))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)).slice(0, FULL_ROUNDS).map((s) => s.id);
    const full = recent.length
      ? await fetchAllPages<RackCountLine>((from, to) => admin.from("erp_stock_count_lines").select(LINE_COLS).in("count_id", recent).order("id").range(from, to), { strict: true })
      : [];
    const lines = [...floorLines.filter((l) => !recent.includes(l.count_id)), ...full];

    const map = rackCountStatus({ holders, sessions: [...sessions.values()], lines, resets: (resets ?? []) as RackCountReset[] });
    return NextResponse.json({ racks: [...map.values()], canReopen: await apiCan(request, "stock.count_approve"), error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "โหลดสถานะนับไม่ได้", 503);
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.count_approve"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? null;
  const now = new Date().toISOString();

  if (body.action === "reopen") {
    const holderId = typeof body.holder_id === "string" ? body.holder_id : "";
    if (!holderId) return bad("ข้อมูลไม่ครบ");
    const [{ data: r }, { data: it }] = await Promise.all([
      admin.from("erp_wh_racks").select("id, floor_id, code").eq("id", holderId).maybeSingle(),
      admin.from("erp_wh_floor_items").select("id, floor_id, label").eq("id", holderId).maybeSingle(),
    ]);
    const h = (r ?? it) as { id: string; floor_id: string; code?: string; label?: string } | null;
    if (!h) return bad("ไม่พบชั้นวางนี้", 404);
    const reason = typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 300) : null;
    const row = { holder_id: h.id, floor_id: h.floor_id, reopened_at: now, reopened_by: actor, reason };
    const { data, error } = await admin.from("erp_wh_rack_count_resets").insert(row).select("*").single();
    if (error) return bad(error.message, 500);
    await writeAudit(admin, { action: "rack_count_reopen", entityType: "erp_wh_rack_count_resets", entityId: data.id, actorId: user?.id ?? null, actorName: actor,
      metadata: { holder: h.code ?? h.label ?? h.id, changes: auditDiff(null, row) } });
    return NextResponse.json({ reset: data, error: null });
  }

  if (body.action === "undo") {
    const id = typeof body.reset_id === "string" ? body.reset_id : "";
    const { data: prev } = id ? await admin.from("erp_wh_rack_count_resets").select("*").eq("id", id).maybeSingle() : { data: null };
    if (!prev) return bad("ไม่พบรายการเปิดให้นับใหม่", 404);
    if (prev.undone_at) return NextResponse.json({ error: null });
    const upd = { undone_at: now, undone_by: actor };
    const { error } = await admin.from("erp_wh_rack_count_resets").update(upd).eq("id", id);
    if (error) return bad(error.message, 500);
    await writeAudit(admin, { action: "rack_count_reopen_undo", entityType: "erp_wh_rack_count_resets", entityId: id, actorId: user?.id ?? null, actorName: actor,
      metadata: { changes: auditDiff({ undone_at: prev.undone_at, undone_by: prev.undone_by }, upd) } });
    return NextResponse.json({ error: null });
  }

  return bad("ไม่รู้จักคำสั่งนี้");
}
