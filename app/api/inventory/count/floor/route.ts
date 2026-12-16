/**
 * รอบนับชั้น (ผังคลัง 3D โหมดดูของ · เจ้าของเลือก 2026-12-16 แบบ B + ข้อเสนอ 1-5)
 *   ตัวครอบรอบนับของโซน — แยกที่เก็บของชั้นตามโซนเป็น "ส่วนนับ" ด้วย openScopeParts เดิม · ปรับยอดผ่าน /api/inventory/count/round (apply + floor_id)
 *   กติกา pure: lib/floor-count.ts · ตาราง erp_wh_floor_counts
 *
 * GET ?floor=<id> → { active, history, setup, can }                                                stock.view
 *   active  = รอบที่กำลังนับ/ล่าสุด + ความคืบหน้า + คนนับ + สินค้าที่ขยับหลังนับ (ข้อเสนอ 3) + รอบโซนที่ผูก
 *   นับครบครั้งแรก → ใส่ done_at + แจ้งกระดิ่ง (กฎ "stock.floor_count_done" + คนเปิดรอบ · ข้อเสนอ 4)
 * POST { action }
 *   open     { floor_id, counters?: [{by, by_name}], allow_overlap? }  เปิดรอบ (แบ่งคนนับ · ข้อเสนอ 2)     stock.view
 *   cancel   { id, reason? }   ยกเลิกรอบชั้น + ยกเลิกส่วนนับ (ผลที่นับแล้วไม่หาย)                        stock.view (คนเปิด) / stock.adjust
 *   restore  { id }            ย้อนการยกเลิก                                                           stock.view (คนเปิด) / stock.adjust
 *   applied  { id }            หลังปรับยอดรอบโซนครบทุกตัว (round apply + floor_id) → ปิดรอบชั้น            stock.adjust
 * ทุกการแก้ลง audit_logs (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { ruleRecipients } from "@/lib/notify-recipients";
import { floorBinIndex, type WhBuilding, type WhFloor, type WhRack, type WhFloorItem } from "@/lib/warehouse-layout";
import { openScopeParts, updatePart } from "@/lib/stock-count-parts-server";
import { loadWarehouseBins } from "@/lib/stock-count-round-server";
import { skuTotals, type RoundLine, type SkippedBin } from "@/lib/stock-count-round";
import {
  floorProgress, floorRoundNo, movedAfterCount, splitAssignments, zoneFloorSplit,
  type FloorCountRow, type FloorRoundLink, type HolderBins, type StockMove,
} from "@/lib/floor-count";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
const LINE_COLS = "count_id, product_id, new_item_id, product_sku, product_name, system_qty, counted_qty, damaged_qty, sample_qty, location_code, counted_by, counted_at";
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const likeEsc = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
type ZoneHolder = HolderBins & { warehouse_id: string | null; kind: "rack" | "item" };

/** ชั้น + ตึก + ที่เก็บบนผัง (ไม่นับตัวที่ลบ/จอดที่พัก) พร้อมรหัสช่อง */
async function loadFloor(admin: Admin, floorId: string) {
  const { data: floor } = await admin.from("erp_wh_floors").select("*").eq("id", floorId).is("deleted_at", null).maybeSingle();
  if (!floor) return null;
  const [{ data: building }, { data: racks }, { data: items }] = await Promise.all([
    admin.from("erp_wh_buildings").select("*").eq("id", (floor as WhFloor).building_id).maybeSingle(),
    admin.from("erp_wh_racks").select("*").eq("floor_id", floorId).is("deleted_at", null),
    admin.from("erp_wh_floor_items").select("*").eq("floor_id", floorId).is("deleted_at", null),
  ]);
  if (!building) return null;
  const tree = { racks: ((racks ?? []) as WhRack[]).filter((r) => !r.parked), items: ((items ?? []) as (WhFloorItem & { parked?: boolean })[]).filter((x) => !x.parked) };
  const idx = floorBinIndex(tree, building as WhBuilding, floor as WhFloor);
  const byHolder = new Map<string, ZoneHolder>();
  for (const [code, b] of idx) {
    const h = byHolder.get(b.holder.id) ?? { id: b.holder.id, kind: b.holder.kind, code: b.holder.code, warehouse_id: b.holder.warehouse_id ?? null, bins: [] };
    h.bins.push(code); byHolder.set(b.holder.id, h);
  }
  const holders = [...byHolder.values()].sort((a, b) => a.code.localeCompare(b.code, "th", { numeric: true }));
  const bd = building as WhBuilding & { site_id?: string };
  return { floor: floor as WhFloor, building: bd, holders, prefix: `${bd.code}-${(floor as WhFloor).name}-` };
}

const rowOf = (r: Record<string, unknown>): FloorCountRow => ({
  ...(r as unknown as FloorCountRow),
  rounds: Array.isArray(r.rounds) ? (r.rounds as FloorRoundLink[]) : [],
  assignments: Array.isArray(r.assignments) ? (r.assignments as FloorCountRow["assignments"]) : [],
});

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const floorId = request.nextUrl.searchParams.get("floor");
  if (!floorId) return bad("ระบุชั้นก่อน");
  const admin = supabaseAdmin();
  try {
    const f = await loadFloor(admin, floorId);
    if (!f) return bad("ไม่พบชั้นนี้", 404);
    const [{ data: rows }, canAdjust, canApprove, canLayout, { data: allZones }] = await Promise.all([
      admin.from("erp_wh_floor_counts").select("*").eq("floor_id", floorId).order("started_at", { ascending: false }).limit(12),
      apiCan(request, "stock.adjust"), apiCan(request, "stock.count_approve"), apiCan(request, "stock.layout_edit"),
      // ตัวเลือกโซนในป๊อป (ตั้งโซนให้ชั้นวางที่ยังไม่ตั้ง) = ชุดเดียวกับช่อง "โซนสต็อก" ในโหมดจัดผัง
      admin.from("erp_playground_warehouses").select("id, code, name").eq("active", true).order("code"),
    ]);
    const list = ((rows ?? []) as Record<string, unknown>[]).map(rowOf);
    const whIds = [...new Set([...f.holders.map((h) => h.warehouse_id), ...list.flatMap((r) => r.rounds.map((x) => x.warehouse_id))].filter(Boolean) as string[])];
    const { data: whs } = whIds.length ? await admin.from("erp_playground_warehouses").select("id, code, name").in("id", whIds) : { data: [] };
    const wh = new Map(((whs ?? []) as { id: string; code: string; name: string | null }[]).map((w) => [w.id, w]));

    // ก่อนเปิดรอบ: แยกโซน · ที่เก็บที่ยังไม่ตั้งโซน
    const zones = new Map<string, { warehouse_id: string; code: string; name: string | null; holders: number; bins: number }>();
    for (const h of f.holders) if (h.warehouse_id) {
      const z = zones.get(h.warehouse_id) ?? { warehouse_id: h.warehouse_id, code: wh.get(h.warehouse_id)?.code ?? "—", name: wh.get(h.warehouse_id)?.name ?? null, holders: 0, bins: 0 };
      z.holders += 1; z.bins += h.bins.length; zones.set(h.warehouse_id, z);
    }
    const setup = {
      holders: f.holders.length, bins: f.holders.reduce((s, h) => s + h.bins.length, 0),
      zones: [...zones.values()], no_zone: f.holders.filter((h) => !h.warehouse_id).map((h) => h.code),
      list: f.holders.map((h) => ({ id: h.id, kind: h.kind, code: h.code, warehouse_id: h.warehouse_id, bins: h.bins })),
      stock_zones: ((allZones ?? []) as { id: string; code: string; name: string | null }[]).map((z) => ({ id: String(z.id), code: String(z.code), name: z.name ?? null })),
      layout_href: `/inventory/layout?site=${f.building.site_id ?? ""}&b=${f.building.id}&f=${f.floor.id}`,
    };

    const cur = list.find((r) => r.status === "counting") ?? null;
    let active: Record<string, unknown> | null = null;
    if (cur) {
      const countIds = cur.rounds.map((x) => x.count_id);
      const [lines, { data: counts }] = await Promise.all([
        countIds.length
          ? fetchAllPages<RoundLine & { count_id: string }>((from, to) => admin.from("erp_stock_count_lines").select(LINE_COLS).in("count_id", countIds).ilike("location_code", `${likeEsc(f.prefix)}%`).order("id").range(from, to), { strict: true })
          : Promise.resolve([] as (RoundLine & { count_id: string })[]),
        countIds.length ? admin.from("erp_stock_counts").select("id, count_no, status, warehouse_id, skipped_locations, applied_at").in("id", countIds) : Promise.resolve({ data: [] }),
      ]);
      const cs = (counts ?? []) as { id: string; count_no: string | null; status: string; warehouse_id: string | null; skipped_locations: SkippedBin[] | null; applied_at: string | null }[];
      const skipped = cs.flatMap((c) => (Array.isArray(c.skipped_locations) ? c.skipped_locations : []));
      // คิดเฉพาะที่เก็บที่อยู่ในรอบนี้ (ตั้งโซนแล้ว) — ที่เก็บที่เพิ่มทีหลังยังไม่อยู่ในรอบ
      const inRound = new Set(cur.assignments.flatMap((a) => a.holders));
      const roundHolders = f.holders.filter((h) => inRound.has(h.id));
      const prog = floorProgress(roundHolders, lines, skipped, cur.assignments);

      // ครบครั้งแรก → done_at + กระดิ่ง · ถูกเปิดให้นับใหม่จนไม่ครบ → ล้าง done_at
      if (prog.complete && !cur.done_at) {
        cur.done_at = new Date().toISOString();
        await admin.from("erp_wh_floor_counts").update({ done_at: cur.done_at, updated_at: cur.done_at }).eq("id", cur.id);
        await notifyDone(admin, cur, f.floor.name, f.building.code, setup.layout_href);
      } else if (!prog.complete && cur.done_at) {
        cur.done_at = null;
        await admin.from("erp_wh_floor_counts").update({ done_at: null, updated_at: new Date().toISOString() }).eq("id", cur.id);
      }

      // ข้อเสนอ 3: ของที่ขยับในโซนหลังนับ (ขาย/โอน/รับเข้า)
      let moved: ReturnType<typeof movedAfterCount> = [];
      const zoneIds = [...new Set(cur.rounds.map((x) => x.warehouse_id))];
      const pids = [...new Set(lines.filter((l) => l.counted_at && l.product_id).map((l) => l.product_id!))];
      if (zoneIds.length && pids.length) {
        const ors = zoneIds.map((z) => `from_warehouse_id.eq.${z},to_warehouse_id.eq.${z}`).join(",");
        const { data: mv } = await admin.from("erp_playground_stock_movements")
          .select("product_id, product_sku, movement_type, qty, created_at, reference_type, reference_label")
          .gte("created_at", cur.started_at).or(ors).in("product_id", pids.slice(0, 500)).order("created_at", { ascending: false }).limit(1000);
        moved = movedAfterCount(lines, (mv ?? []) as StockMove[]);
      }

      // ปรับยอด (แบบ B): ต่อโซน · ช่องของโซนที่อยู่ชั้นอื่น
      const zoneBins = await loadWarehouseBins(admin, zoneIds);
      const links = cur.rounds.map((x) => {
        const c = cs.find((y) => y.id === x.count_id);
        const split = zoneFloorSplit(zoneBins.get(x.warehouse_id) ?? [], f.prefix);
        return { ...x, status: c?.status ?? "missing", applied_at: c?.applied_at ?? null, zone_code: wh.get(x.warehouse_id)?.code ?? "—",
          zone_name: wh.get(x.warehouse_id)?.name ?? null, bins_here: split.onFloor.length, bins_elsewhere: split.elsewhere.length };
      });
      const totals = skuTotals(lines);
      active = {
        ...cur, progress: prog, moved, links,
        skus_counted: totals.filter((t) => t.counted != null).length,
        skus_diff: totals.filter((t) => t.counted != null && (t.shelf + t.damaged + t.sample) !== t.system).length,
      };
    }
    return NextResponse.json({
      active, setup, can: { adjust: canAdjust, approve: canApprove, layout_edit: canLayout },
      history: list.filter((r) => r.id !== cur?.id).map((r) => ({ id: r.id, round_no: r.round_no, status: r.status, started_at: r.started_at, started_by_name: r.started_by_name ?? r.started_by,
        done_at: r.done_at, applied_at: r.applied_at, applied_by: r.applied_by, cancelled_at: r.cancelled_at, cancel_reason: r.cancel_reason })),
      error: null,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "โหลดรอบนับชั้นไม่ได้", 503);
  }
}

async function notifyDone(admin: Admin, r: FloorCountRow, floorName: string, buildingCode: string, href: string) {
  try {
    const { ids, source } = await ruleRecipients(admin, "stock.floor_count_done");
    if (source === "off") return;
    const to = new Set(ids);
    if (r.started_by) {
      const { data: u } = await admin.from("user_profiles").select("id").eq("email", r.started_by).maybeSingle();
      if ((u as { id?: string } | null)?.id) to.add((u as { id: string }).id);
    }
    if (!to.size) return;
    const { error } = await admin.rpc("erp_notify", {
      p_user_ids: [...to], p_event_type: "stock.floor_count_done",
      p_title: `นับชั้น ${buildingCode} ${floorName} ครบแล้ว (${r.round_no ?? ""})`,
      p_body: "ตรวจผลต่างแล้วกดปรับยอดของชั้นนี้ได้ที่ผังคลัง 3D",
      p_link_url: href, p_entity_type: "erp_wh_floor_counts", p_entity_id: r.id, p_priority: "normal",
    });
    if (!error) await admin.from("erp_wh_floor_counts").update({ done_notified_at: new Date().toISOString() }).eq("id", r.id);
    else console.error("[floor-count] notify:", error.message);
  } catch (e) { console.error("[floor-count] notify:", e); }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const action = String(body.action ?? "");
  const denied = await guardApi(request, action === "applied" ? "stock.adjust" : "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, email: user?.email ?? null };
  const audit = (act: string, id: string, metadata: Record<string, unknown>) =>
    writeAudit(admin, { action: act, entityType: "erp_wh_floor_counts", entityId: id, actorId: actor.id, actorName: actor.email, metadata });
  const now = new Date().toISOString();

  if (action === "open") {
    const floorId = typeof body.floor_id === "string" ? body.floor_id : "";
    const f = floorId ? await loadFloor(admin, floorId) : null;
    if (!f) return bad("ไม่พบชั้นนี้", 404);
    const { data: open } = await admin.from("erp_wh_floor_counts").select("id, round_no").eq("floor_id", floorId).eq("status", "counting").maybeSingle();
    if (open) return bad(`ชั้นนี้มีรอบนับ ${(open as { round_no: string | null }).round_no ?? ""} เปิดอยู่แล้ว`, 409);
    const zoned = f.holders.filter((h) => h.warehouse_id).map((h) => h.id);
    if (!zoned.length) return bad(f.holders.length ? "ที่เก็บในชั้นนี้ยังไม่ได้ตั้งโซนสต๊อก — กด \"จัดผัง\" แล้วตั้งโซนให้ชั้นวางก่อน" : "ชั้นนี้ยังไม่มีชั้นวาง/ที่เก็บ");
    const counters = (Array.isArray(body.counters) ? body.counters : []).slice(0, 20).map((c) => {
      const o = (c ?? {}) as { by?: unknown; by_name?: unknown };
      return { by: typeof o.by === "string" && o.by.trim() ? o.by.trim().slice(0, 200) : null, by_name: typeof o.by_name === "string" && o.by_name.trim() ? o.by_name.trim().slice(0, 120) : null };
    });
    const assignments = splitAssignments(zoned, counters);
    // เช็กทั้งชั้นก่อน (ซ้อนกับส่วนที่มีคนนับอยู่ = 409 ให้เลือกนับร่วม) แล้วค่อยเขียน
    if (body.allow_overlap !== true) {
      const chk = await openScopeParts(admin, actor, { holders: zoned, by: null, by_name: null, checkOnly: true });
      if (chk.status !== 200) { const { status, ...rest } = chk; return NextResponse.json(rest, { status }); }
    }
    const links = new Map<string, FloorRoundLink>();
    for (const a of assignments) {
      const r = await openScopeParts(admin, actor, { holders: a.holders, by: a.by, by_name: a.by_name, allowOverlap: true });
      if (r.status !== 200) return bad(("error" in r && r.error) || "เปิดรอบไม่สำเร็จ", r.status);
      if (!("rounds" in r) || !r.rounds) return bad("เปิดรอบไม่สำเร็จ", 500);
      for (const x of r.rounds) {
        const l = links.get(x.id) ?? { count_id: x.id, count_no: x.count_no, warehouse_id: x.warehouse_id, part_ids: [] };
        l.part_ids.push(x.part_id); links.set(x.id, l);
      }
    }
    const { count } = await admin.from("erp_wh_floor_counts").select("id", { count: "exact", head: true }).eq("floor_id", floorId);
    const row = {
      floor_id: floorId, round_no: floorRoundNo(f.floor.name, count ?? 0), status: "counting", started_at: now, started_by: actor.email,
      started_by_name: typeof body.by_name === "string" ? body.by_name.slice(0, 120) : null, rounds: [...links.values()], assignments,
    };
    const { data, error } = await admin.from("erp_wh_floor_counts").insert(row).select("*").single();
    if (error) return bad(error.code === "23505" ? "ชั้นนี้มีรอบนับเปิดอยู่แล้ว" : error.message, error.code === "23505" ? 409 : 500);
    await audit("create", String(data.id), { round_no: row.round_no, floor: f.floor.name, zones: row.rounds.length, counters: assignments.length, changes: auditDiff(null, { status: "counting", holders: zoned.length }) });
    // ช่องแรกที่จะไปนับ: ส่วนของฉัน (ถ้าแบ่งคนนับ) ไม่งั้นส่วนแรก
    const me = (actor.email ?? "").toLowerCase();
    const mine = assignments.find((a) => (a.by ?? "").toLowerCase() === me) ?? assignments[0];
    const h = f.holders.find((x) => x.id === mine?.holders[0]);
    const link = [...links.values()].find((l) => l.warehouse_id === h?.warehouse_id);
    return NextResponse.json({ round: data, go: h && link ? { code: h.bins[0], count_id: link.count_id, warehouse_id: link.warehouse_id } : null, error: null });
  }

  const id = typeof body.id === "string" ? body.id : "";
  const { data: raw } = id ? await admin.from("erp_wh_floor_counts").select("*").eq("id", id).maybeSingle() : { data: null };
  if (!raw) return bad("ไม่พบรอบนับชั้น", 404);
  const r = rowOf(raw as Record<string, unknown>);
  const canAdjust = await apiCan(request, "stock.adjust");
  const isOpener = !!actor.email && (r.started_by ?? "").toLowerCase() === actor.email.toLowerCase();

  if (action === "cancel" || action === "restore") {
    if (!canAdjust && !isOpener) return bad("ยกเลิก/ย้อนได้เฉพาะคนเปิดรอบ หรือคนที่มีสิทธิ์ปรับสต๊อก", 403);
    const cancel = action === "cancel";
    if (cancel && r.status !== "counting") return bad("รอบนี้ไม่ได้อยู่ระหว่างนับ");
    if (!cancel) {
      if (r.status !== "cancelled") return bad("ย้อนได้เฉพาะรอบที่ยกเลิกไว้");
      const { data: other } = await admin.from("erp_wh_floor_counts").select("id").eq("floor_id", r.floor_id).eq("status", "counting").maybeSingle();
      if (other) return bad("ชั้นนี้มีรอบนับใหม่เปิดอยู่แล้ว ย้อนรอบเก่าไม่ได้", 409);
    }
    for (const l of r.rounds) for (const pid of l.part_ids) {
      // รอบโซนที่ปิด/ยกเลิกไปแล้ว ข้ามได้ (updatePart ตอบ 400) — ไม่ให้ขวางการยกเลิกรอบชั้น
      await updatePart(admin, actor, true, { countId: l.count_id, partId: pid, op: cancel ? "cancel" : "restore" });
    }
    const before = { status: r.status, cancelled_at: r.cancelled_at, cancel_reason: r.cancel_reason };
    const after = cancel
      ? { status: "cancelled", cancelled_at: now, cancelled_by: actor.email, cancel_reason: typeof body.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 300) : null }
      : { status: "counting", cancelled_at: null, cancelled_by: null, cancel_reason: null };
    const { error } = await admin.from("erp_wh_floor_counts").update({ ...after, updated_at: now }).eq("id", r.id);
    if (error) return bad(error.code === "23505" ? "ชั้นนี้มีรอบนับใหม่เปิดอยู่แล้ว" : "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit(cancel ? "cancel" : "restore", r.id, { round_no: r.round_no, changes: auditDiff(before, { status: after.status, cancelled_at: after.cancelled_at, cancel_reason: after.cancel_reason }) });
    return NextResponse.json({ error: null });
  }

  if (action === "applied") {
    if (r.status !== "counting") return bad("รอบนี้ไม่ได้อยู่ระหว่างนับ");
    const ids = r.rounds.map((x) => x.count_id);
    const { data: cs } = ids.length ? await admin.from("erp_stock_counts").select("id, count_no, status, applied_at, apply_summary").in("id", ids) : { data: [] };
    const list = (cs ?? []) as { id: string; count_no: string | null; status: string; applied_at: string | null; apply_summary: unknown }[];
    const notYet = list.filter((c) => c.status !== "applied");
    if (notYet.length) return bad(`ยังไม่ได้ปรับยอดรอบ ${notYet.map((c) => c.count_no ?? "").join(", ")}`);
    const result = list.map((c) => ({ count_id: c.id, count_no: c.count_no, applied_at: c.applied_at, adjusted: Array.isArray(c.apply_summary) ? c.apply_summary.length : 0 }));
    const after = { status: "applied", applied_at: now, applied_by: actor.email, apply_result: result };
    const { error } = await admin.from("erp_wh_floor_counts").update({ ...after, done_at: r.done_at ?? now, updated_at: now }).eq("id", r.id);
    if (error) return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    await audit("apply", r.id, { round_no: r.round_no, result, changes: auditDiff({ status: r.status, applied_at: null }, { status: "applied", applied_at: now }) });
    return NextResponse.json({ result, error: null });
  }

  return bad("ไม่รู้จักคำสั่งนี้");
}
