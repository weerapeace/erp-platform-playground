/**
 * /api/staff-apps/announcements — ประกาศของแอปพนักงาน (lib/staff-app-extras · docs/staff-apps.md)
 *   GET    ?app=<key>            → ประกาศที่ยังแสดงอยู่ + คนนี้เห็น (audience) · แบบ ack มี acked = กดรับทราบแล้วหรือยัง
 *   GET    ?app=<key>&manage=1   → ทั้งหมดที่ยังไม่ลบ รวมที่หมดอายุ/ยังไม่ถึงวัน (ต้องมีสิทธิ์เขียนประกาศ) + ack_count / ack_expected
 *   GET    ?app=<key>&acks=<id>  → ใครรับทราบแล้ว / ยังไม่รับทราบ (ต้องมีสิทธิ์เขียนประกาศ)
 *   POST   { app_key, title, body, level, starts_at, expires_at, pinned, style, display, repeat, pop_anim, audience, image_key, recur } → สร้าง
 *   PATCH  { id, ...ช่องเดียวกัน }                                          → แก้
 *   DELETE ?id=                  → ลบแบบเก็บไว้ (deleted_at) · POST { action: "restore", id } = กู้คืน
 *   POST   { action: "ack", id }    → พนักงานกด "รับทราบ" (ใครก็ได้ที่เห็นประกาศนี้)
 *   POST   { action: "remind", id } → ส่งกระดิ่งเตือนคนที่ยังไม่รับทราบ (สิทธิ์เขียนประกาศ)
 *   PATCH  { action: "defaults", app_key, defaults }  → ค่าป้ายเลื่อนของแอปต่อระดับ (erp_app_groups.announce_style · lib/announce-ticker)
 * เขียน/แก้/ลบ/เตือน = สิทธิ์ staff_apps.announce (แอดมินมีเสมอ) · ทุกครั้งลง audit_logs (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { ackSummary, ANNOUNCE_PERM, announcementActive, announcementVisibleTo, cleanAnnouncement, sortAnnouncements, type Announcement } from "@/lib/staff-app-extras";
import { cleanAnnounceDefaults, type AnnounceDefaults } from "@/lib/announce-ticker";
import { appVisibleTo } from "@/lib/staff-apps";
import { viewerOf, visibleApp, type Viewer } from "../_viewer";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const COLS = "id, app_key, title, body, level, starts_at, expires_at, pinned, style, display, repeat, pop_anim, audience, image_key, recur, created_by_name, created_at, updated_at, deleted_at";
const ACKS = "erp_app_announcement_acks";

async function loadDefaults(appKey: string): Promise<AnnounceDefaults> {
  const { data } = await supabaseAdmin().from("erp_app_groups").select("announce_style").eq("key", appKey).maybeSingle();
  return cleanAnnounceDefaults((data as { announce_style?: unknown } | null)?.announce_style);
}
const headers = { "Cache-Control": "private, no-store" };
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status, headers });

type Person = { id: string; name: string; role: string | null };
/** พนักงานที่ยังใช้งาน + เห็นแอปนี้ (ไม่นับแอดมิน — แอดมินเห็นทุกอย่างอยู่แล้ว) · โหลดครั้งเดียวแล้วกรองต่อประกาศด้วย peopleFor */
async function appPeople(appKey: string): Promise<{ id: string; name: string; role: string | null }[]> {
  const admin = supabaseAdmin();
  const [{ data: app }, { data: users }] = await Promise.all([
    admin.from("erp_app_groups").select("kind, status, deleted_at, audience").eq("key", appKey).maybeSingle(),
    admin.from("user_profiles").select("id, role, display_name, active").limit(2000),
  ]);
  if (!app) return [];
  return ((users ?? []) as { id: string; role: string | null; display_name: string | null; active: boolean | null }[])
    .filter((u) => u.active !== false && u.role !== "admin" && appVisibleTo(app as Parameters<typeof appVisibleTo>[0], u))
    .map((u) => ({ id: u.id, name: u.display_name || "", role: u.role }));
}
/** คนที่ "ควรเห็น" ประกาศนี้ = คนเห็นแอป + อยู่ใน audience ของประกาศ */
const peopleFor = (people: Person[], a: Pick<Announcement, "audience">) => people.filter((u) => announcementVisibleTo(a, u));

export async function GET(request: NextRequest) {
  const viewer = await viewerOf(request);
  if (!viewer) return bad("ต้องเข้าสู่ระบบก่อน", 401);
  const app = await visibleApp(request.nextUrl.searchParams.get("app") ?? "", viewer);
  if (!app) return NextResponse.json({ data: [], canWrite: false, error: null }, { headers });
  const canWrite = await apiCan(request, ANNOUNCE_PERM);
  const admin = supabaseAdmin();

  // ใครรับทราบแล้ว / ยังไม่รับทราบ
  const ackId = request.nextUrl.searchParams.get("acks");
  if (ackId) {
    if (!canWrite) return bad("ไม่มีสิทธิ์ดูรายชื่อ (staff_apps.announce)", 403);
    const one = await loadOne(ackId);
    if (!one || one.app_key !== app.key) return bad("ไม่พบประกาศ", 404);
    const [people, { data: acks }] = await Promise.all([
      appPeople(app.key).then((ps) => peopleFor(ps, one)),
      admin.from(ACKS).select("user_id, user_name, acked_at").eq("announcement_id", one.id),
    ]);
    return NextResponse.json({ data: ackSummary(people, (acks ?? []) as { user_id: string; user_name: string | null; acked_at: string }[]), error: null }, { headers });
  }

  const manage = canWrite && request.nextUrl.searchParams.get("manage") === "1";
  const [{ data, error }, defaults] = await Promise.all([
    admin.from("erp_app_announcements").select(COLS).eq("app_key", app.key).is("deleted_at", null).order("created_at", { ascending: false }).limit(100),
    loadDefaults(app.key),
  ]);
  if (error) return bad(error.message, 500);
  const all = (data ?? []) as Announcement[];
  const ackIds = all.filter((a) => a.display === "ack").map((a) => a.id);

  if (manage) {
    // ตัวนับ "รับทราบ x/y" บนรายการ (เฉพาะแบบ ack)
    const counts: Record<string, { done: number; expected: number }> = {};
    if (ackIds.length) {
      const [{ data: acks }, base] = await Promise.all([admin.from(ACKS).select("announcement_id, user_id").in("announcement_id", ackIds), appPeople(app.key)]);
      for (const a of all.filter((x) => x.display === "ack")) {
        const people = peopleFor(base, a);
        const s = ackSummary(people, ((acks ?? []) as { announcement_id: string; user_id: string }[]).filter((k) => k.announcement_id === a.id).map((k) => ({ user_id: k.user_id, user_name: null, acked_at: "" })));
        counts[a.id] = { done: s.done.length, expected: s.done.length + s.pending.length };
      }
    }
    return NextResponse.json({ data: sortAnnouncements(all), ackCounts: counts, defaults, canWrite, error: null }, { headers });
  }

  const list = all.filter((a) => announcementActive(a) && announcementVisibleTo(a, viewer));
  let mine = new Set<string>();
  const liveAck = list.filter((a) => a.display === "ack").map((a) => a.id);
  if (liveAck.length) {
    const { data: acks } = await admin.from(ACKS).select("announcement_id").eq("user_id", viewer.id).in("announcement_id", liveAck);
    mine = new Set(((acks ?? []) as { announcement_id: string }[]).map((k) => k.announcement_id));
  }
  return NextResponse.json({ data: sortAnnouncements(list.map((a) => (a.display === "ack" ? { ...a, acked: mine.has(a.id) } : a))), defaults, canWrite, error: null }, { headers });
}

async function guardWrite(request: NextRequest) {
  const viewer = await viewerOf(request);
  if (!viewer) return { err: bad("ต้องเข้าสู่ระบบก่อน", 401) } as const;
  if (!(await apiCan(request, ANNOUNCE_PERM))) return { err: bad("ไม่มีสิทธิ์เขียนประกาศ (staff_apps.announce)", 403) } as const;
  return { viewer } as const;
}

async function loadOne(id: string): Promise<Announcement | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const { data } = await supabaseAdmin().from("erp_app_announcements").select(COLS).eq("id", id).maybeSingle();
  return (data as Announcement | null) ?? null;
}

/** พนักงานกดรับทราบ — ต้องเห็นแอป + เห็นประกาศนี้ · กดซ้ำ = ไม่เปลี่ยนเวลาเดิม */
async function ack(viewer: Viewer, id: string) {
  const a = await loadOne(id);
  if (!a || a.deleted_at || a.display !== "ack") return bad("ไม่พบประกาศ", 404);
  if (!(await visibleApp(a.app_key, viewer)) || !announcementVisibleTo(a, viewer)) return bad("ไม่พบประกาศ", 404);
  const { error } = await supabaseAdmin().from(ACKS).upsert({ announcement_id: a.id, user_id: viewer.id, user_name: viewer.name }, { onConflict: "announcement_id,user_id", ignoreDuplicates: true });
  if (error) return bad(error.message, 500);
  return NextResponse.json({ ok: true, error: null }, { headers });
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  if (body.action === "ack") {
    const viewer = await viewerOf(request);
    if (!viewer) return bad("ต้องเข้าสู่ระบบก่อน", 401);
    return ack(viewer, String(body.id ?? ""));
  }
  const g = await guardWrite(request);
  if ("err" in g) return g.err;
  const admin = supabaseAdmin();
  if (body.action === "restore") {
    const before = await loadOne(String(body.id ?? ""));
    if (!before) return bad("ไม่พบประกาศ", 404);
    const { data, error } = await admin.from("erp_app_announcements").update({ deleted_at: null, updated_at: new Date().toISOString() }).eq("id", before.id).select(COLS).single();
    if (error) return bad(error.message, 500);
    await writeAudit(admin, { action: "staff_app.announcement.restore", entityType: "erp_app_announcements", entityId: before.id, actorId: g.viewer.id, actorName: g.viewer.name, metadata: { app_key: before.app_key, title: before.title, changes: auditDiff({ deleted_at: before.deleted_at }, { deleted_at: null }) } });
    return NextResponse.json({ data, error: null }, { headers });
  }
  if (body.action === "remind") {
    const a = await loadOne(String(body.id ?? ""));
    if (!a || a.deleted_at || a.display !== "ack") return bad("ไม่พบประกาศ", 404);
    const [people, { data: acks }] = await Promise.all([
      appPeople(a.app_key).then((ps) => peopleFor(ps, a)),
      admin.from(ACKS).select("user_id, user_name, acked_at").eq("announcement_id", a.id),
    ]);
    const { pending } = ackSummary(people, (acks ?? []) as { user_id: string; user_name: string | null; acked_at: string }[]);
    if (!pending.length) return NextResponse.json({ sent: 0, error: null }, { headers });
    const rows = pending.slice(0, 500).map((p) => ({
      user_id: p.id, event_type: "staff_app.announce_remind", priority: a.level === "urgent" ? "high" : "normal",
      title: `ประกาศ: ${a.title} — กดรับทราบด้วย`.slice(0, 120), body: (a.body ?? "").slice(0, 200) || null,
      link_url: `/app/${a.app_key}`, entity_type: "erp_app_announcements", entity_id: a.id,
    }));
    const { error } = await admin.from("erp_notifications").insert(rows);
    if (error) return bad(error.message, 500);
    await writeAudit(admin, { action: "staff_app.announcement.remind", entityType: "erp_app_announcements", entityId: a.id, actorId: g.viewer.id, actorName: g.viewer.name, metadata: { app_key: a.app_key, title: a.title, sent: rows.length } });
    return NextResponse.json({ sent: rows.length, error: null }, { headers });
  }
  const app = await visibleApp(String(body.app_key ?? ""), g.viewer);
  if (!app) return bad("ไม่พบแอปนี้", 404);
  const c = cleanAnnouncement(body);
  if (!c.ok) return bad(c.error);
  const row = { ...c.value, app_key: app.key, created_by: g.viewer.id, created_by_name: g.viewer.name };
  const { data, error } = await admin.from("erp_app_announcements").insert(row).select(COLS).single();
  if (error) return bad(error.message, 500);
  await writeAudit(admin, { action: "staff_app.announcement.create", entityType: "erp_app_announcements", entityId: (data as Announcement).id, actorId: g.viewer.id, actorName: g.viewer.name, metadata: { app_key: app.key, ...c.value } });
  return NextResponse.json({ data, error: null }, { headers });
}

export async function PATCH(request: NextRequest) {
  const g = await guardWrite(request);
  if ("err" in g) return g.err;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  if (body.action === "defaults") {
    const app = await visibleApp(String(body.app_key ?? ""), g.viewer);
    if (!app) return bad("ไม่พบแอปนี้", 404);
    const prev = await loadDefaults(app.key);
    const next = cleanAnnounceDefaults(body.defaults);
    const admin = supabaseAdmin();
    const { error } = await admin.from("erp_app_groups").update({ announce_style: next }).eq("key", app.key);
    if (error) return bad(error.message, 500);
    const changes = auditDiff(prev as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
    if (changes.length) await writeAudit(admin, { action: "staff_app.announcement.defaults", entityType: "erp_app_groups", entityId: app.id, actorId: g.viewer.id, actorName: g.viewer.name, metadata: { app_key: app.key, changes } });
    return NextResponse.json({ data: next, error: null }, { headers });
  }
  const before = await loadOne(String(body.id ?? ""));
  if (!before || before.deleted_at) return bad("ไม่พบประกาศ", 404);
  const c = cleanAnnouncement({ ...before, ...body });
  if (!c.ok) return bad(c.error);
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_app_announcements").update({ ...c.value, updated_at: new Date().toISOString() }).eq("id", before.id).select(COLS).single();
  if (error) return bad(error.message, 500);
  const changes = auditDiff(before as unknown as Record<string, unknown>, c.value as unknown as Record<string, unknown>);
  if (changes.length) await writeAudit(admin, { action: "staff_app.announcement.update", entityType: "erp_app_announcements", entityId: before.id, actorId: g.viewer.id, actorName: g.viewer.name, metadata: { app_key: before.app_key, title: before.title, changes } });
  return NextResponse.json({ data, error: null }, { headers });
}

export async function DELETE(request: NextRequest) {
  const g = await guardWrite(request);
  if ("err" in g) return g.err;
  const before = await loadOne(request.nextUrl.searchParams.get("id") ?? "");
  if (!before || before.deleted_at) return bad("ไม่พบประกาศ", 404);
  const now = new Date().toISOString();
  const admin = supabaseAdmin();
  const { error } = await admin.from("erp_app_announcements").update({ deleted_at: now, updated_at: now }).eq("id", before.id);
  if (error) return bad(error.message, 500);
  await writeAudit(admin, { action: "staff_app.announcement.delete", entityType: "erp_app_announcements", entityId: before.id, actorId: g.viewer.id, actorName: g.viewer.name, metadata: { app_key: before.app_key, title: before.title, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ ok: true, error: null }, { headers });
}
