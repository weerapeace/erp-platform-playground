/**
 * 🧯 ของเสียหน้าแพ็ค — /api/packing/defects   (สเปก 7 ธ.ค. · กติกา lib/packing-defect · docs/packing-station.md "ของเสีย")
 *
 * เก็บที่ after_sales_cases kind "defect" (ศูนย์ออเดอร์ หลังการขายเห็นด้วย) · ช่วงแรกจดอย่างเดียว ไม่ตัด/ย้ายสต๊อก
 *
 * GET ?codes=1              → { codes } รหัสของเสีย D01… (qc_defect_reasons — รายการเดียวกับ QC) + { config }
 * GET ?stats=1             → { stats } ตัวเลขการ์ดสรุป (ป้ายจำนวนบนแท็บ)
 * GET ?order_id=<id>        → { cases } เคสของเสียของออเดอร์นี้ (หน้าแพ็คใช้บล็อกการจบ)
 * GET ?id=<id>              → { case, session } รายละเอียด + คลิปการแพ็ค (ประวัติใช้ /api/audit-logs entity after_sales_cases)
 * GET (list) ?status=open|all|pending|repairing|factory|discount|closed &code &found_at &from &to (YYYY-MM-DD ไทย) &q &trash=1
 *            → { rows, stats }
 * POST { action:"create", sku, qty, defect_code, found_at, images?, note?, platform_order_id?, order_no?, packing_session_id?, station? }
 *        → เลขเคส DF-… · แจ้งเตือนทีมผลิต/QC · เพิ่มปัญหารุ่น (parent_sku_issues) · audit
 * POST { action:"order_action", id, order_action: replace|wait }  wait = เข้ารายการรอของ (order_waitlist) อัตโนมัติ
 * POST { action:"decide", id, decision, note? } · { action:"close", id, note? } · { action:"reopen", id }
 * POST { action:"edit", id, sku?, qty?, defect_code?, found_at?, note?, images? }
 * POST { action:"delete", id } (ถังขยะ) · { action:"restore", id }
 * PUT  { discount: boolean } (packing.manage) → ซ่อน/โชว์ทางเลือก "ขายลดราคา"
 * ทุกการเปลี่ยน = audit entity after_sales_cases (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { usersWithPerms } from "@/lib/perm-holders";
import { reqT } from "@/lib/lang-server";
import {
  DEFECT_KIND, DEFECT_NUMBER_KEY, applyDecision, defectStats, foundAtLabel, isDefectDecision, isDefectOpen, isDefectStatus, isFoundAt, isOrderAction,
  normDefectCode, validateDefectInput, decisionLabel,
} from "@/lib/packing-defect";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type Row = Record<string, unknown>;
const str = (v: unknown): string | null => (v == null || String(v).trim() === "" ? null : String(v).trim());
const CONFIG_KEY = "packing_defect_config";
const COLS = "id, case_no, kind, status, sku, qty, defect_code, defect_reason_id, topic, found_at, note, images, platform_order_id, order_no, platform, customer_name, packing_session_id, order_action, order_action_at, order_action_by_name, waitlist_id, decision, decision_note, decided_at, decided_by_name, closed_at, closed_by_name, created_by_name, created_at, updated_at, deleted_at";

const VIEW = ["packing.pack", "order_ops.view", "qc.view"];
const DECIDE = ["packing.manage", "order_ops.edit", "qc.defect"];
const REMOVE = ["packing.manage", "order_ops.delete"];
async function canAny(request: Request, keys: string[]): Promise<boolean> {
  for (const k of keys) if (await apiCan(request, k)) return true;
  return false;
}
const deny = (t: (th: string, en: string) => string) => NextResponse.json({ error: t("คุณไม่มีสิทธิ์ทำรายการนี้", "You don't have permission for this") }, { status: 403 });

async function whoAmI(request: Request, admin: Admin): Promise<{ id: string | null; name: string | null }> {
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return { id: null, name: null };
    const { data } = await admin.from("user_profiles").select("display_name, username, email").eq("id", user.id).maybeSingle();
    const p = data as { display_name?: string; username?: string; email?: string } | null;
    return { id: user.id, name: p?.display_name || p?.username || p?.email || user.email || null };
  } catch { return { id: null, name: null }; }
}

async function loadConfig(admin: Admin): Promise<{ discount: boolean }> {
  const { data } = await admin.from("ui_config").select("value").eq("key", CONFIG_KEY).maybeSingle();
  const v = (data as { value?: { discount?: unknown } } | null)?.value;
  return { discount: v?.discount !== false };
}

async function loadCodes(admin: Admin) {
  const { data } = await admin.from("qc_defect_reasons").select("id, code, name, sort_order").eq("is_active", true).not("code", "is", null).order("sort_order");
  return ((data ?? []) as { id: string; code: string; name: string }[]).map((r) => ({ id: r.id, code: r.code, name: r.name }));
}

/** วันไทย YYYY-MM-DD → เวลา UTC เริ่มวัน */
const thaiDayStartIso = (d: string): string | null => /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - 7 * 3_600_000).toISOString() : null;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  if (!(await canAny(request, VIEW))) return deny(t);
  const admin = supabaseAdmin();
  const sp = request.nextUrl.searchParams;

  if (sp.get("codes")) {
    const [codes, config, canDecide] = await Promise.all([loadCodes(admin), loadConfig(admin), canAny(request, DECIDE)]);
    return NextResponse.json({ codes, config, can_decide: canDecide, can_manage: await apiCan(request, "packing.manage"), error: null });
  }

  const todayStart = thaiDayStartIso(new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10))!;
  const statsQuery = () => admin.from("after_sales_cases").select("status, created_at, closed_at").eq("kind", DEFECT_KIND).is("deleted_at", null).or(`status.neq.closed,closed_at.gte.${todayStart}`).limit(5000);
  if (sp.get("stats")) {
    const { data } = await statsQuery();
    return NextResponse.json({ stats: defectStats((data ?? []) as { status: string; created_at: string; closed_at: string | null }[]), error: null });
  }

  const orderId = str(sp.get("order_id"));
  if (orderId) {
    const { data, error } = await admin.from("after_sales_cases").select(COLS).eq("kind", DEFECT_KIND).eq("platform_order_id", orderId).is("deleted_at", null).order("created_at");
    if (error) return NextResponse.json({ cases: [], error: t("โหลดของเสียของออเดอร์นี้ไม่สำเร็จ", "Couldn't load this order's defects") }, { status: 500 });
    return NextResponse.json({ cases: data ?? [], error: null });
  }

  const id = str(sp.get("id"));
  if (id) {
    const { data } = await admin.from("after_sales_cases").select(COLS).eq("id", id).eq("kind", DEFECT_KIND).maybeSingle();
    if (!data) return NextResponse.json({ error: t("ไม่พบเคสนี้", "Case not found") }, { status: 404 });
    const c = data as Row;
    let session: Row | null = null;
    if (c.packing_session_id) {
      const { data: s } = await admin.from("packing_sessions").select("id, packer_name, station, started_at, finished_at, clip").eq("id", String(c.packing_session_id)).maybeSingle();
      session = (s as Row | null) ?? null;
    }
    return NextResponse.json({ case: c, session, error: null });
  }

  // รายการ + การ์ดสรุป
  let q = admin.from("after_sales_cases").select(COLS).eq("kind", DEFECT_KIND);
  q = sp.get("trash") ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const status = sp.get("status") ?? "open";
  if (status === "open") q = q.neq("status", "closed");
  else if (isDefectStatus(status)) q = q.eq("status", status);
  const code = normDefectCode(sp.get("code"));
  if (code) q = q.eq("defect_code", code);
  const fa = sp.get("found_at");
  if (isFoundAt(fa)) q = q.eq("found_at", fa);
  const from = thaiDayStartIso(sp.get("from") ?? ""), to = thaiDayStartIso(sp.get("to") ?? "");
  if (from) q = q.gte("created_at", from);
  if (to) q = q.lt("created_at", new Date(new Date(to).getTime() + 86_400_000).toISOString());
  const kw = str(sp.get("q"))?.replace(/[,()"]/g, " ").trim();
  if (kw) q = q.or(`case_no.ilike.%${kw}%,sku.ilike.%${kw}%,order_no.ilike.%${kw}%,note.ilike.%${kw}%,created_by_name.ilike.%${kw}%`);
  const [list, statRows] = await Promise.all([q.order("created_at", { ascending: false }).limit(500), statsQuery()]);
  if (list.error) return NextResponse.json({ rows: [], stats: null, error: t("โหลดรายการของเสียไม่สำเร็จ", "Couldn't load defects") }, { status: 500 });
  const stats = defectStats((statRows.data ?? []) as { status: string; created_at: string; closed_at: string | null }[]);
  return NextResponse.json({ rows: list.data ?? [], stats, error: null });
}

/** แจ้งทีมผลิต/QC ในแอป (กระดิ่ง) — best-effort */
async function notifyTeam(admin: Admin, c: Row, reasonName: string) {
  try {
    const to = await usersWithPerms(admin, ["qc.defect", "qc.repair"]);
    if (!to.length) return;
    const title = `ของเสีย ${c.case_no ?? ""} · ${c.sku ?? ""} ×${c.qty ?? 1}`.slice(0, 120);
    const body = `${c.defect_code ?? ""} ${reasonName} · เจอ${foundAtLabel(String(c.found_at ?? ""))}${c.order_no ? ` · ออเดอร์ ${c.order_no}` : ""}${c.created_by_name ? ` · แจ้งโดย ${c.created_by_name}` : ""}`.slice(0, 200);
    await admin.from("erp_notifications").insert(to.slice(0, 50).map((uid) => ({
      user_id: uid, event_type: "packing_defect", title, body, link_url: `/packing?tab=defects&case=${c.id}`,
      entity_type: "after_sales_cases", entity_id: String(c.id), priority: "high",
    })));
  } catch { /* best-effort */ }
}

/** เพิ่มปัญหารุ่น (parent_sku_issues) ให้ทีมผลิตเห็นในหน้ารุ่นสินค้า — ข้อความเดียวกันซ้ำ = ผูกเคสเพิ่ม ไม่สร้างแถวใหม่ */
async function logParentIssue(admin: Admin, me: { id: string | null; name: string | null }, c: Row, reasonId: string | null, reasonName: string) {
  try {
    const sku = String(c.sku ?? "").trim();
    if (!sku || !reasonName) return;
    const { data: s } = await admin.from("skus_v2").select("parent_sku_id").eq("code", sku).maybeSingle();
    const parentId = (s as { parent_sku_id: string | null } | null)?.parent_sku_id ?? null;
    if (!parentId) return;
    const { data: dup } = await admin.from("parent_sku_issues").select("id, case_ids").eq("parent_sku_id", parentId).eq("is_active", true).is("sku", null).ilike("problem_text", reasonName).limit(1).maybeSingle();
    if (dup) {
      const ids = Array.isArray((dup as Row).case_ids) ? ((dup as Row).case_ids as string[]) : [];
      if (!ids.includes(String(c.id))) await admin.from("parent_sku_issues").update({ case_ids: [...ids, String(c.id)].slice(-200) }).eq("id", String((dup as Row).id));
      return;
    }
    await admin.from("parent_sku_issues").insert({
      parent_sku_id: parentId, reason_id: reasonId, problem_text: reasonName, source: "packing",
      note: `จากของเสียหน้าแพ็ค ${c.case_no ?? ""}`.trim(), case_ids: [String(c.id)], created_by: me.id, created_by_name: me.name,
    });
  } catch { /* best-effort */ }
}

const pick = (r: Row, keys: string[]): Row => Object.fromEntries(keys.map((k) => [k, r[k] ?? null]));

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  let body: Row;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const action = String(body.action ?? "");
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const audit = (act: string, id: string, metadata: Row) => writeAudit(admin, { action: `packing.defect_${act}`, entityType: "after_sales_cases", entityId: id, actorId: me.id, actorName: me.name, metadata });

  if (action === "create") {
    if (!(await apiCan(request, "packing.pack"))) return deny(t);
    const lang = t("th", "en") as "th" | "en";
    const code = normDefectCode(str(body.defect_code));
    const err = validateDefectInput({ sku: str(body.sku), qty: body.qty, defect_code: code, found_at: body.found_at }, lang);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    const { data: reason } = await admin.from("qc_defect_reasons").select("id, name").eq("code", code!).maybeSingle();
    if (!reason) return NextResponse.json({ error: t(`ไม่รู้จักรหัส ${code}`, `Unknown code ${code}`) }, { status: 400 });
    const r = reason as { id: string; name: string };
    // ออเดอร์ (ถ้าเจอตอนแพ็ค)
    let order: Row | null = null;
    const oid = str(body.platform_order_id);
    if (oid) {
      const { data: o } = await admin.from("platform_orders").select("id, order_no, customer_name, platform_id").eq("id", oid).maybeSingle();
      order = (o as Row | null) ?? null;
    }
    const { data: no } = await admin.rpc("erp_next_number", { p_key: DEFECT_NUMBER_KEY });
    const images = Array.isArray(body.images) ? (body.images as unknown[]).map(String).filter(Boolean).slice(0, 12) : [];
    const row: Row = {
      kind: DEFECT_KIND, status: "pending", case_no: (no as string | null) ?? null,
      sku: str(body.sku), qty: Number(body.qty), defect_code: code, defect_reason_id: r.id, topic: r.name,
      found_at: body.found_at, note: str(body.note), images,
      platform_order_id: order ? String(order.id) : null, order_no: order ? str(order.order_no) : str(body.order_no),
      customer_name: order ? str(order.customer_name) : null, packing_session_id: str(body.packing_session_id),
      source: "packing", created_by: me.id, created_by_name: me.name,
    };
    const { data, error } = await admin.from("after_sales_cases").insert(row).select(COLS).single();
    if (error || !data) return NextResponse.json({ error: t("บันทึกของเสียไม่สำเร็จ", "Couldn't save the defect") }, { status: 500 });
    const c = data as Row;
    await audit("create", String(c.id), { case_no: c.case_no, station: str(body.station), changes: auditDiff({}, pick(c, ["sku", "qty", "defect_code", "found_at", "order_no", "note"])) });
    await Promise.all([notifyTeam(admin, c, r.name), logParentIssue(admin, me, c, r.id, r.name)]);
    return NextResponse.json({ case: c, error: null });
  }

  const id = str(body.id);
  if (!id) return NextResponse.json({ error: t("ไม่ได้ระบุเคส", "No case given") }, { status: 400 });
  const { data: beforeRaw } = await admin.from("after_sales_cases").select(COLS).eq("id", id).eq("kind", DEFECT_KIND).maybeSingle();
  const before = beforeRaw as Row | null;
  if (!before) return NextResponse.json({ error: t("ไม่พบเคสนี้", "Case not found") }, { status: 404 });
  const now = new Date().toISOString();
  const save = async (patch: Row, act: string, extra: Row = {}) => {
    const { data, error } = await admin.from("after_sales_cases").update({ ...patch, updated_at: now }).eq("id", id).select(COLS).single();
    if (error || !data) return NextResponse.json({ error: t("บันทึกไม่สำเร็จ", "Couldn't save") }, { status: 500 });
    await audit(act, id, { case_no: before.case_no, ...extra, changes: auditDiff(pick(before, Object.keys(patch)), pick(data as Row, Object.keys(patch))) });
    return NextResponse.json({ case: data, error: null });
  };

  if (action === "order_action") {
    if (!(await apiCan(request, "packing.pack"))) return deny(t);
    const oa = body.order_action;
    if (!isOrderAction(oa)) return NextResponse.json({ error: t("เลือก ส่งชิ้นใหม่แทน หรือ แจ้งลูกค้า (รอของ)", "Choose replace or tell the customer") }, { status: 400 });
    let waitlistId = str(before.waitlist_id);
    if (oa === "wait" && !waitlistId) {
      const { data: w } = await admin.from("order_waitlist").insert({
        platform_order_id: str(before.platform_order_id), order_no: str(before.order_no), customer_name: str(before.customer_name), sku: str(before.sku),
        note: `ของเสีย ${before.case_no ?? ""} (${before.defect_code ?? ""} ${before.topic ?? ""}) — รอชิ้นใหม่`.trim(), created_by: me.id, created_by_name: me.name,
      }).select("id").single();
      waitlistId = (w as { id: string } | null)?.id ?? null;
      if (waitlistId) await writeAudit(admin, { action: "create", entityType: "order_waitlist", entityId: waitlistId, actorId: me.id, actorName: me.name, metadata: { from_defect: before.case_no, order_no: before.order_no, sku: before.sku } });
    }
    return save({ order_action: oa, order_action_at: now, order_action_by_name: me.name, waitlist_id: waitlistId }, "order_action");
  }

  if (action === "edit") {
    if (!(await canAny(request, DECIDE)) && !(before.created_by === me.id && isDefectOpen(String(before.status)))) return deny(t);
    const patch: Row = {};
    if (body.sku !== undefined) patch.sku = str(body.sku);
    if (body.qty !== undefined) patch.qty = Number(body.qty);
    if (body.found_at !== undefined) patch.found_at = body.found_at;
    if (body.note !== undefined) patch.note = str(body.note);
    if (body.images !== undefined) patch.images = Array.isArray(body.images) ? (body.images as unknown[]).map(String).filter(Boolean).slice(0, 12) : [];
    if (body.defect_code !== undefined) {
      const code = normDefectCode(str(body.defect_code));
      const { data: reason } = code ? await admin.from("qc_defect_reasons").select("id, name").eq("code", code).maybeSingle() : { data: null };
      if (!reason) return NextResponse.json({ error: t("ไม่รู้จักรหัสของเสียนี้", "Unknown defect code") }, { status: 400 });
      patch.defect_code = code; patch.defect_reason_id = (reason as { id: string }).id; patch.topic = (reason as { name: string }).name;
    }
    const merged = { ...before, ...patch };
    const err = validateDefectInput({ sku: str(merged.sku), qty: merged.qty, defect_code: str(merged.defect_code), found_at: merged.found_at }, t("th", "en") as "th" | "en");
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    if (!Object.keys(patch).length) return NextResponse.json({ case: before, error: null });
    return save(patch, "edit");
  }

  if (action === "decide") {
    if (!(await canAny(request, DECIDE))) return deny(t);
    const d = body.decision;
    if (!isDefectDecision(d)) return NextResponse.json({ error: t("เลือกการตัดสินใจก่อน", "Pick a decision first") }, { status: 400 });
    if (d === "discount" && !(await loadConfig(admin)).discount) return NextResponse.json({ error: t("ปิดทางเลือก \"ขายลดราคา\" ไว้ในตั้งค่า", "\"Discount sale\" is turned off in settings") }, { status: 400 });
    const { status, closes } = applyDecision(d);
    return save({ decision: d, decision_note: str(body.note), decided_at: now, decided_by_name: me.name, status, ...(closes ? { closed_at: now, closed_by_name: me.name } : { closed_at: null, closed_by_name: null }) }, "decide", { decision_label: decisionLabel(d) });
  }

  if (action === "close") {
    if (!(await canAny(request, DECIDE))) return deny(t);
    if (!isDefectOpen(String(before.status))) return NextResponse.json({ case: before, error: null });
    return save({ status: "closed", closed_at: now, closed_by_name: me.name, ...(str(body.note) ? { decision_note: str(body.note) } : {}) }, "close");
  }

  if (action === "reopen") {
    if (!(await canAny(request, DECIDE))) return deny(t);
    return save({ status: "pending", closed_at: null, closed_by_name: null, decision: null, decided_at: null, decided_by_name: null }, "reopen");
  }

  if (action === "delete" || action === "restore") {
    if (!(await canAny(request, REMOVE)) && !(action === "delete" && before.created_by === me.id && before.status === "pending")) return deny(t);
    return save({ deleted_at: action === "delete" ? now : null }, action);
  }

  return NextResponse.json({ error: t("ไม่รู้จักคำสั่งนี้", "Unknown action") }, { status: 400 });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  if (!(await apiCan(request, "packing.manage"))) return deny(t);
  const body = await request.json().catch(() => ({})) as Row;
  const admin = supabaseAdmin();
  const me = await whoAmI(request, admin);
  const before = await loadConfig(admin);
  const next = { discount: body.discount !== false };
  const { error } = await admin.from("ui_config").upsert({ key: CONFIG_KEY, value: next }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: t("บันทึกตั้งค่าไม่สำเร็จ", "Couldn't save settings") }, { status: 500 });
  await writeAudit(admin, { action: "packing.defect_config", entityType: "ui_config", entityId: null, actorId: me.id, actorName: me.name, metadata: { key: CONFIG_KEY, changes: auditDiff(before, next) } });
  return NextResponse.json({ config: next, error: null });
}
