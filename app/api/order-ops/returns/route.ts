/**
 * API ↩️ รับของคืน & ออเดอร์ยกเลิก/คืน — หน้า /order-ops/returns (กติกา lib/order-returns · ข้อมูล lib/order-returns-server)
 *
 * GET    (ไม่มีพารามิเตอร์) รายการออเดอร์ยกเลิก/คืนทุกร้าน + ตัวนับ · ?lookup=<เลขออเดอร์/พัสดุ/คำขอ> · ?order_id=
 *        ?refunds=1 คำขอคืนเงินจากเมลที่ยังไม่รู้ออเดอร์ · ?report=1&from=YYYY-MM-DD&to=YYYY-MM-DD · ?options=1 เหตุผลคืน
 *        ?ids=<case,…> ข้อมูลใบรับคืน (หน้าพิมพ์)
 * POST   {action:"receive"} บันทึกรับคืน (ติ๊ก ครบ/ขาด/เสียหาย + รูป + คลิป) · {action:"mark", status} เปลี่ยนสถานะจากรายการ
 *        {action:"undo"} ย้อนการกดล่าสุด · {action:"link_refund"} ผูกเลขคำขอคืนเงินกับออเดอร์ · {action:"to_repair"} ส่งต่อเป็นงานซ่อม
 *        {action:"unlink_repair"} ย้อนการส่งต่อ · {action:"settings", alert_days} (order_ops.manage)
 * DELETE {case_id} ย้ายลงถังขยะ · {case_id, restore:true} กู้คืน
 *
 * ⚠️ แบบ A (เจ้าของเลือก 2026-11-29): ไม่เขียนสต็อก · ไม่เปลี่ยนสถานะออเดอร์ · ไม่ส่งอะไรขึ้นร้าน — จดลง after_sales_cases เท่านั้น
 * สิทธิ์: order_ops.view / edit / delete / manage · ทุกการเขียนลง audit_logs (changes)
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { canMoveCase, cleanOrderNo, isValidCaseStatus } from "@/lib/order-ops";
import { whoAmI } from "@/lib/order-ops-server";
import { isRefForCategory } from "@/lib/file-ref";
import { buildReturnReport, cleanAlertDays, cleanReturnLines, isRefundRef, linesUnchecked, returnSummary, type ReturnLine } from "@/lib/order-returns";
import { CASE_COLS, listReturns, listUnlinkedRefunds, loadAlertDays, loadReportCases, lookupByOrderId, lookupReturn } from "@/lib/order-returns-server";
import { awaitingProblemForOrder, problemById, problemByReturnTracking } from "@/lib/order-problems-server";
import { AWAITS_RETURN } from "@/lib/order-problems";
import { stockInReturn, stockOutReturn } from "@/lib/order-returns-stock-server";
import { opsStockInEnabled } from "@/lib/order-ops-legacy-server";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const ENTITY = "after_sales_cases";
const uuidRe = /^[0-9a-f-]{36}$/i;
const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const str = (v: unknown, max = 500): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const isoDate = (v: string | null, fallback: Date) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+07:00`) : fallback);

export async function GET(request: Request) {
  const denied = await guardApi(request, "order_ops.view");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  try {
    const code = sp.get("lookup");
    if (code != null) {
      let hit = await lookupReturn(admin, code);
      // เลขพัสดุที่ลูกค้าส่งกลับ (เรื่องปัญหา) ไม่อยู่ในออเดอร์ → ค้นจากเรื่องปัญหา (ข้อเสนอ 4 หน้าปัญหา)
      const byTrack = hit ? null : await problemByReturnTracking(admin, code);
      if (!hit && byTrack?.platform_order_id) hit = await lookupByOrderId(admin, String(byTrack.platform_order_id));
      if (!hit) return NextResponse.json({ error: `ไม่พบออเดอร์ "${code}" — ลองยิงเลขออเดอร์ หรือเลขพัสดุ`, not_found: true }, { status: 404 });
      const pr = byTrack ?? (hit.order ? await awaitingProblemForOrder(admin, hit.order.id) : null);
      const problem = pr ? { id: String(pr.id), status: String(pr.status), problem_type: pr.problem_type ?? null, return_tracking_no: pr.return_tracking_no ?? null } : null;
      return NextResponse.json({ ...hit, problem });
    }
    const oid = sp.get("order_id");
    if (oid) {
      if (!uuidRe.test(oid)) return bad("รหัสออเดอร์ไม่ถูกต้อง");
      const hit = await lookupByOrderId(admin, oid);
      return hit ? NextResponse.json(hit) : bad("ไม่พบออเดอร์", 404);
    }
    if (sp.get("refunds")) return NextResponse.json({ refunds: await listUnlinkedRefunds(admin) });
    if (sp.get("options")) {
      const { data } = await admin.from("order_ops_options").select("label").eq("kind", "return_reason").eq("is_active", true).order("sort_order");
      return NextResponse.json({ reasons: ((data ?? []) as Row[]).map((r) => String(r.label)), alert_days: await loadAlertDays(admin) });
    }
    if (sp.get("report")) {
      const to = isoDate(sp.get("to"), new Date());
      const toEnd = new Date(to.getTime() + (sp.get("to") ? 86_400_000 : 0));
      const from = isoDate(sp.get("from"), new Date(toEnd.getTime() - 90 * 86_400_000));
      return NextResponse.json({ report: buildReturnReport(await loadReportCases(admin, from.toISOString(), toEnd.toISOString())), from: from.toISOString(), to: toEnd.toISOString() });
    }
    const ids = (sp.get("ids") ?? "").split(",").filter((x) => uuidRe.test(x)).slice(0, 50);
    if (ids.length) {
      const { data } = await admin.from(ENTITY).select(CASE_COLS).in("id", ids).eq("kind", "return");
      return NextResponse.json({ cases: data ?? [] });
    }
    return NextResponse.json(await listReturns(admin));
  } catch (e) {
    console.error("[order-ops/returns GET]", e);
    return bad("โหลดข้อมูลไม่สำเร็จ ลองใหม่", 500);
  }
}

/** ใบงานคืนของออเดอร์ (ยังไม่ลบ) */
async function caseOfOrder(admin: ReturnType<typeof supabaseAdmin>, orderId: string): Promise<Row | null> {
  const { data } = await admin.from(ENTITY).select(CASE_COLS).eq("kind", "return").eq("platform_order_id", orderId).is("deleted_at", null).maybeSingle();
  return (data as Row | null) ?? null;
}
async function caseById(admin: ReturnType<typeof supabaseAdmin>, id: string): Promise<Row | null> {
  const { data } = await admin.from(ENTITY).select(CASE_COLS).eq("id", id).maybeSingle();
  return (data as Row | null) ?? null;
}

/** ข้อมูลตั้งต้นของใบงานคืนใหม่จากออเดอร์ */
async function baseFromOrder(admin: ReturnType<typeof supabaseAdmin>, orderId: string): Promise<Row | null> {
  const hit = await lookupByOrderId(admin, orderId);
  if (!hit?.order) return null;
  const o = hit.order;
  return {
    kind: "return", platform_order_id: o.id, order_no: o.order_no || "-", platform: o.platform, customer_name: o.customer_name,
    tracking_no: o.tracking_no, platform_status: o.platform_status, refund_ref: hit.refund_ref,
    sku: hit.lines[0]?.sku_code ?? null, qty: Math.max(1, hit.lines.reduce((a, l) => a + l.qty, 0)),
    return_items: hit.lines,
  };
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as Row;
  const action = String(body.action ?? "");
  // รับเข้าสต๊อกจริง (ข้อ E1) = แตะยอดสต๊อก → สิทธิ์จัดการเท่านั้น
  const denied = await guardApi(request, action === "settings" || action === "stock_in" || action === "stock_out" ? "order_ops.manage" : "order_ops.edit");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const audit = (act: string, id: string | null, meta: Row) => writeAudit(admin, { action: act, entityType: ENTITY, entityId: id, actorId: me.id, actorName: me.name, metadata: meta });

  if (action === "settings") {
    const days = cleanAlertDays(body.alert_days);
    const before = await loadAlertDays(admin);
    const { error } = await admin.from("order_ops_options").update({ value: String(days) }).eq("kind", "return_setting").eq("label", "alert_days");
    if (error) return bad("บันทึกค่าตั้งไม่สำเร็จ", 500);
    await audit("order_returns.settings", null, { changes: [{ field: "alert_days", old: before, new: days, label: "เตือนเมื่อของยังไม่กลับเกิน (วัน)" }] });
    return NextResponse.json({ ok: true, alert_days: days });
  }

  // ── บันทึกรับคืน (สถานีสแกน) ──
  if (action === "receive") {
    const parsed = cleanReturnLines(body.lines);
    if (!parsed.ok) return bad(parsed.error);
    const lines = parsed.lines;
    const photos = (Array.isArray(body.photos) ? body.photos : []).map(String).filter((r) => isRefForCategory(r, "return_evidence")).slice(0, 20);
    const clip = body.clip && typeof body.clip === "object" ? body.clip as Row : null;
    const clipMeta = clip ? {
      local_id: str(clip.local_id, 120), station: str(clip.station, 80), size: Number(clip.size) || 0, duration_sec: Number(clip.duration_sec) || 0,
      mime: str(clip.mime, 60), sha256: str(clip.sha256, 80), created_at: new Date().toISOString(),
    } : null;
    const orderId = typeof body.order_id === "string" && uuidRe.test(body.order_id) ? body.order_id : null;
    const caseId = typeof body.case_id === "string" && uuidRe.test(body.case_id) ? body.case_id : null;
    let before = caseId ? await caseById(admin, caseId) : orderId ? await caseOfOrder(admin, orderId) : null;
    if (before && before.kind !== "return") return bad("ใบนี้ไม่ใช่งานคืนสินค้า");
    const status = linesUnchecked(lines) === 0 ? "checked" : "received";
    const now = new Date().toISOString();
    const ev = (before?.evidence ?? {}) as { photos?: string[]; clips?: Row[] };
    const patch: Row = {
      return_items: lines, status, received_at: before?.received_at ?? now, received_by_name: before?.received_by_name ?? me.name,
      checked_at: status === "checked" ? now : null,
      sku: lines[0]?.sku_code ?? null, qty: Math.max(1, lines.reduce((a, l) => a + l.qty, 0)),
      evidence: { photos: [...new Set([...(ev.photos ?? []), ...photos])].slice(0, 40), clips: [...(ev.clips ?? []), ...(clipMeta ? [clipMeta] : [])].slice(-10) },
      ...("note" in body ? { note: str(body.note, 2000) } : {}),
      ...("return_reason" in body ? { return_reason: str(body.return_reason, 120) } : {}),
    };
    // ของมาถึงจริง = รับได้จากทุกสถานะ (แม้เคยกด "ไม่มีของกลับ") · ปิดเรื่องแล้วแก้ผลตรวจ = เก็บสถานะปิดไว้ (ไม่เปิดเรื่องใหม่เอง)
    if (before && String(before.status) === "closed") patch.status = "closed";
    let created = false;
    let row: Row | null = null;
    if (!before) {
      const base = orderId ? await baseFromOrder(admin, orderId) : null;
      const manualNo = cleanOrderNo(String(body.order_no ?? ""));
      if (!base && !manualNo) return bad("ไม่รู้ว่าเป็นของคืนของออเดอร์ไหน");
      const ins = { ...(base ?? { kind: "return", order_no: manualNo }), ...patch, created_by: me.id, created_by_name: me.name };
      const { data, error } = await admin.from(ENTITY).insert(ins).select(CASE_COLS).single();
      if (error?.code === "23505" && orderId) before = await caseOfOrder(admin, orderId);   // มีคนบันทึกพร้อมกัน → แก้ใบเดิมแทน
      else if (error) { console.error("[returns receive]", error); return bad("บันทึกรับคืนไม่สำเร็จ ลองใหม่", 500); }
      else { row = data as Row; created = true; }
    }
    if (!row && before) {
      const { data, error } = await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", String(before.id)).select(CASE_COLS).single();
      if (error) { console.error("[returns receive]", error); return bad("บันทึกรับคืนไม่สำเร็จ ลองใหม่", 500); }
      row = data as Row;
    }
    const sum = returnSummary(lines);
    await audit(created ? "order_returns.receive" : "order_returns.update", String(row!.id), {
      order_no: row!.order_no, summary: sum.text, photos: photos.length, clip: !!clipMeta,
      ...auditChangeMeta(before, patch, { opaque: ["return_items", "evidence"] }),
    });
    // เรื่องปัญหาที่รอของจากลูกค้า → เลื่อนเป็น "ได้ของกลับ" + ผูกใบรับคืน (ข้อเสนอ 4 หน้าปัญหา · ย้อนได้พร้อมกัน)
    let problem: Row | null = null;
    const pid = typeof body.problem_id === "string" && uuidRe.test(body.problem_id) ? body.problem_id : null;
    const pr = pid ? await problemById(admin, pid) : null;
    if (pr && pr.kind === "problem" && !pr.deleted_at && (AWAITS_RETURN as string[]).includes(String(pr.status))) {
      const pPatch: Row = { status: "received", received_at: pr.received_at ?? now, received_by_name: pr.received_by_name ?? me.name, return_case_id: row!.id };
      const { error: pe } = await admin.from(ENTITY).update({ ...pPatch, updated_at: now }).eq("id", pid!);
      if (!pe) {
        await audit("order_problems.received", pid!, { order_no: pr.order_no, via: "return_station", return_case_id: row!.id, ...auditChangeMeta(pr, pPatch) });
        problem = { id: pid, before: { status: pr.status, received_at: pr.received_at ?? null, received_by_name: pr.received_by_name ?? null, return_case_id: pr.return_case_id ?? null } };
      }
    }
    return NextResponse.json({ ok: true, case: row, created, problem, before: before ? { status: before.status, return_items: before.return_items, evidence: before.evidence, received_at: before.received_at, received_by_name: before.received_by_name, checked_at: before.checked_at, note: before.note, return_reason: before.return_reason } : null });
  }

  // ── เปลี่ยนสถานะจากรายการ (ได้รับคืนแล้ว / ไม่มีของกลับ / ปิดเรื่อง / กลับไปรอ) ──
  if (action === "mark") {
    const to = String(body.status ?? "");
    if (!isValidCaseStatus("return", to)) return bad("สถานะไม่ถูกต้อง");
    const orderId = typeof body.order_id === "string" && uuidRe.test(body.order_id) ? body.order_id : null;
    const caseId = typeof body.case_id === "string" && uuidRe.test(body.case_id) ? body.case_id : null;
    const before = caseId ? await caseById(admin, caseId) : orderId ? await caseOfOrder(admin, orderId) : null;
    const now = new Date().toISOString();
    const stamp: Row = { status: to, ...(to === "received" ? { received_at: before?.received_at ?? now, received_by_name: before?.received_by_name ?? me.name } : {}), ...("note" in body ? { note: str(body.note, 2000) } : {}) };
    if (before) {
      if (!canMoveCase("return", String(before.status), to)) return bad("เปลี่ยนจากสถานะเดิมไปสถานะนี้ตรง ๆ ไม่ได้");
      const { data, error } = await admin.from(ENTITY).update({ ...stamp, updated_at: now }).eq("id", String(before.id)).select(CASE_COLS).single();
      if (error) return bad("บันทึกไม่สำเร็จ", 500);
      await audit(`order_returns.${to}`, String(before.id), { order_no: before.order_no, ...auditChangeMeta(before, stamp) });
      return NextResponse.json({ ok: true, case: data, created: false, before: { status: before.status, received_at: before.received_at, received_by_name: before.received_by_name, note: before.note } });
    }
    if (!orderId) return bad("ไม่พบใบงานคืน");
    const base = await baseFromOrder(admin, orderId);
    if (!base) return bad("ไม่พบออเดอร์", 404);
    const { data, error } = await admin.from(ENTITY).insert({ ...base, ...stamp, created_by: me.id, created_by_name: me.name }).select(CASE_COLS).single();
    if (error) return bad(error.code === "23505" ? "มีคนบันทึกออเดอร์นี้พร้อมกัน — กดรีเฟรชแล้วลองใหม่" : "บันทึกไม่สำเร็จ", error.code === "23505" ? 409 : 500);
    await audit(`order_returns.${to}`, String((data as Row).id), { order_no: base.order_no, created: true, changes: [{ field: "status", old: "waiting", new: to, label: "สถานะ" }] });
    return NextResponse.json({ ok: true, case: data, created: true, before: null });
  }

  // ── ย้อนการกดล่าสุด (แจ้งเตือนมุมจอ) ──
  if (action === "undo") {
    const caseId = typeof body.case_id === "string" && uuidRe.test(body.case_id) ? body.case_id : null;
    if (!caseId) return bad("ไม่พบใบงานคืน");
    const cur = await caseById(admin, caseId);
    if (!cur || cur.kind !== "return") return bad("ไม่พบใบงานคืน", 404);
    const now = new Date().toISOString();
    // ย้อนเรื่องปัญหาที่เลื่อนไปพร้อมการรับคืน (ข้อเสนอ 4 หน้าปัญหา)
    const pu = body.problem && typeof body.problem === "object" ? body.problem as Row : null;
    const puId = pu && typeof pu.id === "string" && uuidRe.test(pu.id) ? pu.id : null;
    const puBefore = pu?.before && typeof pu.before === "object" ? pu.before as Row : null;
    if (puId && puBefore && (AWAITS_RETURN as string[]).includes(String(puBefore.status))) {
      const pr = await problemById(admin, puId);
      if (pr && pr.kind === "problem" && String(pr.return_case_id ?? "") === caseId) {
        const pPatch: Row = { status: puBefore.status, received_at: puBefore.received_at ?? null, received_by_name: puBefore.received_by_name ?? null, return_case_id: puBefore.return_case_id ?? null };
        await admin.from(ENTITY).update({ ...pPatch, updated_at: now }).eq("id", puId);
        await audit("order_problems.undo", puId, { order_no: pr.order_no, via: "return_station", ...auditChangeMeta(pr, pPatch) });
      }
    }
    if (body.created === true) {
      const { error } = await admin.from(ENTITY).update({ deleted_at: now }).eq("id", caseId);
      if (error) return bad("ย้อนกลับไม่สำเร็จ", 500);
      await audit("order_returns.undo", caseId, { order_no: cur.order_no, undo: "created", changes: [{ field: "deleted_at", old: null, new: now, label: "ย้อนการบันทึก (ลงถังขยะ)" }] });
      return NextResponse.json({ ok: true });
    }
    const prev = body.before && typeof body.before === "object" ? body.before as Row : null;
    if (!prev || !isValidCaseStatus("return", String(prev.status ?? ""))) return bad("ไม่มีข้อมูลเดิมให้ย้อน");
    const allowed = ["status", "return_items", "evidence", "received_at", "received_by_name", "checked_at", "note", "return_reason"];
    const patch: Row = {};
    for (const k of allowed) if (k in prev) patch[k] = prev[k];
    if ("return_items" in patch) { const p = cleanReturnLines(patch.return_items); patch.return_items = p.ok ? p.lines : cur.return_items; }
    if ("evidence" in patch && (typeof patch.evidence !== "object" || !patch.evidence)) patch.evidence = cur.evidence;
    const { error } = await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", caseId);
    if (error) return bad("ย้อนกลับไม่สำเร็จ", 500);
    await audit("order_returns.undo", caseId, { order_no: cur.order_no, ...auditChangeMeta(cur, patch, { opaque: ["return_items", "evidence"] }) });
    return NextResponse.json({ ok: true });
  }

  // ── รับเข้าสต๊อกจริง / ย้อน (สเปก 6 ธ.ค. ข้อ E1) — ชิ้นสภาพดีเข้าคลังออนไลน์ ──
  if (action === "stock_in" || action === "stock_out") {
    const caseId = typeof body.case_id === "string" && uuidRe.test(body.case_id) ? body.case_id : null;
    const cur = caseId ? await caseById(admin, caseId) : null;
    if (!cur || cur.kind !== "return" || cur.deleted_at) return bad("ไม่พบใบงานคืน", 404);
    const orderNo = str(cur.order_no, 80);
    const now = new Date().toISOString();
    if (action === "stock_in") {
      // สวิตช์กลาง (เจ้าของเลือก: ทำปุ่มไว้แต่ปิดจนกว่าเปิดในตั้งค่า) — ถอนออก (stock_out) ยังทำได้เสมอ
      if (!(await opsStockInEnabled(admin))) return bad("ปุ่มรับเข้าสต๊อกจริงยังปิดอยู่ — เปิดที่ คำสั่งพิเศษ › ตั้งค่า › ย้ายข้อมูล");
      if (!["checked", "closed"].includes(String(cur.status))) return bad("ตรวจของก่อน แล้วค่อยรับเข้าสต๊อก");
      const parsed = cleanReturnLines(cur.return_items);
      if (!parsed.ok) return bad(parsed.error);
      const r = await stockInReturn(admin, String(cur.id), parsed.lines, me.name ?? "ระบบ", orderNo);
      if (r.error) return bad(r.error, r.posted ? 500 : 400);
      const patch = { stock_received_at: now, stock_received_by_name: me.name };
      await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", String(cur.id));
      await audit("order_returns.stock_in", String(cur.id), { order_no: orderNo, lines: r.posted, ...auditChangeMeta(cur, patch) });
      return NextResponse.json({ ok: true, posted: r.posted });
    }
    const r = await stockOutReturn(admin, String(cur.id), me.name ?? "ระบบ", orderNo);
    if (r.error) return bad(r.error, r.posted ? 500 : 400);
    const patch = { stock_received_at: null, stock_received_by_name: null };
    await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", String(cur.id));
    await audit("order_returns.stock_out", String(cur.id), { order_no: orderNo, lines: r.posted, undo: "stock_in", ...auditChangeMeta(cur, patch) });
    return NextResponse.json({ ok: true, posted: r.posted });
  }

  // ── ผูกคำขอคืนเงินจากเมลกับออเดอร์ (ข้อเสนอ 3) ──
  if (action === "link_refund") {
    const ref = String(body.ref ?? "").trim();
    if (!isRefundRef(ref)) return bad("เลขคำขอคืนเงินต้องเป็นตัวเลข+อักษร 15 ตัว");
    const code = cleanOrderNo(String(body.order_no ?? ""));
    if (!code) return bad("กรุณาใส่เลขออเดอร์");
    const { data: dup } = await admin.from(ENTITY).select("id, order_no").eq("kind", "return").eq("refund_ref", ref).is("deleted_at", null).maybeSingle();
    if (dup) return bad(`เลขคำขอนี้ผูกกับออเดอร์ ${(dup as Row).order_no} แล้ว`);
    const hit = await lookupReturn(admin, code);
    const orderId = hit?.order?.id ?? null;
    const before = orderId ? await caseOfOrder(admin, orderId) : null;
    if (before) {
      const patch = { refund_ref: ref };
      const { error } = await admin.from(ENTITY).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", String(before.id));
      if (error) return bad("บันทึกไม่สำเร็จ", 500);
      await audit("order_returns.link_refund", String(before.id), { order_no: before.order_no, ...auditChangeMeta(before, patch) });
      return NextResponse.json({ ok: true, case_id: before.id, created: false, before: { refund_ref: before.refund_ref ?? null } });
    }
    const base = orderId ? await baseFromOrder(admin, orderId) : { kind: "return", order_no: code };
    const { data, error } = await admin.from(ENTITY).insert({ ...base, refund_ref: ref, status: "waiting", created_by: me.id, created_by_name: me.name }).select("id").single();
    if (error) return bad("บันทึกไม่สำเร็จ", 500);
    await audit("order_returns.link_refund", String((data as Row).id), { order_no: code, created: true, found_order: !!orderId, changes: [{ field: "refund_ref", old: null, new: ref, label: "เลขคำขอคืนเงิน" }] });
    return NextResponse.json({ ok: true, case_id: (data as Row).id, created: true, found_order: !!orderId });
  }

  // ── ส่งต่อเป็นงานซ่อม (ข้อเสนอ 5) ──
  if (action === "to_repair" || action === "unlink_repair") {
    const caseId = typeof body.case_id === "string" && uuidRe.test(body.case_id) ? body.case_id : null;
    const cur = caseId ? await caseById(admin, caseId) : null;
    if (!cur || cur.kind !== "return") return bad("ไม่พบใบงานคืน", 404);
    const now = new Date().toISOString();
    if (action === "unlink_repair") {
      const rid = cur.repair_case_id ? String(cur.repair_case_id) : null;
      if (!rid) return NextResponse.json({ ok: true });
      await admin.from(ENTITY).update({ deleted_at: now }).eq("id", rid).eq("kind", "repair");
      await admin.from(ENTITY).update({ repair_case_id: null, updated_at: now }).eq("id", caseId);
      await audit("order_returns.unlink_repair", caseId, { order_no: cur.order_no, changes: [{ field: "repair_case_id", old: rid, new: null, label: "งานซ่อมที่ส่งต่อ (ย้อน · ลงถังขยะ)" }] });
      return NextResponse.json({ ok: true });
    }
    if (cur.repair_case_id) return NextResponse.json({ ok: true, repair_case_id: cur.repair_case_id, existed: true });
    const lines = (Array.isArray(cur.return_items) ? cur.return_items : []) as ReturnLine[];
    const bad_ = lines.filter((l) => l.damaged > 0);
    const pick = bad_.length ? bad_ : lines;
    const { data, error } = await admin.from(ENTITY).insert({
      kind: "repair", status: "repairing", platform_order_id: cur.platform_order_id, order_no: cur.order_no, platform: cur.platform, customer_name: cur.customer_name,
      sku: pick.map((l) => l.sku_code).filter(Boolean).join(", ").slice(0, 300) || cur.sku, qty: Math.max(1, bad_.reduce((a, l) => a + l.damaged, 0) || 1),
      topic: "ของคืนเสียหาย", detail: str(body.detail, 2000) ?? (cur.note ? `จากหน้ารับคืน: ${cur.note}` : "ส่งต่อจากหน้ารับคืน"),
      images: ((cur.evidence as { photos?: string[] } | null)?.photos ?? []).slice(0, 20), created_by: me.id, created_by_name: me.name,
    }).select("id").single();
    if (error) { console.error("[returns to_repair]", error); return bad("สร้างงานซ่อมไม่สำเร็จ", 500); }
    const rid = String((data as Row).id);
    await admin.from(ENTITY).update({ repair_case_id: rid, updated_at: now }).eq("id", caseId);
    await audit("order_returns.to_repair", caseId, { order_no: cur.order_no, repair_case_id: rid, changes: [{ field: "repair_case_id", old: null, new: rid, label: "ส่งต่อเป็นงานซ่อม" }] });
    return NextResponse.json({ ok: true, repair_case_id: rid });
  }

  return bad("ไม่รู้จักคำสั่งนี้");
}

export async function DELETE(request: Request) {
  const denied = await guardApi(request, "order_ops.delete");
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Row;
  const caseId = typeof body.case_id === "string" && uuidRe.test(body.case_id) ? body.case_id : null;
  if (!caseId) return bad("ไม่พบใบงานคืน");
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const cur = await caseById(admin, caseId);
  if (!cur || cur.kind !== "return") return bad("ไม่พบใบงานคืน", 404);
  const restore = body.restore === true;
  const value = restore ? null : new Date().toISOString();
  if (restore && cur.platform_order_id) {
    const other = await caseOfOrder(admin, String(cur.platform_order_id));
    if (other) return bad("ออเดอร์นี้มีใบงานคืนใบใหม่แล้ว — กู้ใบเก่าไม่ได้");
  }
  const { error } = await admin.from(ENTITY).update({ deleted_at: value }).eq("id", caseId);
  if (error) return bad(restore ? "กู้คืนไม่สำเร็จ" : "ลบไม่สำเร็จ", 500);
  await writeAudit(admin, { action: restore ? "restore" : "delete", entityType: ENTITY, entityId: caseId, actorId: me.id, actorName: me.name, metadata: { order_no: cur.order_no, changes: [{ field: "deleted_at", old: cur.deleted_at ?? null, new: value, label: restore ? "กู้คืนจากถังขยะ" : "ย้ายลงถังขยะ" }] } });
  return NextResponse.json({ ok: true });
}
