/**
 * 🔑 /api/permission-requests — คำขอสิทธิ์ (ของกลาง · lib/permission-request · เจ้าของสั่ง 2026-12-17)
 *
 * POST  { permission_key?, reason?, page_url? }        ทุกคนที่ล็อกอิน — ขอสิทธิ์
 *        ไม่ส่ง permission_key = หาเองจากเมนูของ page_url (กล่อง AccessDenied ที่ไม่บอกชื่อสิทธิ์)
 *        → { ok, state: sent | duplicate (มีใบรออยู่แล้ว ไม่ส่งซ้ำ) | already (มีสิทธิ์แล้ว) | unknown (หาสิทธิ์ไม่เจอ) }
 * GET   ?status=pending|approved|denied|all            แอดมิน (admin.users) — รายการคำขอ + ชื่อคน/ชื่อสิทธิ์
 *       ?id=<uuid>                                      แอดมิน — คำขอใบเดียว (ป๊อปจากกระดิ่ง)
 * PATCH { id, decision: approve | deny | undo }         แอดมิน (admin.users)
 *        approve = ให้สิทธิ์รายคน (erp_user_permissions grant) · undo = คืนค่าเดิม (prev_mode) แล้วกลับเป็น "รอตอบ"
 *
 * แจ้งเตือน: ขอ → กระดิ่งคนรับตามกฎ permission.request (ไม่มีกฎ = แอดมินทุกคน) · ตัดสิน → กระดิ่งถึงคนขอ
 * ประวัติ: audit_logs (permission_request.create / approve / deny / undo) พร้อม changes
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { ruleRecipients } from "@/lib/notify-recipients";
import {
  PERMISSION_DECIDED_EVENT, PERMISSION_REQUEST_EVENT, cleanPageUrl, cleanReason, isPermissionKey,
  permissionRequestLink, resolvePagePermission,
  type PermissionAskResult, type PermissionRequestRow, type PermissionRequestStatus,
} from "@/lib/permission-request";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;
type ReqRow = {
  id: string; user_id: string; permission_key: string; reason: string | null; page_url: string | null;
  status: PermissionRequestStatus; prev_mode: "grant" | "revoke" | null; decided_by: string | null; decided_at: string | null; created_at: string;
};
const COLS = "id, user_id, permission_key, reason, page_url, status, prev_mode, decided_by, decided_at, created_at";
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function me(request: Request): Promise<{ id: string; name: string } | null> {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  if (!user) return null;
  const { data } = await supabaseAdmin().from("user_profiles").select("display_name, username, active").eq("id", user.id).maybeSingle();
  const p = (data ?? {}) as { display_name?: string | null; username?: string | null; active?: boolean | null };
  if (p.active === false) return null;
  return { id: user.id, name: p.display_name || p.username || user.email || "ผู้ใช้" };
}

async function permLabel(admin: Admin, key: string): Promise<string | null | undefined> {
  const { data } = await admin.from("erp_permissions").select("label").eq("key", key).maybeSingle();
  return data ? ((data as { label: string | null }).label ?? null) : undefined;   // undefined = ไม่มีในทะเบียน
}

async function notify(admin: Admin, userIds: string[], n: { event: string; title: string; body?: string | null; link: string; entityId: string }) {
  const ids = [...new Set(userIds)].slice(0, 50);
  if (!ids.length) return;
  const { error } = await admin.from("erp_notifications").insert(ids.map((uid) => ({
    user_id: uid, event_type: n.event, title: n.title.slice(0, 200), body: n.body ?? null,
    link_url: n.link, entity_type: "permission_request", entity_id: n.entityId, priority: "normal",
  })));
  if (error) console.error("[permission-requests] notify", error.message);
}

// ── ขอสิทธิ์ ──
export async function POST(request: NextRequest): Promise<NextResponse> {
  const who = await me(request);
  if (!who) return fail("ต้องเข้าสู่ระบบก่อน", 401);
  let body: { permission_key?: unknown; reason?: unknown; page_url?: unknown };
  try { body = await request.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const pageUrl = cleanPageUrl(body.page_url);

  let key = isPermissionKey(body.permission_key) ? body.permission_key : null;
  if (!key && pageUrl) {
    const { data } = await admin.from("erp_menu_items").select("href, permission_key").eq("is_active", true).not("permission_key", "is", null);
    key = resolvePagePermission(pageUrl, (data ?? []) as { href: string | null; permission_key: string | null }[]);
  }
  const unknown = (): NextResponse => NextResponse.json({ ok: false, state: "unknown", error: "หาไม่เจอว่าต้องใช้สิทธิ์อะไร — แจ้งผู้ดูแลระบบโดยตรง" } satisfies PermissionAskResult);
  if (!key) return unknown();
  const label = await permLabel(admin, key);
  if (label === undefined) return unknown();

  if (await apiCan(request, key))
    return NextResponse.json({ ok: true, state: "already", permission_key: key, permission_label: label } satisfies PermissionAskResult);

  const { data: pending } = await admin.from("erp_permission_requests").select("id").eq("user_id", who.id).eq("permission_key", key).eq("status", "pending").maybeSingle();
  if (pending) return NextResponse.json({ ok: true, state: "duplicate", id: (pending as { id: string }).id, permission_key: key, permission_label: label } satisfies PermissionAskResult);

  const reason = cleanReason(body.reason);
  const { data: ins, error } = await admin.from("erp_permission_requests")
    .insert({ user_id: who.id, permission_key: key, reason, page_url: pageUrl }).select("id").single();
  if (error) {
    if (error.code === "23505") return NextResponse.json({ ok: true, state: "duplicate", permission_key: key, permission_label: label } satisfies PermissionAskResult);
    console.error("[permission-requests] insert", error.message);
    return fail("ส่งคำขอไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
  const id = (ins as { id: string }).id;

  const r = await ruleRecipients(admin, PERMISSION_REQUEST_EVENT);
  if (r.source !== "off") {
    await notify(admin, r.ids.filter((x) => x !== who.id), {
      event: PERMISSION_REQUEST_EVENT, entityId: id, link: permissionRequestLink(id),
      title: `${who.name} ขอสิทธิ์ "${label || key}"`,
      body: [reason ? `เหตุผล: ${reason}` : null, pageUrl ? `จากหน้า ${pageUrl}` : null].filter(Boolean).join(" · ") || null,
    });
  }
  await writeAudit(admin, {
    action: "permission_request.create", entityType: "permission_request", entityId: id, actorId: who.id, actorName: who.name,
    metadata: { permission_key: key, page_url: pageUrl, changes: auditDiff(null, { permission_key: key, reason, status: "pending" }) },
  });
  return NextResponse.json({ ok: true, state: "sent", id, permission_key: key, permission_label: label } satisfies PermissionAskResult);
}

// ── รายการ (แอดมิน) ──
export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  const id = sp.get("id");
  const status = sp.get("status") ?? "pending";
  let q = admin.from("erp_permission_requests").select(COLS).order("created_at", { ascending: false }).limit(300);
  if (id) { if (!isUuid(id)) return fail("id ไม่ถูกต้อง"); q = q.eq("id", id); }
  else if (status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  if (error) { console.error("[permission-requests] list", error.message); return fail("โหลดคำขอไม่สำเร็จ", 500); }
  const rows = (data ?? []) as ReqRow[];

  const people = [...new Set(rows.flatMap((r) => [r.user_id, r.decided_by]).filter(isUuid))];
  const keys = [...new Set(rows.map((r) => r.permission_key))];
  const [profRes, permRes, pendRes] = await Promise.all([
    people.length ? admin.from("user_profiles").select("id, display_name, username, role").in("id", people) : Promise.resolve({ data: [] }),
    keys.length ? admin.from("erp_permissions").select("key, label").in("key", keys) : Promise.resolve({ data: [] }),
    admin.from("erp_permission_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const prof = new Map(((profRes.data ?? []) as { id: string; display_name: string | null; username: string | null; role: string | null }[]).map((p) => [p.id, p]));
  const lab = new Map(((permRes.data ?? []) as { key: string; label: string | null }[]).map((p) => [p.key, p.label]));
  const nameOf = (uid: string | null) => { const p = uid ? prof.get(uid) : null; return p ? (p.display_name || p.username || "ผู้ใช้") : null; };
  const out: PermissionRequestRow[] = rows.map((r) => ({
    id: r.id, user_id: r.user_id, user_name: nameOf(r.user_id) ?? "ผู้ใช้", user_role: prof.get(r.user_id)?.role ?? null,
    permission_key: r.permission_key, permission_label: lab.get(r.permission_key) ?? null,
    reason: r.reason, page_url: r.page_url, status: r.status,
    decided_by_name: nameOf(r.decided_by), decided_at: r.decided_at, created_at: r.created_at,
  }));
  return NextResponse.json({ data: out, pending: pendRes.count ?? 0, error: null });
}

// ── อนุญาต / ไม่อนุญาต / ย้อนกลับ (แอดมิน) ──
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  const who = await me(request);
  if (!who) return fail("ต้องเข้าสู่ระบบก่อน", 401);
  let body: { id?: unknown; decision?: unknown };
  try { body = await request.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง"); }
  const decision = body.decision;
  if (!isUuid(body.id) || (decision !== "approve" && decision !== "deny" && decision !== "undo")) return fail("ข้อมูลไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("erp_permission_requests").select(COLS).eq("id", body.id).maybeSingle();
  const row = cur as ReqRow | null;
  if (!row) return fail("ไม่พบคำขอนี้ (อาจถูกลบไปแล้ว)", 404);
  const label = (await permLabel(admin, row.permission_key)) || row.permission_key;
  const now = new Date().toISOString();

  if (decision === "undo") {
    if (row.status !== "approved" && row.status !== "denied") return fail("คำขอนี้ยังไม่ได้ตัดสิน");
    if (row.status === "approved") {
      const r = row.prev_mode
        ? await admin.from("erp_user_permissions").upsert({ user_id: row.user_id, permission_key: row.permission_key, mode: row.prev_mode, granted_by: who.id, granted_at: now }, { onConflict: "user_id,permission_key" })
        : await admin.from("erp_user_permissions").delete().eq("user_id", row.user_id).eq("permission_key", row.permission_key);
      if (r.error) { console.error("[permission-requests] undo", r.error.message); return fail("ย้อนกลับไม่สำเร็จ", 500); }
    }
    const { error } = await admin.from("erp_permission_requests").update({ status: "pending", prev_mode: null, decided_by: null, decided_at: null, updated_at: now }).eq("id", row.id);
    if (error) return fail(error.code === "23505" ? "มีคำขอใหม่ของสิทธิ์นี้รออยู่แล้ว ย้อนกลับไม่ได้" : "ย้อนกลับไม่สำเร็จ", error.code === "23505" ? 409 : 500);
    await writeAudit(admin, {
      action: "permission_request.undo", entityType: "permission_request", entityId: row.id, actorId: who.id, actorName: who.name,
      metadata: { permission_key: row.permission_key, user_id: row.user_id, changes: auditDiff({ status: row.status }, { status: "pending" }) },
    });
    return NextResponse.json({ ok: true, status: "pending", error: null });
  }

  if (row.status !== "pending") return fail("คำขอนี้ตอบไปแล้ว — รีเฟรชดูสถานะล่าสุด", 409);
  let prevMode: "grant" | "revoke" | null = null;
  if (decision === "approve") {
    const { data: ov } = await admin.from("erp_user_permissions").select("mode").eq("user_id", row.user_id).eq("permission_key", row.permission_key).maybeSingle();
    const m = (ov as { mode?: string } | null)?.mode;
    prevMode = m === "grant" || m === "revoke" ? m : null;
    const { error } = await admin.from("erp_user_permissions").upsert(
      { user_id: row.user_id, permission_key: row.permission_key, mode: "grant", granted_by: who.id, granted_at: now, note: "อนุญาตจากคำขอสิทธิ์" },
      { onConflict: "user_id,permission_key" },
    );
    if (error) { console.error("[permission-requests] grant", error.message); return fail("ให้สิทธิ์ไม่สำเร็จ ลองใหม่อีกครั้ง", 500); }
  }
  const status: PermissionRequestStatus = decision === "approve" ? "approved" : "denied";
  const { error } = await admin.from("erp_permission_requests")
    .update({ status, prev_mode: prevMode, decided_by: who.id, decided_at: now, updated_at: now }).eq("id", row.id).eq("status", "pending");
  if (error) { console.error("[permission-requests] decide", error.message); return fail("บันทึกไม่สำเร็จ", 500); }

  await notify(admin, [row.user_id], {
    event: PERMISSION_DECIDED_EVENT, entityId: row.id, link: row.page_url || "/",
    title: decision === "approve" ? `ได้รับสิทธิ์ "${label}" แล้ว — ลองใหม่ได้เลย (อาจใช้เวลาราว 1 นาที)` : `คำขอสิทธิ์ "${label}" ไม่ได้รับอนุญาต`,
    body: `ตอบโดย ${who.name}`,
  });
  await writeAudit(admin, {
    action: `permission_request.${decision}`, entityType: "permission_request", entityId: row.id, actorId: who.id, actorName: who.name,
    metadata: { permission_key: row.permission_key, user_id: row.user_id, changes: auditDiff({ status: "pending" }, { status }) },
  });
  return NextResponse.json({ ok: true, status, error: null });
}
