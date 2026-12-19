/**
 * GET /api/qc-warehouse/flow?range=30d            → { stats: QcFlowStat[] } ตัวเลข 12 ทางเข้า–ออก QC + จำนวนที่ค้างเกิน 7 วัน
 * GET /api/qc-warehouse/flow?range=30d&path=ship  → { rows } รายการล่าสุดของทางนั้น (ใคร · เมื่อไหร่ · ใบไหน · กี่ชิ้น) สูงสุด 50
 * สิทธิ์ qc.view · อ่านอย่างเดียว · กติกาจับคู่ประวัติ → ทาง = lib/qc-flow.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { QC_FLOW_ACTIONS, QC_FLOW_PATHS, QC_FLOW_RANGES, QC_STALE_DAYS, addEvent, classifyQcAudit, emptyStats, rangeStart, type QcFlowKey, type QcFlowRange } from "@/lib/qc-flow";

export const dynamic = "force-dynamic";

type AuditRow = { id: string; action: string; created_at: string; metadata: Record<string, unknown> | null };
type SubRow = { id: string; mo_no: string | null; sku: string | null; qty: number | null; created_at: string; craftsman_name: string | null; created_by_name: string | null };
export type QcFlowRow = { id: string; at: string; actor: string | null; mo_no: string | null; sku: string | null; qty: number };

const PAGE = 1000;
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "qc.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  const range = (QC_FLOW_RANGES as string[]).includes(sp.get("range") ?? "") ? (sp.get("range") as QcFlowRange) : "30d";
  const path = sp.get("path") as QcFlowKey | null;
  if (path && !QC_FLOW_PATHS.some((p) => p.key === path)) return NextResponse.json({ error: "ไม่รู้จักทางนี้" }, { status: 400 });
  const since = rangeStart(range);

  try {
    // ── รายการล่าสุดของทางเดียว ──
    if (path) {
      if (path === "submit") {
        const { data, error } = await admin.from("wo_submissions").select("id, mo_no, sku, qty, created_at, craftsman_name, created_by_name")
          .gte("created_at", since).order("created_at", { ascending: false }).limit(50);
        if (error) throw new Error(error.message);
        const rows: QcFlowRow[] = ((data ?? []) as SubRow[]).map((s) => ({ id: s.id, at: s.created_at, actor: s.craftsman_name ?? s.created_by_name, mo_no: s.mo_no, sku: s.sku, qty: Number(s.qty) || 0 }));
        return NextResponse.json({ rows, error: null });
      }
      const rows: QcFlowRow[] = [];
      for (let from = 0; rows.length < 50 && from < 5 * PAGE; from += PAGE) {
        const { data, error } = await admin.from("audit_logs").select("id, action, created_at, metadata")
          .in("action", [...QC_FLOW_ACTIONS]).gte("created_at", since).order("created_at", { ascending: false }).range(from, from + PAGE - 1);
        if (error) throw new Error(error.message);
        for (const a of (data ?? []) as AuditRow[]) {
          const c = classifyQcAudit(a); if (!c || c.key !== path) continue;
          const m = a.metadata ?? {};
          rows.push({ id: a.id, at: a.created_at, actor: str(m.actor), mo_no: str(m.mo_no), sku: str(m.sku), qty: c.qty });
          if (rows.length >= 50) break;
        }
        if ((data ?? []).length < PAGE) break;
      }
      return NextResponse.json({ rows, error: null });
    }

    // ── ตัวเลขทุกทาง ──
    const stats = emptyStats();
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin.from("audit_logs").select("id, action, created_at, metadata")
        .in("action", [...QC_FLOW_ACTIONS]).gte("created_at", since).order("created_at", { ascending: true }).range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const a of (data ?? []) as AuditRow[]) { const c = classifyQcAudit(a); if (c) addEvent(stats, c.key, c.qty, a.created_at); }
      if ((data ?? []).length < PAGE) break;
    }
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await admin.from("wo_submissions").select("qty, created_at").gte("created_at", since).order("created_at").range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      for (const s of (data ?? []) as { qty: number | null; created_at: string }[]) addEvent(stats, "submit", Number(s.qty) || 0, s.created_at);
      if ((data ?? []).length < PAGE) break;
    }

    // ── ค้างเกิน 7 วัน (ข้อเสนอ 3) — คิวรอ QC · กำลังซ่อม · ของเสียบนชั้น ──
    const staleBefore = new Date(Date.now() - QC_STALE_DAYS * 86400_000).toISOString();
    const [wo, items] = await Promise.all([
      admin.from("mo_work_orders").select("received_qty, qc_pulled_qty, updated_at").gt("received_qty", 0).lt("updated_at", staleBefore).eq("is_active", true).limit(5000),
      admin.from("qc_warehouse_items").select("status, created_at").in("status", ["repairing", "defect"]).lt("created_at", staleBefore).limit(5000),
    ]);
    stats.submit.stale = ((wo.data ?? []) as { received_qty: number | null; qc_pulled_qty: number | null }[]).filter((w) => (Number(w.received_qty) || 0) - (Number(w.qc_pulled_qty) || 0) > 0).length;
    for (const it of (items.data ?? []) as { status: string }[]) { if (it.status === "repairing") stats.repair.stale += 1; else stats.move.stale += 1; }

    return NextResponse.json({ range, since, stats: QC_FLOW_PATHS.map((p) => stats[p.key]), error: null });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
