/**
 * API 📦 ส่งของตามไป — งาน "ส่งของเพิ่ม" ในแท็บซ่อม หน้า /order-ops/after-sales (กติกา lib/order-followup · ข้อมูล lib/order-followup-server)
 * ตาราง after_sales_cases kind "followup"
 *
 * GET    รายการ (status=open,waiting_pack… · q · trash=1 · page) + summary
 *        ?id=  รายละเอียด + ประวัติ · ?history=<เลขออเดอร์/เลขพัสดุ> ประวัติแพ็คของออเดอร์ (ข้อเสนอ 1)
 *        ?order_id= ข้อมูลออเดอร์เดิม (ชื่อ/เบอร์/ที่อยู่) · ?report=1&month=YYYY-MM สรุปรายเดือน (ข้อเสนอ 4) · ?count=1 งานค้าง (ป้ายบนแท็บ)
 * POST   {action:"save", id?, platform_order_id, order_no?, items, topic, detail?, shipping_address?, customer_name?, customer_phone?, to_queue?}
 *        {action:"move", id, status, tracking_no?} เลื่อนสถานะ (ส่งแล้วต้องมีเลขพัสดุ)
 * DELETE {id} ย้ายลงถังขยะ · {id, restore:true} กู้คืน
 *
 * ⚠️ ไม่สร้างออเดอร์ใหม่ในร้าน · ไม่แตะสถานะออเดอร์เดิม · ไม่ตัดสต๊อก (ของแถมตัดตอนแพ็คงานส่งตามตามสวิตช์เดิม) · ไม่ส่งข้อความหาลูกค้าเอง
 * สิทธิ์: order_ops.view / edit / delete · ทุกการเขียนลง audit_logs (changes)
 */
import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { reqT } from "@/lib/lang-server";
import { whoAmI } from "@/lib/order-ops-server";
import { cleanTrackingNo, isRepairShipMethod, trackingNoError } from "@/lib/order-ops";
import { cleanFollowupItems, followupMoveError, followupSaveError, FOLLOWUP_KIND } from "@/lib/order-followup";
import { createFollowup, followupById, loadFollowupReport, orderBasics, packHistory, toFollowupRow, FOLLOWUP_COLS } from "@/lib/order-followup-server";

export const dynamic = "force-dynamic";

type Row = Record<string, unknown>;
const ENTITY = "after_sales_cases";
const uuidRe = /^[0-9a-f-]{36}$/i;
const txt = (v: unknown, max = 500): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const uuid = (v: unknown): string | null => (typeof v === "string" && uuidRe.test(v) ? v : null);
const OPEN_STATUSES = ["open", "waiting_pack", "packed"];

export async function GET(request: Request) {
  const denied = await guardApi(request, "order_ops.view");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const t = reqT(request);
  const sp = new URL(request.url).searchParams;
  const bad = (th: string, en: string, status = 400) => NextResponse.json({ error: t(th, en) }, { status });

  if (sp.get("count") === "1") {
    const { count } = await admin.from(ENTITY).select("id", { count: "exact", head: true }).eq("kind", FOLLOWUP_KIND).is("deleted_at", null).in("status", OPEN_STATUSES);
    return NextResponse.json({ count: count ?? 0 });
  }
  const hist = sp.get("history");
  if (hist !== null) {
    try { return NextResponse.json({ orders: await packHistory(admin, hist) }); }
    catch (e) { console.error("[followups] history", e); return bad("โหลดประวัติแพ็คไม่สำเร็จ ลองใหม่", "Couldn't load the packing history — try again", 500); }
  }
  const oid = uuid(sp.get("order_id"));
  if (oid) {
    const o = await orderBasics(admin, oid);
    return o ? NextResponse.json({ order: o }) : bad("ไม่พบออเดอร์นี้", "Order not found", 404);
  }
  if (sp.get("report") === "1") {
    try { return NextResponse.json(await loadFollowupReport(admin, sp.get("month"))); }
    catch (e) { console.error("[followups] report", e); return bad("โหลดสรุปไม่สำเร็จ ลองใหม่", "Couldn't load the summary — try again", 500); }
  }
  const id = uuid(sp.get("id"));
  if (id) {
    const row = await followupById(admin, id);
    if (!row) return bad("ไม่พบงานนี้", "Job not found", 404);
    const [{ data: logs }, { data: sess }] = await Promise.all([
      admin.from("audit_logs").select("id, action, metadata, created_at").eq("entity_type", ENTITY).eq("entity_id", id).order("created_at", { ascending: false }).limit(50),
      admin.from("packing_sessions").select("id, status, packer_name, station, started_at, finished_at, duration_sec, clip").eq("followup_case_id", id).neq("status", "abandoned").order("started_at", { ascending: false }).limit(10),
    ]);
    return NextResponse.json({ row, history: logs ?? [], pack_sessions: sess ?? [] });
  }

  const trash = sp.get("trash") === "1";
  const page = Math.max(1, Number(sp.get("page") ?? 1) || 1);
  const size = 50;
  let q = admin.from(ENTITY).select(FOLLOWUP_COLS, { count: "exact" }).eq("kind", FOLLOWUP_KIND);
  q = trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const status = (sp.get("status") ?? "").split(",").filter(Boolean).slice(0, 10);
  if (!trash && status.length) q = q.in("status", status);
  const s = (sp.get("q") ?? "").replace(/[%,()*"\\]/g, " ").trim().slice(0, 80);
  if (s) q = q.or(["case_no", "order_no", "customer_name", "sku", "reship_tracking_no", "detail"].map((c) => `${c}.ilike.*${s}*`).join(","));
  q = q.order(trash ? "deleted_at" : "created_at", { ascending: false }).range((page - 1) * size, page * size - 1);
  const { data, error, count } = await q;
  if (error) return bad("โหลดรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Couldn't load the list — try again", 500);
  const summary: Record<string, number> = {};
  if (!trash) {
    const base = () => admin.from(ENTITY).select("id", { count: "exact", head: true }).eq("kind", FOLLOWUP_KIND).is("deleted_at", null);
    const [a, b, c, d, e] = await Promise.all([base().eq("status", "open"), base().eq("status", "waiting_pack"), base().eq("status", "packed"), base().eq("status", "shipped"), base()]);
    Object.assign(summary, { open: a.count ?? 0, waiting_pack: b.count ?? 0, packed: c.count ?? 0, shipped: d.count ?? 0, total: e.count ?? 0 });
  }
  return NextResponse.json({ rows: ((data ?? []) as Row[]).map(toFollowupRow), total: count ?? 0, summary });
}

export async function POST(request: Request) {
  const denied = await guardApi(request, "order_ops.edit");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const t = reqT(request);
  const bad = (m: { th: string; en: string }, status = 400) => NextResponse.json({ error: t(m.th, m.en) }, { status });
  const body = (await request.json().catch(() => ({}))) as Row;
  const me = await whoAmI(request, admin);

  if (body.action === "save") {
    const items = cleanFollowupItems(body.items);
    const topic = txt(body.topic, 40) ?? "other";
    const platform_order_id = uuid(body.platform_order_id);
    const err = followupSaveError({ platform_order_id, order_no: txt(body.order_no, 80), items, topic });
    if (err) return bad(err);
    const fields = {
      topic, detail: txt(body.detail, 1000), shipping_address: txt(body.shipping_address, 1000),
      customer_name: txt(body.customer_name, 200), customer_phone: txt(body.customer_phone, 40),
    };
    const id = uuid(body.id);
    if (!id) {
      const { row, error } = await createFollowup(admin, { ...fields, platform_order_id, order_no: txt(body.order_no, 80), items, source: "manual", status: body.to_queue === true ? "waiting_pack" : "open", packing_session_id: uuid(body.packing_session_id) }, me);
      if (error || !row) { console.error("[followups] create", error); return bad({ th: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", en: "Couldn't save — try again" }, 500); }
      return NextResponse.json({ row });
    }
    const before = await followupById(admin, id);
    if (!before || before.deleted_at) return bad({ th: "ไม่พบงานนี้ (อาจถูกลบไปแล้ว)", en: "Job not found (it may have been deleted)" }, 404);
    if (before.status === "closed" || before.status === "cancelled") return bad({ th: "งานนี้ปิด/ยกเลิกแล้ว — เปิดกลับก่อนค่อยแก้", en: "This job is closed/cancelled — reopen it before editing" }, 409);
    const patch: Row = { ...fields, followup_items: items, sku: items[0]?.code || null, qty: Math.max(1, items.reduce((n, i) => n + i.qty, 0)) };
    if (platform_order_id && platform_order_id !== before.platform_order_id) {
      const o = await orderBasics(admin, platform_order_id);
      if (o) Object.assign(patch, { platform_order_id: o.id, order_no: o.order_no, platform: o.platform });
    }
    const beforeCmp: Row = { topic: before.topic, detail: before.detail, shipping_address: before.shipping_address, customer_name: before.customer_name, customer_phone: before.customer_phone, items: before.items.map((i) => `${i.code || i.name}×${i.qty}`).join(", "), order_no: before.order_no };
    const afterCmp: Row = { ...fields, items: items.map((i) => `${i.code || i.name}×${i.qty}`).join(", "), order_no: (patch.order_no as string | undefined) ?? before.order_no };
    const changes = auditDiff(beforeCmp, afterCmp);
    if (!changes.length && body.to_queue !== true) return NextResponse.json({ row: before, unchanged: true });
    if (body.to_queue === true && before.status === "open") patch.status = "waiting_pack";
    const { data, error } = await admin.from(ENTITY).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select(FOLLOWUP_COLS).single();
    if (error || !data) return bad({ th: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", en: "Couldn't save — try again" }, 500);
    await writeAudit(admin, { action: "update", entityType: ENTITY, entityId: id, actorId: me.id, actorName: me.name, metadata: { code: before.case_no, changes: [...changes, ...(patch.status ? auditDiff({ status: before.status }, { status: patch.status }) : [])] } });
    return NextResponse.json({ row: toFollowupRow(data as Row) });
  }

  if (body.action === "move") {
    const id = uuid(body.id);
    const to = String(body.status ?? "");
    const before = id ? await followupById(admin, id) : null;
    if (!before || before.deleted_at) return bad({ th: "ไม่พบงานนี้", en: "Job not found" }, 404);
    // เลขพัสดุ/วิธีส่ง: ส่งมา = ใช้ค่าใหม่ (มีเลข = ล้างวิธีส่ง · กลับกันด้วย) · ไม่ส่งมา = ค่าเดิม
    const given = "tracking_no" in body || "ship_back_method" in body;
    const tracking = given ? cleanTrackingNo(body.tracking_no) : before.reship_tracking_no;
    const method = !given ? before.ship_back_method : !tracking && isRepairShipMethod(body.ship_back_method) ? body.ship_back_method : null;
    const err = (tracking !== before.reship_tracking_no ? trackingNoError(tracking) : null) ?? followupMoveError(before.status, to, tracking, method);
    if (err) return bad(err);
    const shipChanged = tracking !== before.reship_tracking_no || method !== before.ship_back_method;
    if (before.status === to && !shipChanged) return NextResponse.json({ row: before, unchanged: true });
    const now = new Date().toISOString();
    const patch: Row = { status: to };
    if (shipChanged) Object.assign(patch, { reship_tracking_no: tracking, ship_back_method: method });
    if (to === "shipped" && !before.reshipped_at) patch.reshipped_at = now;
    if (to === "closed") { patch.closed_at = now; patch.closed_by_name = me.name; }
    if (before.status === "closed" && to !== "closed") { patch.closed_at = null; patch.closed_by_name = null; }
    if (before.status === "shipped" && to !== "shipped" && to !== "closed") patch.reshipped_at = null;
    const { data, error } = await admin.from(ENTITY).update({ ...patch, updated_at: now }).eq("id", before.id).eq("status", before.status).select(FOLLOWUP_COLS).maybeSingle();
    if (error) return bad({ th: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", en: "Couldn't save — try again" }, 500);
    if (!data) return bad({ th: "มีคนเปลี่ยนสถานะงานนี้ไปก่อนแล้ว — รีเฟรชแล้วลองใหม่", en: "Someone changed this job first — refresh and try again" }, 409);
    await writeAudit(admin, { action: "status", entityType: ENTITY, entityId: before.id, actorId: me.id, actorName: me.name, metadata: { code: before.case_no, changes: auditDiff({ status: before.status, reship_tracking_no: before.reship_tracking_no, ship_back_method: before.ship_back_method }, { status: to, reship_tracking_no: tracking, ship_back_method: method }) } });
    return NextResponse.json({ row: toFollowupRow(data as Row), prev: before.status });
  }

  return bad({ th: "ไม่รู้จักคำสั่งนี้", en: "Unknown action" });
}

export async function DELETE(request: Request) {
  const denied = await guardApi(request, "order_ops.delete");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const t = reqT(request);
  const body = (await request.json().catch(() => ({}))) as Row;
  const id = uuid(body.id);
  if (!id) return NextResponse.json({ error: t("ยังไม่ได้เลือกงาน", "No job chosen") }, { status: 400 });
  const restore = body.restore === true;
  const now = new Date().toISOString();
  let q = admin.from(ENTITY).update({ deleted_at: restore ? null : now, updated_at: now }).eq("id", id).eq("kind", FOLLOWUP_KIND);
  q = restore ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q.select("id, case_no").maybeSingle();
  if (error) return NextResponse.json({ error: t("ทำรายการไม่สำเร็จ", "Couldn't do that") }, { status: 500 });
  if (!data) return NextResponse.json({ error: t("ไม่พบงานนี้", "Job not found") }, { status: 404 });
  const me = await whoAmI(request, admin);
  await writeAudit(admin, { action: restore ? "restore" : "delete", entityType: ENTITY, entityId: id, actorId: me.id, actorName: me.name, metadata: { code: (data as Row).case_no ?? null, soft: true, changes: auditDiff({ deleted_at: restore ? "trash" : null }, { deleted_at: restore ? null : "trash" }) } });
  return NextResponse.json({ ok: true });
}
