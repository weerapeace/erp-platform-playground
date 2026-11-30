/**
 * API ⚠️ เรื่องปัญหา (ออเดอร์ส่งผิด / สินค้ามีปัญหา) — แท็บ "ปัญหา" หน้า /order-ops/returns
 * กติกา lib/order-problems · ข้อมูล lib/order-problems-server · ตาราง after_sales_cases kind "problem"
 *
 * GET    (ไม่มีพารามิเตอร์) รายการเรื่องปัญหา · ?count=1 จำนวนที่ยังไม่ปิด (ป้ายบนแท็บ)
 *        ?find=<เลข,เลข> ค้นออเดอร์จากเลขที่วาง (ข้อเสนอ 1) · ?order_id= ออเดอร์ + รายการสินค้า
 *        ?chat=<ห้องแชท> ข้อความ+รูป+ออเดอร์ของห้อง (ข้อเสนอ 2 · ต้องมี chat.view ด้วย) · ?report=1&from&to รายงานส่งผิดบ่อย (ข้อเสนอ 7)
 * POST   {action:"save"} สร้าง/แก้เรื่อง · {action:"mark", id, status} เลื่อนสถานะ · {action:"undo"} ย้อนการกดล่าสุด
 * DELETE {id} ย้ายลงถังขยะ · {id, restore:true} กู้คืน
 *
 * ⚠️ ไม่แตะสต็อก ไม่สร้างออเดอร์ใหม่ ไม่ส่งข้อความหาลูกค้าเอง ไม่ส่งอะไรขึ้นร้าน
 * สิทธิ์: order_ops.view / edit / delete · ทุกการเขียนลง audit_logs (changes)
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { cleanOrderNo } from "@/lib/order-ops";
import { whoAmI } from "@/lib/order-ops-server";
import { isRefForCategory } from "@/lib/file-ref";
import { lookupByOrderId } from "@/lib/order-returns-server";
import { buildProblemReport, canMoveProblem, cleanProblemItems, cleanThaiPhone, isProblemStatus, isProblemType } from "@/lib/order-problems";
import { claimProblemInbox, finishProblemInbox, releaseProblemInbox, reopenInboxOfCase } from "@/lib/order-problem-line";
import { syncCaseProductIssues } from "@/lib/order-problem-issues";
import { PROBLEM_COLS, chatContext, findOrderByCodes, listProblems, loadProblemParents, loadProblemReportCases, problemById, toProblemRow } from "@/lib/order-problems-server";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const ENTITY = "after_sales_cases";
const uuidRe = /^[0-9a-f-]{36}$/i;
const bad = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const str = (v: unknown, max = 500): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const uuid = (v: unknown): string | null => (typeof v === "string" && uuidRe.test(v) ? v : null);
const track = (v: unknown): string | null => { const t = str(v, 60); return t ? t.replace(/\s+/g, "").toUpperCase() : null; };
const isoDate = (v: string | null, fallback: Date) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00+07:00`) : fallback);

async function problemsOfOrder(admin: ReturnType<typeof supabaseAdmin>, orderId: string) {
  const { data } = await admin.from(ENTITY).select("id, status, problem_type, created_at").eq("kind", "problem").eq("platform_order_id", orderId).is("deleted_at", null).order("created_at", { ascending: false }).limit(10);
  return data ?? [];
}

export async function GET(request: Request) {
  const denied = await guardApi(request, "order_ops.view");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  try {
    if (sp.get("count")) {
      const { count } = await admin.from(ENTITY).select("id", { count: "exact", head: true }).eq("kind", "problem").is("deleted_at", null).not("status", "in", "(closed,cancelled)");
      return NextResponse.json({ open: count ?? 0 });
    }
    const find = sp.get("find");
    if (find != null) {
      const { hit, code } = await findOrderByCodes(admin, find.split(","));
      if (!hit?.order) return NextResponse.json({ error: "ไม่พบออเดอร์จากเลขที่วาง — ใส่เลขออเดอร์เองได้", not_found: true }, { status: 404 });
      return NextResponse.json({ ...hit, code, problems: await problemsOfOrder(admin, hit.order.id) });
    }
    const oid = sp.get("order_id");
    if (oid) {
      if (!uuidRe.test(oid)) return bad("รหัสออเดอร์ไม่ถูกต้อง");
      const hit = await lookupByOrderId(admin, oid);
      return hit ? NextResponse.json({ ...hit, problems: await problemsOfOrder(admin, oid) }) : bad("ไม่พบออเดอร์", 404);
    }
    const chat = sp.get("chat");
    if (chat) {
      const chatDenied = await guardApi(request, "chat.view");
      if (chatDenied) return chatDenied;
      if (!uuidRe.test(chat)) return bad("รหัสห้องแชทไม่ถูกต้อง");
      const ctx = await chatContext(admin, chat);
      return ctx ? NextResponse.json(ctx) : bad("ไม่พบห้องแชท", 404);
    }
    if (sp.get("report")) {
      const to = isoDate(sp.get("to"), new Date());
      const toEnd = new Date(to.getTime() + (sp.get("to") ? 86_400_000 : 0));
      const from = isoDate(sp.get("from"), new Date(toEnd.getTime() - 90 * 86_400_000));
      const cases = await loadProblemReportCases(admin, from.toISOString(), toEnd.toISOString());
      return NextResponse.json({ report: buildProblemReport(cases, await loadProblemParents(admin, cases)), from: from.toISOString(), to: toEnd.toISOString() });
    }
    return NextResponse.json({ rows: await listProblems(admin) });
  } catch (e) {
    console.error("[order-ops/problems GET]", e);
    return bad("โหลดข้อมูลไม่สำเร็จ ลองใหม่", 500);
  }
}

/** ช่องที่ย้อนกลับได้ (undo) */
const UNDO_FIELDS = ["status", "problem_type", "problem_items", "detail", "note", "customer_phone", "return_tracking_no", "reship_tracking_no", "reshipped_at", "received_at", "received_by_name", "evidence"];
const pickBefore = (r: Row): Row => Object.fromEntries(UNDO_FIELDS.map((k) => [k, r[k] ?? null]));

/** เวลาประทับเมื่อเลื่อนสถานะ */
function stamps(before: Row | null, to: string, meName: string | null): Row {
  const now = new Date().toISOString();
  const out: Row = {};
  if (to === "received" && !before?.received_at) { out.received_at = now; out.received_by_name = meName; }
  if (to === "reshipped" && !before?.reshipped_at) out.reshipped_at = now;
  return out;
}

export async function POST(request: Request) {
  const denied = await guardApi(request, "order_ops.edit");
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Row;
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const audit = (act: string, id: string, meta: Row) => writeAudit(admin, { action: act, entityType: ENTITY, entityId: id, actorId: me.id, actorName: me.name, metadata: meta });

  // ── สร้าง / แก้เรื่อง ──
  if (action === "save") {
    const id = uuid(body.id);
    const before = id ? await problemById(admin, id) : null;
    if (id && (!before || before.kind !== "problem")) return bad("ไม่พบเรื่องปัญหา", 404);
    const type = isProblemType(body.problem_type) ? body.problem_type : null;
    if (!type) return bad("เลือกว่าปัญหาแบบไหน");
    const status = isProblemStatus(body.status) ? body.status : String(before?.status ?? "open");
    if (before && !canMoveProblem(String(before.status), status)) return bad("เปลี่ยนจากสถานะเดิมไปสถานะนี้ตรง ๆ ไม่ได้");
    const items = cleanProblemItems(body.items);
    const oldEv = (before?.evidence ?? {}) as { photos?: string[]; chat_images?: string[] };
    const photos = (Array.isArray(body.photos) ? body.photos : oldEv.photos ?? []).map(String).filter((r) => isRefForCategory(r, "return_evidence")).slice(0, 30);
    // รูปจากแชท (chat/…) หรือจากกลุ่มไลน์แจ้งปัญหา (problem-inbox/…) = คีย์ R2 เดิม ไม่อัปซ้ำ
    const chatImages = (Array.isArray(body.chat_images) ? body.chat_images : oldEv.chat_images ?? []).map(String).filter((k) => /^(chat|problem-inbox)\/[\w./-]+$/.test(k)).slice(0, 30);
    const phoneRaw = str(body.customer_phone, 40);
    const patch: Row = {
      problem_type: type, problem_items: items, status,
      detail: str(body.detail, 4000), note: str(body.note, 2000),
      customer_phone: phoneRaw ? cleanThaiPhone(phoneRaw) ?? phoneRaw : null,
      return_tracking_no: track(body.return_tracking_no), reship_tracking_no: track(body.reship_tracking_no),
      evidence: { photos, chat_images: chatImages },
      sku: items[0]?.sku_code ?? items[0]?.should_sku_code ?? null, qty: Math.max(1, items.reduce((a, i) => a + i.qty, 0)),
      ...stamps(before, status, me.name),
    };
    const now = new Date().toISOString();
    if (before) {
      const { data, error } = await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", id!).select(PROBLEM_COLS).single();
      if (error) { console.error("[problems save]", error); return bad("บันทึกไม่สำเร็จ ลองใหม่", 500); }
      await audit("order_problems.update", id!, { order_no: before.order_no, ...auditChangeMeta(before, patch, { opaque: ["problem_items", "evidence"] }) });
      const issues = await syncCaseProductIssues(admin, id!, type, items, me).catch((e) => { console.error("[problems issues]", e); return null; });
      return NextResponse.json({ ok: true, row: toProblemRow(data as unknown as Row), created: false, before: pickBefore(before), issues });
    }
    const orderId = uuid(body.order_id);
    let base: Row;
    if (orderId) {
      const hit = await lookupByOrderId(admin, orderId);
      if (!hit?.order) return bad("ไม่พบออเดอร์", 404);
      base = { platform_order_id: hit.order.id, order_no: hit.order.order_no || "-", platform: hit.order.platform, customer_name: hit.order.customer_name };
    } else {
      const no = cleanOrderNo(String(body.order_no ?? ""));
      if (!no) return bad("ใส่เลขออเดอร์ก่อน (หรือวางข้อความที่มีเลขออเดอร์)");
      base = { order_no: no, platform: str(body.platform, 60), customer_name: str(body.customer_name, 200) };
    }
    const convId = uuid(body.chat_conversation_id);
    // เปิดเรื่องจากร่างในกล่อง "จากไลน์" → จองร่างก่อน (กันสองคนกดพร้อมกัน) · สร้างไม่สำเร็จ = คืนร่าง
    const inboxId = uuid(body.line_inbox_id);
    if (inboxId) {
      const claim = await claimProblemInbox(admin, inboxId, me);
      if (!claim.ok) return bad(claim.error, 409);
    }
    const source = inboxId ? "line" : ["paste", "chat", "manual"].includes(String(body.source)) ? String(body.source) : convId ? "chat" : "manual";
    const ins = { kind: "problem", ...base, ...patch, chat_conversation_id: convId, source, created_by: me.id, created_by_name: me.name };
    const { data, error } = await admin.from(ENTITY).insert(ins).select(PROBLEM_COLS).single();
    if (error) {
      if (inboxId) await releaseProblemInbox(admin, inboxId);
      console.error("[problems create]", error); return bad("บันทึกไม่สำเร็จ ลองใหม่", 500);
    }
    const row = data as unknown as Row;
    if (inboxId) await finishProblemInbox(admin, inboxId, String(row.id), me, "create");
    await audit("order_problems.create", String(row.id), { order_no: base.order_no, problem_type: type, source, ...(inboxId ? { line_inbox_id: inboxId } : {}), ...auditChangeMeta(null, patch) });
    const issues = await syncCaseProductIssues(admin, String(row.id), type, items, me).catch((e) => { console.error("[problems issues]", e); return null; });
    return NextResponse.json({ ok: true, row: toProblemRow(row), created: true, before: null, issues });
  }

  // ── เลื่อนสถานะจากรายการ ──
  if (action === "mark") {
    const id = uuid(body.id);
    const to = String(body.status ?? "");
    const before = id ? await problemById(admin, id) : null;
    if (!before || before.kind !== "problem") return bad("ไม่พบเรื่องปัญหา", 404);
    if (!isProblemStatus(to) || !canMoveProblem(String(before.status), to)) return bad("เปลี่ยนจากสถานะเดิมไปสถานะนี้ตรง ๆ ไม่ได้");
    const patch: Row = { status: to, ...stamps(before, to, me.name), ...("reship_tracking_no" in body ? { reship_tracking_no: track(body.reship_tracking_no) } : {}), ...("note" in body ? { note: str(body.note, 2000) } : {}) };
    const { data, error } = await admin.from(ENTITY).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id!).select(PROBLEM_COLS).single();
    if (error) return bad("บันทึกไม่สำเร็จ", 500);
    await audit(`order_problems.${to}`, id!, { order_no: before.order_no, ...auditChangeMeta(before, patch) });
    return NextResponse.json({ ok: true, row: toProblemRow(data as unknown as Row), before: pickBefore(before) });
  }

  // ── ย้อนการกดล่าสุด ──
  if (action === "undo") {
    const id = uuid(body.id);
    const cur = id ? await problemById(admin, id) : null;
    if (!cur || cur.kind !== "problem") return bad("ไม่พบเรื่องปัญหา", 404);
    const now = new Date().toISOString();
    if (body.created === true) {
      const { error } = await admin.from(ENTITY).update({ deleted_at: now }).eq("id", id!);
      if (error) return bad("ย้อนกลับไม่สำเร็จ", 500);
      await audit("order_problems.undo", id!, { order_no: cur.order_no, undo: "created", changes: [{ field: "deleted_at", old: null, new: now, label: "ย้อนการสร้างเรื่อง (ลงถังขยะ)" }] });
      await reopenInboxOfCase(admin, id!, me);   // เปิดจากร่างไลน์ → ร่างกลับเข้ากล่อง
      await syncCaseProductIssues(admin, id!, null, null, me).catch(() => null);   // ถอนปัญหาของสินค้าที่จดจากเรื่องนี้
      return NextResponse.json({ ok: true });
    }
    const prev = body.before && typeof body.before === "object" ? body.before as Row : null;
    if (!prev || !isProblemStatus(prev.status)) return bad("ไม่มีข้อมูลเดิมให้ย้อน");
    const patch: Row = {};
    for (const k of UNDO_FIELDS) if (k in prev) patch[k] = prev[k];
    patch.problem_items = cleanProblemItems(patch.problem_items);
    if (patch.problem_type != null && !isProblemType(patch.problem_type)) delete patch.problem_type;
    if (!patch.evidence || typeof patch.evidence !== "object") patch.evidence = cur.evidence;
    const { error } = await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", id!);
    if (error) return bad("ย้อนกลับไม่สำเร็จ", 500);
    await audit("order_problems.undo", id!, { order_no: cur.order_no, ...auditChangeMeta(cur, patch, { opaque: ["problem_items", "evidence"] }) });
    if ("problem_items" in prev || "problem_type" in prev) {
      await syncCaseProductIssues(admin, id!, String(patch.problem_type ?? cur.problem_type ?? ""), cleanProblemItems(patch.problem_items ?? cur.problem_items), me).catch(() => null);
    }
    return NextResponse.json({ ok: true });
  }

  // ── สินค้ามีปัญหา → ส่งต่อเป็นงานซ่อมเดิม (kind repair) ไม่สร้างระบบซ่อมซ้ำ · ย้อนได้ ──
  if (action === "to_repair" || action === "unlink_repair") {
    const id = uuid(body.id);
    const cur = id ? await problemById(admin, id) : null;
    if (!cur || cur.kind !== "problem") return bad("ไม่พบเรื่องปัญหา", 404);
    const now = new Date().toISOString();
    if (action === "unlink_repair") {
      const rid = cur.repair_case_id ? String(cur.repair_case_id) : null;
      if (!rid) return NextResponse.json({ ok: true });
      await admin.from(ENTITY).update({ deleted_at: now }).eq("id", rid).eq("kind", "repair");
      await admin.from(ENTITY).update({ repair_case_id: null, updated_at: now }).eq("id", id!);
      await audit("order_problems.unlink_repair", id!, { order_no: cur.order_no, changes: [{ field: "repair_case_id", old: rid, new: null, label: "งานซ่อมที่ส่งต่อ (ย้อน · ลงถังขยะ)" }] });
      return NextResponse.json({ ok: true });
    }
    if (cur.repair_case_id) return NextResponse.json({ ok: true, repair_case_id: cur.repair_case_id, existed: true });
    const items = cleanProblemItems(cur.problem_items);
    const ev = (cur.evidence ?? {}) as { photos?: string[] };
    const { data, error } = await admin.from(ENTITY).insert({
      kind: "repair", status: "waiting_customer", platform_order_id: cur.platform_order_id, order_no: cur.order_no, platform: cur.platform, customer_name: cur.customer_name,
      sku: items.map((i) => i.sku_code).filter(Boolean).join(", ").slice(0, 300) || null, qty: Math.max(1, items.reduce((a, i) => a + i.qty, 0)),
      topic: "ขาด/ชำรุด", detail: cur.detail ? `จากเรื่องปัญหา: ${String(cur.detail).slice(0, 1800)}` : "ส่งต่อจากหน้าปัญหา",
      images: (ev.photos ?? []).slice(0, 20), created_by: me.id, created_by_name: me.name,
    }).select("id").single();
    if (error) { console.error("[problems to_repair]", error); return bad("สร้างงานซ่อมไม่สำเร็จ", 500); }
    const rid = String((data as Row).id);
    await admin.from(ENTITY).update({ repair_case_id: rid, updated_at: now }).eq("id", id!);
    await audit("order_problems.to_repair", id!, { order_no: cur.order_no, repair_case_id: rid, changes: [{ field: "repair_case_id", old: null, new: rid, label: "ส่งต่อเป็นงานซ่อม" }] });
    return NextResponse.json({ ok: true, repair_case_id: rid });
  }

  return bad("ไม่รู้จักคำสั่งนี้");
}

export async function DELETE(request: Request) {
  const denied = await guardApi(request, "order_ops.delete");
  if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Row;
  const id = uuid(body.id);
  if (!id) return bad("ไม่พบเรื่องปัญหา");
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const cur = await problemById(admin, id);
  if (!cur || cur.kind !== "problem") return bad("ไม่พบเรื่องปัญหา", 404);
  const restore = body.restore === true;
  const value = restore ? null : new Date().toISOString();
  const { error } = await admin.from(ENTITY).update({ deleted_at: value }).eq("id", id);
  if (error) return bad(restore ? "กู้คืนไม่สำเร็จ" : "ลบไม่สำเร็จ", 500);
  await writeAudit(admin, { action: restore ? "restore" : "delete", entityType: ENTITY, entityId: id, actorId: me.id, actorName: me.name, metadata: { order_no: cur.order_no, kind: "problem", changes: [{ field: "deleted_at", old: cur.deleted_at ?? null, new: value, label: restore ? "กู้คืนจากถังขยะ" : "ย้ายลงถังขยะ" }] } });
  // ลบเรื่อง = ถอนปัญหาของสินค้าที่จดจากเรื่องนี้ · กู้คืน = จดกลับ
  await syncCaseProductIssues(admin, id, String(cur.problem_type ?? ""), restore ? cleanProblemItems(cur.problem_items) : null, me).catch(() => null);
  return NextResponse.json({ ok: true });
}
