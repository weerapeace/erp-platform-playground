/**
 * ข้ามข้อความพร้อมของงาน (เจ้าของเลือก 2026-12-14 ข้อ 3 + 6)
 *
 * POST /api/creative-tasks/[id]/readiness-skips  body { key, on }
 *   on=true  = ข้ามข้อนี้ (นับว่าผ่าน · ข้ามซ้ำ = ไม่ทำอะไร)
 *   on=false = ยกเลิกข้าม (ใส่ deleted_at · ลบแบบเก็บไว้)
 * สิทธิ์ tasks.edit · ลงประวัติทุกครั้ง (changes: auditDiff) · ตัวโหลดความพร้อม (lib/task-readiness-server) อ่านตารางนี้
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { READINESS_DEFS } from "@/lib/task-readiness";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;
const KEYS = new Set<string>(READINESS_DEFS.map((d) => d.key));

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "รหัสงานไม่ถูกต้อง" }, { status: 400 });
  let body: { key?: unknown; on?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const key = String(body.key ?? "");
  if (!KEYS.has(key)) return NextResponse.json({ error: "ไม่รู้จักข้อนี้" }, { status: 400 });
  const on = body.on === true;

  const admin = supabaseAdmin();
  const { data: task } = await admin.from("erp_creative_tasks").select("id, task_no, title").eq("id", id).maybeSingle();
  if (!task) return NextResponse.json({ error: "ไม่พบงาน" }, { status: 404 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let name: string | null = user?.email ?? null;
  if (user?.id) {
    const { data: prof } = await admin.from("user_profiles").select("display_name").eq("id", user.id).maybeSingle();
    name = (prof as { display_name?: string | null } | null)?.display_name || name;
  }
  const label = READINESS_DEFS.find((d) => d.key === key)?.label ?? key;
  const { data: live } = await admin.from("erp_task_readiness_skips").select("id").eq("task_id", id).eq("item_key", key).is("deleted_at", null).maybeSingle();

  if (on) {
    if (live) return NextResponse.json({ ok: true, unchanged: true });
    const { error } = await admin.from("erp_task_readiness_skips").insert({ task_id: id, item_key: key, skipped_by: user?.id ?? null, skipped_by_name: name });
    if (error) return NextResponse.json({ error: "ข้ามไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  } else {
    if (!live) return NextResponse.json({ ok: true, unchanged: true });
    const { error } = await admin.from("erp_task_readiness_skips").update({ deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null }).eq("id", (live as { id: string }).id);
    if (error) return NextResponse.json({ error: "ยกเลิกข้ามไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  const t = task as { task_no: string | null; title: string | null };
  await writeAudit(admin, {
    action: on ? "readiness_skip" : "readiness_unskip", entityType: "erp_creative_tasks", entityId: id,
    actorId: user?.id ?? null, actorName: name,
    metadata: { item_key: key, item_label: label, task_no: t.task_no, title: t.title,
      changes: auditDiff({ [`ข้าม: ${label}`]: on ? "ไม่ข้าม" : "ข้าม" }, { [`ข้าม: ${label}`]: on ? "ข้าม" : "ไม่ข้าม" }) },
  });
  return NextResponse.json({ ok: true, by: name });
}
