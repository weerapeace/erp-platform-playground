/**
 * 🧩 งานที่ Claude ทำได้ (แท็บในหน้า /account/ai-connect) — ดูได้ทุกคนที่ล็อกอิน · แก้ได้เฉพาะสิทธิ์ ai_connect.manage
 *   GET                         → { jobs[] (รวมถังขยะ), themes[], brands[], rules[], canManage }
 *   GET ?history=<id>           → { history[] } ค่าก่อนแก้ 20 ครั้งล่าสุด
 *   POST  { job }               → สร้างงานใหม่
 *   PUT   { id, job }           → แก้ (เก็บค่าก่อนแก้ไว้ใน history → ย้อนได้)
 *   PATCH { id, action }        → archive (ลงถังขยะ) · restore (กู้คืน) · revert {index} (ย้อนไปค่าในประวัติ) · move {dir:-1|1}
 *   DELETE ?id=                 → ลบถาวร (เฉพาะงานที่อยู่ในถังขยะ)
 * ทุกการแก้ลง audit (changes: auditDiff) · กติกา lib/ai-connect-jobs · เอกสาร docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAudit } from "@/lib/audit";
import { browserPerson, myAiConnectState } from "@/lib/ai-connect-server";
import { JOB_COLS, loadDraftSetup, loadJobs, rowToJob } from "@/lib/ai-connect-jobs-server";
import { MAX_HISTORY, MAX_JOBS, jobSnapshot, normalizeJobInput, type AiJob, type JobInput } from "@/lib/ai-connect-jobs";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Me = { id: string; name: string; role: string };
type HistoryEntry = { at: string; by: string; value: JobInput };

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** ผู้แก้ต้องล็อกอิน + มีสิทธิ์ ai_connect.manage */
async function manager(request: NextRequest): Promise<{ me: Me } | { res: NextResponse }> {
  const me = await browserPerson(request);
  if (!me) return { res: fail("ต้องเข้าสู่ระบบ", 401) };
  const st = await myAiConnectState(me.id);
  if (!st.canManage) return { res: fail("ต้องเป็นผู้ดูแลการเชื่อมต่อ Claude (ai_connect.manage) ถึงแก้งานได้", 403) };
  return { me };
}

/** ค่าสำหรับ audit แบบแบน (เทียบได้ทีละช่อง) */
const flat = (j: JobInput) => ({
  name: j.name, description: j.description, shortcuts: j.shortcuts.join(", "), overwrite: j.overwrite, theme: j.theme_id ?? "",
  ...Object.fromEntries(Object.entries(j.fields).map(([k, v]) => [`field:${k}`, v])),
  overrides: j.overrides.map((o) => `${o.kind}:${o.target_name || o.target_id}(${Object.entries(o.fields).map(([k, v]) => `${k}=${v}`).join(",")})`).join(" | "),
});

async function loadOne(id: string): Promise<{ job: AiJob; history: HistoryEntry[] } | null> {
  const { data } = await supabaseAdmin().from("erp_ai_connect_jobs").select(`${JOB_COLS}, history`).eq("id", id).maybeSingle();
  if (!data) return null;
  const r = data as Record<string, unknown>;
  return { job: rowToJob(r), history: Array.isArray(r.history) ? (r.history as HistoryEntry[]) : [] };
}

const inputOf = (j: AiJob): JobInput => jobSnapshot(j);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const me = await browserPerson(request);
  if (!me) return fail("ต้องเข้าสู่ระบบ", 401);
  const admin = supabaseAdmin();
  const hid = new URL(request.url).searchParams.get("history");
  if (hid) {
    if (!UUID.test(hid)) return fail("id ไม่ถูกต้อง");
    const one = await loadOne(hid);
    if (!one) return fail("ไม่พบงานนี้", 404);
    return NextResponse.json({ data: { history: one.history }, error: null });
  }
  try {
    const [jobs, setup, st, { data: brands }, { data: rules }] = await Promise.all([
      loadJobs(admin, { archived: true }), loadDraftSetup(admin), myAiConnectState(me.id),
      admin.from("brands").select("id, name").order("name").limit(500),
      admin.from("erp_ai_product_rules").select("id, name, is_active").order("sort_order", { ascending: true }).limit(200),
    ]);
    return NextResponse.json({
      data: {
        jobs,
        themes: setup.templates.filter((t) => !t.archived).map((t) => ({ id: t.id, name: t.name, headings: t.headings })),
        brands: brands ?? [],
        rules: ((rules ?? []) as { id: string; name: string; is_active: boolean | null }[]).filter((r) => r.is_active !== false).map((r) => ({ id: r.id, name: r.name })),
        canManage: st.canManage,
      },
      error: null,
    });
  } catch (e) {
    console.error("[ai-connect/jobs] GET", e);
    return fail("โหลดงานไม่สำเร็จ ลองใหม่", 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const g = await manager(request); if ("res" in g) return g.res;
  let body: { job?: unknown };
  try { body = await request.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง"); }
  const n = normalizeJobInput(body.job);
  if (!n.ok) return fail(n.error);
  const admin = supabaseAdmin();
  const { count } = await admin.from("erp_ai_connect_jobs").select("id", { count: "exact", head: true }).is("archived_at", null);
  if ((count ?? 0) >= MAX_JOBS) return fail(`มีงานได้ไม่เกิน ${MAX_JOBS} งาน — ลบงานที่ไม่ใช้ก่อน`);
  const { data: last } = await admin.from("erp_ai_connect_jobs").select("sort_order").order("sort_order", { ascending: false }).limit(1);
  const sort = (((last ?? []) as { sort_order: number }[])[0]?.sort_order ?? 0) + 1;
  const { data, error } = await admin.from("erp_ai_connect_jobs")
    .insert({ ...n.job, sort_order: sort, updated_by: g.me.id, updated_by_name: g.me.name }).select(JOB_COLS).single();
  if (error || !data) return fail("สร้างงานไม่สำเร็จ ลองใหม่", 500);
  const job = rowToJob(data as Record<string, unknown>);
  await writeAudit(admin, {
    action: "ai_connect.job_create", entityType: "erp_ai_connect_jobs", entityId: job.id, actorId: g.me.id, actorName: g.me.name,
    metadata: { name: job.name, changes: auditDiff({}, flat(n.job)) },
  });
  return NextResponse.json({ data: job, error: null });
}

/** บันทึกค่าใหม่ + เก็บค่าก่อนแก้ลงประวัติ (ใช้ทั้งแก้ปกติและย้อนกลับ) */
async function saveWithHistory(me: Me, id: string, next: JobInput, action: string): Promise<NextResponse> {
  const one = await loadOne(id);
  if (!one) return fail("ไม่พบงานนี้", 404);
  const before = inputOf(one.job);
  if (JSON.stringify(flat(before)) === JSON.stringify(flat(next))) return NextResponse.json({ data: one.job, error: null });
  const history = [{ at: new Date().toISOString(), by: one.job.updated_by_name ?? "", value: before }, ...one.history].slice(0, MAX_HISTORY);
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_ai_connect_jobs")
    .update({ ...next, history, updated_at: new Date().toISOString(), updated_by: me.id, updated_by_name: me.name })
    .eq("id", id).select(JOB_COLS).single();
  if (error || !data) return fail("บันทึกไม่สำเร็จ ลองใหม่", 500);
  await writeAudit(admin, {
    action, entityType: "erp_ai_connect_jobs", entityId: id, actorId: me.id, actorName: me.name,
    metadata: { name: next.name, changes: auditDiff(flat(before), flat(next)) },
  });
  return NextResponse.json({ data: rowToJob(data as Record<string, unknown>), error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const g = await manager(request); if ("res" in g) return g.res;
  let body: { id?: string; job?: unknown };
  try { body = await request.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง"); }
  if (!body.id || !UUID.test(body.id)) return fail("id ไม่ถูกต้อง");
  const n = normalizeJobInput(body.job);
  if (!n.ok) return fail(n.error);
  return saveWithHistory(g.me, body.id, n.job, "ai_connect.job_update");
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const g = await manager(request); if ("res" in g) return g.res;
  let body: { id?: string; action?: string; index?: number; dir?: number };
  try { body = await request.json(); } catch { return fail("ข้อมูลไม่ถูกต้อง"); }
  if (!body.id || !UUID.test(body.id)) return fail("id ไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const one = await loadOne(body.id);
  if (!one) return fail("ไม่พบงานนี้", 404);

  if (body.action === "revert") {
    const h = one.history[Number(body.index)];
    if (!h) return fail("ไม่พบค่าที่จะย้อนไป");
    const n = normalizeJobInput(h.value);
    if (!n.ok) return fail(n.error);
    return saveWithHistory(g.me, body.id, n.job, "ai_connect.job_revert");
  }
  if (body.action === "archive" || body.action === "restore") {
    const archived = body.action === "archive";
    const { error } = await admin.from("erp_ai_connect_jobs")
      .update({ archived_at: archived ? new Date().toISOString() : null, archived_by: archived ? g.me.id : null }).eq("id", body.id);
    if (error) return fail("ทำรายการไม่สำเร็จ ลองใหม่", 500);
    await writeAudit(admin, {
      action: archived ? "ai_connect.job_archive" : "ai_connect.job_restore", entityType: "erp_ai_connect_jobs", entityId: body.id,
      actorId: g.me.id, actorName: g.me.name,
      metadata: { name: one.job.name, changes: auditDiff({ archived: !!one.job.archived_at }, { archived }) },
    });
    return NextResponse.json({ data: { ok: true }, error: null });
  }
  if (body.action === "move") {
    const live = await loadJobs(admin);
    const i = live.findIndex((j) => j.id === body.id);
    const k = i + (body.dir === -1 ? -1 : 1);
    if (i < 0 || k < 0 || k >= live.length) return NextResponse.json({ data: { ok: true }, error: null });
    const order = live.map((j) => j.id);
    [order[i], order[k]] = [order[k], order[i]];
    await Promise.all(order.map((id, idx) => admin.from("erp_ai_connect_jobs").update({ sort_order: idx + 1 }).eq("id", id)));
    await writeAudit(admin, {
      action: "ai_connect.job_move", entityType: "erp_ai_connect_jobs", entityId: body.id, actorId: g.me.id, actorName: g.me.name,
      metadata: { name: one.job.name, changes: auditDiff({ position: i + 1 }, { position: k + 1 }) },
    });
    return NextResponse.json({ data: { ok: true }, error: null });
  }
  return fail("ไม่รู้จักคำสั่งนี้");
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const g = await manager(request); if ("res" in g) return g.res;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return fail("id ไม่ถูกต้อง");
  const one = await loadOne(id);
  if (!one) return fail("ไม่พบงานนี้", 404);
  if (!one.job.archived_at) return fail("ย้ายลงถังขยะก่อน แล้วค่อยลบถาวร");
  const admin = supabaseAdmin();
  const { error } = await admin.from("erp_ai_connect_jobs").delete().eq("id", id);
  if (error) return fail("ลบไม่สำเร็จ ลองใหม่", 500);
  await writeAudit(admin, {
    action: "ai_connect.job_delete", entityType: "erp_ai_connect_jobs", entityId: id, actorId: g.me.id, actorName: g.me.name,
    metadata: { name: one.job.name, changes: auditDiff(flat(inputOf(one.job)), {}) },
  });
  return NextResponse.json({ data: { deleted: true }, error: null });
}
