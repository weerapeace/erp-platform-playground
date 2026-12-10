/**
 * ใบสั่งผลิตไม่เรียบร้อย (แผง "ไม่เรียบร้อย" บนแดชบอร์ดผลิต) — /api/mo/issues-board
 *   GET  → { items, counts, ignored_counts, settings, can } · กติกากลาง lib/mo-issues (classifyMoIssues)
 *   POST { action: "ignore", keys, reason }  "ไม่ต้องเตือนใบนี้" (ต้องมีเหตุผล · ตารางเดียวกับหน้าเทียบใบสั่งขาย mo_so_match_ignores)
 *        { action: "unignore", keys }        กดคืน
 *        { action: "reopen", items: [{ id, status }] } ย้อนการปิด/ยกเลิกที่เพิ่งกดจากแผงนี้ (คืนสถานะเดิม)
 *   ปิด/ยกเลิก = /api/mo/bulk-status (กฎกลาง lib/mo-workflow) · เลื่อนกำหนด = /api/mo/bulk-due-date · ใส่แบรนด์ = MissingBrandModal
 *   ตั้งค่า (เกณฑ์เดือน · เปิด/ปิดกอง) = ui_config admin_mo_issues ผ่าน /api/ui-config (แอดมิน · audit setting_change)
 * สิทธิ์: อ่าน products.view · ไม่ต้องเตือน = work_board.dispatch หรือ products.edit · ย้อนปิด/ยกเลิก = work_board.dispatch · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { fetchAllPages } from "@/lib/fetch-all";
import { writeAudit, writeAuditMany, auditDiff } from "@/lib/audit";
import { todayBangkok } from "@/lib/date";
import { SKU_COVER_SELECT, coverUrl, resolveSkuCover } from "@/lib/sku-cover";
import { classifyMoIssues, parseIssueSettings, ISSUE_SETTINGS_KEY, type IssueMoIn, type IssueWoFacts } from "@/lib/mo-issues";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Row = Record<string, unknown>;
const n = (v: unknown) => { const x = Number(v); return isFinite(x) ? x : 0; };
const OPEN_STATUSES = ["draft", "confirmed", "in_progress"];

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [mos, links, wos, ign, cfg, canStatus, canEdit] = await Promise.all([
      fetchAllPages<Row>((f, t) => admin.from("manufacturing_orders")
        .select("id, mo_no, product_sku, product_name, qty, status, is_active, bom_code, due_date, order_date, created_at")
        .not("is_active", "is", false).not("status", "in", "(done,cancelled)").order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_sales_links").select("id, mo_id, qty").not("is_active", "is", false).order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_work_orders").select("id, mo_no, qty, received_qty, status").eq("is_active", true).order("id").range(f, t), { strict: true }),
      fetchAllPages<Row>((f, t) => admin.from("mo_so_match_ignores").select("id, issue_key, reason, created_by_name, created_at").like("issue_key", "iss:%").order("id").range(f, t), { strict: true }),
      admin.from("ui_config").select("value").eq("key", ISSUE_SETTINGS_KEY).maybeSingle(),
      apiCan(request, "work_board.dispatch"), apiCan(request, "products.edit"),
    ]);
    const soldByMo = new Map<string, number>();
    for (const l of links) { const k = String(l.mo_id ?? ""); if (k) soldByMo.set(k, (soldByMo.get(k) ?? 0) + n(l.qty)); }
    const woByMoNo = new Map<string, IssueWoFacts>();
    for (const w of wos) {
      if (w.status === "cancelled") continue;
      const k = String(w.mo_no ?? ""); const f = woByMoNo.get(k) ?? { dispatched: 0, received: 0, open: 0 };
      f.dispatched += n(w.qty); f.received += n(w.received_qty); if (w.status !== "done") f.open += 1;
      woByMoNo.set(k, f);
    }
    const ignores = new Map(ign.map((r) => [String(r.issue_key), { reason: (r.reason as string) ?? null, by: (r.created_by_name as string) ?? null, at: (r.created_at as string) ?? null }]));
    const settings = parseIssueSettings((cfg.data as { value?: unknown } | null)?.value);
    const r = classifyMoIssues({ mos: mos as unknown as IssueMoIn[], soldByMo, woByMoNo, ignores, settings, today: todayBangkok() });
    // รูปปก SKU (ของตัวเอง → ของ Parent) — ดึงเฉพาะรหัสที่มีในรายการ แบ่งชุดกัน URL ยาว
    const codes = [...new Set(r.items.map((i) => i.sku).filter(Boolean))];
    const imgOf = new Map<string, string | null>();
    for (let i = 0; i < codes.length; i += 150) {
      const { data: skus } = await admin.from("skus_v2").select(`code, ${SKU_COVER_SELECT}`).in("code", codes.slice(i, i + 150));
      for (const k of (skus ?? []) as Row[]) imgOf.set(String(k.code), coverUrl(resolveSkuCover(k).key));
    }
    for (const it of r.items) it.image_url = imgOf.get(it.sku) ?? null;
    return NextResponse.json({
      items: r.items, counts: r.counts, ignored_counts: r.ignoredCounts, settings,
      can: { status: canStatus, due: canEdit, ignore: canStatus || canEdit }, error: null,
    });
  } catch {
    return NextResponse.json({ items: [], counts: null, error: "โหลดข้อมูลไม่ครบ ลองใหม่อีกครั้ง", retryable: true }, { status: 503 });
  }
}

type Body = { action?: string; keys?: unknown[]; reason?: unknown; items?: { id?: unknown; status?: unknown }[] };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  let b: Body;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };

  if (b.action === "ignore" || b.action === "unignore") {
    if (!(await apiCan(request, "work_board.dispatch")) && !(await apiCan(request, "products.edit")))
      return NextResponse.json({ error: "คุณไม่มีสิทธิ์ตั้ง ไม่ต้องเตือน" }, { status: 403 });
    const keys = [...new Set((b.keys ?? []).map(String).filter((k) => /^iss:[a-z_]+:mo:[\w-]+$/.test(k)))].slice(0, 500);
    if (!keys.length) return NextResponse.json({ error: "ยังไม่ได้เลือกรายการ" }, { status: 400 });
    if (b.action === "ignore") {
      const reason = String(b.reason ?? "").trim().slice(0, 500);
      if (!reason) return NextResponse.json({ error: "ใส่เหตุผลก่อน ว่าทำไมไม่ต้องเตือน" }, { status: 400 });
      const { error } = await admin.from("mo_so_match_ignores").upsert(keys.map((k) => ({
        issue_key: k, kind: k.split(":")[1], reason, created_by: user?.id ?? null, created_by_name: user?.email ?? null,
      })), { onConflict: "issue_key" });
      if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400 });
      await writeAudit(admin, { action: "mo_issue.ignore", entityType: "mo_so_match", entityId: null, ...actor,
        metadata: { keys, reason, changes: auditDiff({ ignored: false }, { ignored: true }) } });
      return NextResponse.json({ ok: true, error: null });
    }
    const { data: old } = await admin.from("mo_so_match_ignores").select("issue_key, reason").in("issue_key", keys);
    const { error } = await admin.from("mo_so_match_ignores").delete().in("issue_key", keys);
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 400 });
    await writeAudit(admin, { action: "mo_issue.unignore", entityType: "mo_so_match", entityId: null, ...actor,
      metadata: { keys, was: old ?? [], changes: auditDiff({ ignored: true }, { ignored: false }) } });
    return NextResponse.json({ ok: true, error: null });
  }

  if (b.action === "reopen") {
    const deny = await guardApi(request, "work_board.dispatch"); if (deny) return deny;
    const items = (b.items ?? []).map((x) => ({ id: String(x.id ?? ""), status: String(x.status ?? "") }))
      .filter((x) => x.id && OPEN_STATUSES.includes(x.status)).slice(0, 500);
    if (!items.length) return NextResponse.json({ error: "ไม่มีรายการให้ย้อน" }, { status: 400 });
    const done: { id: string; mo_no: string; from: string; to: string }[] = [];
    for (const it of items) {
      const { data } = await admin.from("manufacturing_orders").update({ status: it.status, updated_at: new Date().toISOString() })
        .eq("id", it.id).eq("is_active", true).in("status", ["done", "cancelled"]).select("id, mo_no, status");
      const row = (data ?? [])[0] as Row | undefined;
      if (row) done.push({ id: it.id, mo_no: String(row.mo_no ?? ""), from: "done/cancelled", to: it.status });
    }
    await writeAuditMany(admin, done.map((d) => ({ action: "reopen", entityType: "mo", entityId: d.id, ...actor,
      metadata: { mo_no: d.mo_no, field: "status", new_value: d.to, reason: "ย้อนกลับจากแผงไม่เรียบร้อย (แดชบอร์ดผลิต)", changes: auditDiff({ status: d.from }, { status: d.to }) } })));
    return NextResponse.json({ ok: true, reopened: done.length, error: null });
  }
  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
