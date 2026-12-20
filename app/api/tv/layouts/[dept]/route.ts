/**
 * /api/tv/layouts/[dept] — layout จอทีวีของแผนก (สิทธิ์ tv.manage) · หน้า /admin/tv/editor
 *   GET  → ร่าง + ที่เผยแพร่ + เวอร์ชันเก่า 20 รุ่น
 *   PUT  { layout }  → บันทึกร่าง (ทับกัน/ล้นจอ = ไม่ยอม · ตัวหนังสือเล็ก = เตือนอย่างเดียว)
 *   POST { action:"publish", note? }            → เผยแพร่ร่าง (ทีวีเห็นภายใน ~1 นาที) + เก็บเวอร์ชัน
 *        { action:"rollback", version }         → เอาเวอร์ชันเก่ามาเผยแพร่ (เป็นเวอร์ชันใหม่ · ย้อนกลับซ้ำได้)
 *        { action:"copy_from", from }           → คัดลอก layout ของจออื่นมาเป็นร่าง
 *        { action:"discard" }                   → ทิ้งร่าง กลับไปเท่าที่เผยแพร่
 *   ทุกการแก้ลง audit (entity tv_layout)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { deptByKey } from "@/lib/dept-status";
import { cleanLayout, layoutProblems, type TvLayout } from "@/lib/tv-dashboard";
import { loadLayoutRows, tvSourcePages } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ dept: string }> };
const bad = (error: string, status = 400, extra?: Record<string, unknown>) => NextResponse.json({ error, ...extra }, { status });
const summary = (l: TvLayout | null | undefined) => {
  const pages = l?.pages ?? [];
  const head = pages.length > 1 ? `${pages.length} หน้า (${pages.map((p) => `${p.name} ${p.seconds}วิ`).join(", ")})${l?.rotate === false ? " ค้างหน้า 1" : ""} · ` : "";
  return (head + (l?.widgets ?? []).map((w) => `${pages.length > 1 ? `[${(w.pg ?? 0) + 1}]` : ""}${w.title || w.type} ${w.w}×${w.h}@${w.x},${w.y}`).join(" · ")).slice(0, 400);
};

async function current(dept: string) {
  const rows = await loadLayoutRows(supabaseAdmin());
  return rows.get(dept) ?? null;
}

export async function GET(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const { dept } = await params;
  if (!deptByKey(dept)) return bad("ไม่รู้จักแผนกนี้", 404);
  const admin = supabaseAdmin();
  const [row, vers, sourcePages] = await Promise.all([
    current(dept),
    admin.from("erp_tv_layout_versions").select("id, version, layout, published_by, published_at, note").eq("dept_key", dept).order("version", { ascending: false }).limit(20),
    tvSourcePages().catch(() => []),   // หน้าจากทุกแผนก → ช่อง "ใช้ข้อมูลจากหน้า" (แบบ A 2026-12-20)
  ]);
  return NextResponse.json({
    draft: row?.draft ?? null, published: row?.published ?? null, version: row?.version ?? 0,
    published_at: row?.published_at ?? null, published_by: row?.published_by ?? null, updated_at: row?.updated_at ?? null, updated_by: row?.updated_by ?? null,
    versions: (vers.data ?? []).map((v) => ({ ...v, layout: cleanLayout(v.layout) })),
    sourcePages,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const { dept } = await params;
  if (!deptByKey(dept)) return bad("ไม่รู้จักแผนกนี้", 404);
  const body = await request.json().catch(() => null) as { layout?: unknown } | null;
  const layout = cleanLayout(body?.layout);
  const problems = layoutProblems(layout);
  const blocking = problems.filter((p) => p.blocking);
  if (blocking.length) return bad(`บันทึกไม่ได้: ${blocking.map((p) => p.msg).join(" · ")}`, 400, { problems });
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const before = await current(dept);
  const now = new Date().toISOString();
  const { error } = await admin.from("erp_tv_layouts").upsert({ dept_key: dept, draft: layout, updated_at: now, updated_by: actor.name }, { onConflict: "dept_key" });
  if (error) return bad("บันทึกร่างไม่สำเร็จ กรุณาลองใหม่", 500);
  await writeAudit(admin, {
    action: "update", entityType: "tv_layout", actorId: actor.id, actorName: actor.name,
    metadata: { label: `จอทีวี ${deptByKey(dept)!.label} (ร่าง)`, dept, changes: [{ field: "draft", old: summary(before?.draft), new: summary(layout) }] },
  });
  return NextResponse.json({ draft: layout, problems, updated_at: now });
}

export async function POST(request: NextRequest, { params }: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, "tv.manage"); if (denied) return denied;
  const { dept } = await params;
  const def = deptByKey(dept);
  if (!def) return bad("ไม่รู้จักแผนกนี้", 404);
  const body = await request.json().catch(() => null) as { action?: string; version?: number; from?: string; note?: string } | null;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const before = await current(dept);
  const now = new Date().toISOString();
  const audit = (action: string, meta: Record<string, unknown>) =>
    writeAudit(admin, { action, entityType: "tv_layout", actorId: actor.id, actorName: actor.name, metadata: { label: `จอทีวี ${def.label}`, dept, ...meta } });

  const publish = async (layout: TvLayout, note: string | null) => {
    const blocking = layoutProblems(layout).filter((p) => p.blocking);
    if (blocking.length) return bad(`เผยแพร่ไม่ได้: ${blocking.map((p) => p.msg).join(" · ")}`);
    const version = (before?.version ?? 0) + 1;
    const { error } = await admin.from("erp_tv_layouts").upsert({
      dept_key: dept, draft: layout, published: layout, version, published_at: now, published_by: actor.name, updated_at: now, updated_by: actor.name,
    }, { onConflict: "dept_key" });
    if (error) return bad("เผยแพร่ไม่สำเร็จ กรุณาลองใหม่", 500);
    await admin.from("erp_tv_layout_versions").insert({ dept_key: dept, version, layout, published_by: actor.name, note: note?.slice(0, 200) ?? null });
    await audit("publish", { version, note, changes: [{ field: "published", old: summary(before?.published), new: summary(layout) }] });
    return NextResponse.json({ ok: true, version, published: layout });
  };

  switch (body?.action) {
    case "publish": {
      if (!before) return bad("ยังไม่มีร่างให้เผยแพร่ — กดบันทึกร่างก่อน");
      return publish(before.draft, body.note ?? null);
    }
    case "rollback": {
      const { data } = await admin.from("erp_tv_layout_versions").select("layout, version").eq("dept_key", dept).eq("version", Number(body.version)).maybeSingle();
      if (!data) return bad("ไม่พบเวอร์ชันนี้", 404);
      return publish(cleanLayout(data.layout), `ย้อนกลับไปเวอร์ชัน ${data.version}`);
    }
    case "copy_from": {
      const from = String(body.from ?? "");
      if (!deptByKey(from) || from === dept) return bad("เลือกจอต้นทางไม่ถูกต้อง");
      const src = (await loadLayoutRows(admin)).get(from);
      const layout = src?.published ?? src?.draft;
      if (!layout?.widgets.length) return bad("จอต้นทางยังไม่มี layout");
      const copy = cleanLayout({ ...layout, widgets: layout.widgets.map((w) => ({ ...w, id: undefined })) });
      await admin.from("erp_tv_layouts").upsert({ dept_key: dept, draft: copy, updated_at: now, updated_by: actor.name }, { onConflict: "dept_key" });
      await audit("copy", { from, changes: [{ field: "draft", old: summary(before?.draft), new: summary(copy) }] });
      return NextResponse.json({ draft: copy, previousDraft: before?.draft ?? null });
    }
    case "discard": {
      const back = before?.published ?? { widgets: [] };
      await admin.from("erp_tv_layouts").upsert({ dept_key: dept, draft: back, updated_at: now, updated_by: actor.name }, { onConflict: "dept_key" });
      await audit("discard", { changes: [{ field: "draft", old: summary(before?.draft), new: summary(back) }] });
      return NextResponse.json({ draft: back, previousDraft: before?.draft ?? null });
    }
    default: return bad("คำสั่งไม่ถูกต้อง");
  }
}
