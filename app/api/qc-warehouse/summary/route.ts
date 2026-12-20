/**
 * GET /api/qc-warehouse/summary?month=YYYY-MM[&worker=ชื่อช่าง] → { summary: QcMonthSummary, workers: string[] }
 *   สรุปรายเดือน QC (แท็บ "สรุปรายเดือน" หน้าโกดัง QC + ใบพิมพ์ /print/qc-monthly) · สิทธิ์ qc.view · อ่านอย่างเดียว
 *   &detail=1 → เพิ่ม sheets[] ใบรายช่าง (สรุปของช่างคนนั้น + งานที่ส่งตรวจ + ของเสีย) สำหรับ /print/qc-monthly?mode=workers
 *   ดึงประวัติดิบ → ตัวคำนวณ lib/qc-monthly-summary.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isMonthKey, monthRange, shiftMonth, summarizeQcMonth, bkkDay, type QcDefect, type QcRecv, type QcRepair, type QcShip } from "@/lib/qc-monthly-summary";

export const dynamic = "force-dynamic";

type Audit = { id: string; action: string; entity_id: string | null; actor_user_id: string | null; created_at: string; metadata: Record<string, unknown> | null };
type Admin = ReturnType<typeof supabaseAdmin>;
export type QcWorkerSheet = {
  worker: string; summary: ReturnType<typeof summarizeQcMonth>;
  jobs: { day: string; sku: string | null; sku_name: string | null; good: number; bad: number }[];
  defects: { day: string; sku: string | null; reason: string | null; qty: number }[];
};
const PAGE = 1000;
const n = (v: unknown) => Number(v) || 0;
const s = (v: unknown) => (typeof v === "string" && v ? v : null);

async function allAudits(admin: Admin, actions: string[], from: string, to: string): Promise<Audit[]> {
  const out: Audit[] = [];
  for (let off = 0; ; off += PAGE) {
    const { data, error } = await admin.from("audit_logs").select("id, action, entity_id, actor_user_id, created_at, metadata")
      .in("action", actions).gte("created_at", from).lt("created_at", to).order("created_at").range(off, off + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as Audit[]));
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}
const chunks = <T,>(a: T[], size = 200) => Array.from({ length: Math.ceil(a.length / size) }, (_, i) => a.slice(i * size, i * size + size));

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  const now = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 7);
  const month = isMonthKey(sp.get("month")) ? (sp.get("month") as string) : now;
  const worker = (sp.get("worker") ?? "").trim() || null;

  try {
    const cur = monthRange(month);
    const trendStart = monthRange(shiftMonth(month, -5)).start;

    // ── ตรวจรับ 6 เดือน (เดือนนี้ + เดือนก่อน + แนวโน้ม) ──
    // ยิงพร้อมกัน (เดิมทีละรอบ ~8 รอบ = ช้า · เจ้าของบอก 2026-12-20 "โหลดนาน")
    const staleBefore = new Date(Date.now() - 7 * 86400_000).toISOString();
    const [recvAudits, defRes, otherAudits, staleRes] = await Promise.all([
      allAudits(admin, ["qc.receive"], trendStart, cur.end),
      admin.from("defect_logs").select("created_at, worker, sku, qty, defect_type, cause, is_active").gte("created_at", cur.start).lt("created_at", cur.end).limit(5000),
      allAudits(admin, ["qc.repair", "qc.ship"], cur.start, cur.end),
      admin.from("qc_warehouse_items").select("id", { count: "exact", head: true }).lt("created_at", staleBefore),
    ]);
    const staleNow = staleRes.count;
    const woIds = [...new Set(recvAudits.map((a) => a.entity_id).filter((x): x is string => !!x))];
    const woWorker = new Map<string, string | null>();
    const woName = new Map<string, string | null>();
    const userIds = [...new Set(recvAudits.map((a) => a.actor_user_id).filter((x): x is string => !!x))];
    const nameOf = new Map<string, string>();
    await Promise.all([
      ...chunks(woIds).map(async (ids) => {
        const { data } = await admin.from("mo_work_orders").select("id, assignee_name, product_name").in("id", ids);
        for (const w of (data ?? []) as { id: string; assignee_name: string | null; product_name: string | null }[]) { woWorker.set(w.id, w.assignee_name); woName.set(w.id, w.product_name); }
      }),
      (async () => {
        if (!userIds.length) return;
        const { data } = await admin.from("user_profiles").select("id, display_name, username").in("id", userIds);
        for (const p of (data ?? []) as { id: string; display_name: string | null; username: string | null }[]) nameOf.set(p.id, p.display_name || p.username || "—");
      })(),
    ]);
    const toRecv = (a: Audit): QcRecv => {
      const m = a.metadata ?? {};
      const badArr = Array.isArray(m.bad) ? (m.bad as { qty?: unknown }[]).reduce((t, b) => t + n(b?.qty), 0) : n(m.bad);
      return {
        at: a.created_at, wo_id: a.entity_id,
        worker: s(m.worker) ?? (a.entity_id ? woWorker.get(a.entity_id) ?? null : null),
        inspector: (a.actor_user_id && nameOf.get(a.actor_user_id)) || s(m.actor),
        sku: s(m.sku), sku_name: s(m.sku_name) ?? (a.entity_id ? woName.get(a.entity_id) ?? null : null), good: n(m.good), bad: badArr,
      };
    };
    const allRecv = recvAudits.map(toRecv);
    const inMonth = (iso: string, mo: string) => bkkDay(iso).startsWith(mo);
    const receives = allRecv.filter((r) => inMonth(r.at, month));
    const prevMonth = shiftMonth(month, -1);
    const trend = allRecv.map((r) => ({ month: bkkDay(r.at).slice(0, 7), worker: r.worker || "ไม่ระบุ", inspected: r.good + r.bad, bad: r.bad }));

    // ── ของเสีย · ซ่อม · ส่งออก (เดือนนี้) ──
    if (defRes.error) throw new Error(defRes.error.message);
    const defects: QcDefect[] = ((defRes.data ?? []) as { created_at: string; worker: string | null; sku: string | null; qty: number | null; defect_type: string | null; cause: string | null; is_active: boolean | null }[])
      .filter((d) => d.is_active !== false)
      .map((d) => ({ at: d.created_at, worker: d.worker, sku: d.sku, qty: n(d.qty), reason: d.defect_type || d.cause }));
    const repairs: QcRepair[] = otherAudits.filter((a) => a.action === "qc.repair").map((a) => {
      const m = a.metadata ?? {}; const sub = m.sub === "receive" ? "receive" : m.sub === "send" ? "send" : "cancel";
      return { at: a.created_at, sub, qty: n(m.qty), good: n(m.good), scrap: n(m.scrap), repair_by: s(m.repair_by) };
    });
    const shipA = otherAudits.filter((a) => a.action === "qc.ship");
    const moNos = [...new Set(shipA.map((a) => s(a.metadata?.mo_no)).filter((x): x is string => !!x))];
    const dueOf = new Map<string, string | null>();
    await Promise.all(chunks(moNos).map(async (ids) => {
      const { data } = await admin.from("manufacturing_orders").select("mo_no, due_date").in("mo_no", ids);
      for (const mo of (data ?? []) as { mo_no: string; due_date: string | null }[]) dueOf.set(mo.mo_no, mo.due_date ? String(mo.due_date).slice(0, 10) : null);
    }));
    const ships: QcShip[] = shipA.map((a) => {
      const m = a.metadata ?? {}; const mo = s(m.mo_no);
      return { at: a.created_at, wo_id: s(m.wo_id), qty: n(m.qty), mode: s(m.mode) ?? "sales_wh", worker: s(m.worker), sku: s(m.sku), mo_no: mo, due: mo ? dueOf.get(mo) ?? null : null };
    });

    // วันตรวจรับครั้งแรกของใบที่ส่งออกเดือนนี้ (อาจรับก่อนช่วง 6 เดือน)
    const firstRecvAt: Record<string, string> = {};
    for (const r of allRecv) if (r.wo_id && !firstRecvAt[r.wo_id]) firstRecvAt[r.wo_id] = r.at;
    const missing = [...new Set(ships.map((x) => x.wo_id).filter((x): x is string => !!x && !firstRecvAt[x]))];
    const early = await Promise.all(chunks(missing).map(async (ids) => {
      const { data } = await admin.from("audit_logs").select("entity_id, created_at").eq("action", "qc.receive").in("entity_id", ids).order("created_at").limit(5000);
      return (data ?? []) as { entity_id: string; created_at: string }[];
    }));
    for (const rows of early) for (const r of rows) if (!firstRecvAt[r.entity_id] || r.created_at < firstRecvAt[r.entity_id]) firstRecvAt[r.entity_id] = r.created_at;

    const input = { month, receives, defects, repairs, ships, firstRecvAt, trend, staleNow: staleNow ?? 0 };
    const prevOf = (w: string | null) => { const pr = w ? allRecv.filter((r) => inMonth(r.at, prevMonth) && (r.worker || "ไม่ระบุ") === w) : allRecv.filter((r) => inMonth(r.at, prevMonth)); return { inspected: pr.reduce((t, r) => t + r.good + r.bad, 0), bad: pr.reduce((t, r) => t + r.bad, 0) }; };
    const summary = summarizeQcMonth({ ...input, prev: prevOf(worker) }, { worker });
    const workers = [...new Set(receives.map((r) => r.worker || "ไม่ระบุ").concat(defects.map((d) => d.worker || "ไม่ระบุ")))].sort((a, b) => a.localeCompare(b, "th"));
    let sheets: QcWorkerSheet[] | undefined;
    if (sp.get("detail") === "1") {
      sheets = (worker ? [worker] : workers).map((w) => ({
        worker: w,
        summary: summarizeQcMonth({ ...input, prev: prevOf(w) }, { worker: w }),
        jobs: receives.filter((r) => (r.worker || "ไม่ระบุ") === w).map((r) => ({ day: bkkDay(r.at), sku: r.sku, sku_name: r.sku_name, good: r.good, bad: r.bad })),
        defects: defects.filter((d) => (d.worker || "ไม่ระบุ") === w).map((d) => ({ day: bkkDay(d.at), sku: d.sku, reason: d.reason, qty: d.qty })),
      }));
    }
    return NextResponse.json({ summary, workers, sheets, error: null });
  } catch (e) {
    return NextResponse.json({ summary: null, workers: [], error: "โหลดสรุปไม่สำเร็จ กรุณาลองใหม่", details: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
