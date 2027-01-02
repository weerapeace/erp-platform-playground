/**
 * ข้ามข้อความพร้อมของงาน (เจ้าของเลือก 2026-12-14 ข้อ 3 + 6)
 *
 * POST /api/creative-tasks/[id]/readiness-skips  body { key, on } หรือ { keys: [], on } (หลายข้อทีเดียว)
 *   key = ข้อความพร้อมชุด ① หรือ "shop:<ร้าน>" = ชุด ② ร้านนี้ไม่ต้องอัปเดต (เฉพาะงานนี้ · lib/task-listing-check)
 *   on=true  = ข้ามข้อนี้ (นับว่าผ่าน · ข้ามซ้ำ = ไม่ทำอะไร)
 *   on=false = ยกเลิกข้าม (ใส่ deleted_at · ลบแบบเก็บไว้)
 * สิทธิ์ tasks.edit · ลงประวัติทุกครั้ง (changes: auditDiff) · ตัวโหลดความพร้อม (lib/task-readiness-server) อ่านตารางนี้
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAuditMany } from "@/lib/audit";
import { READINESS_DEFS } from "@/lib/task-readiness";
import { LISTING_SHOPS, SHOP_LABEL, shopWaiveKey } from "@/lib/task-listing-check";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;
const LABELS = new Map<string, string>([...READINESS_DEFS.map((d) => [d.key, d.label] as [string, string]), ...LISTING_SHOPS.map((s) => [shopWaiveKey(s), `ร้าน ${SHOP_LABEL[s]} (ไม่ต้องอัปเดตในงานนี้)`] as [string, string])]);

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "รหัสงานไม่ถูกต้อง" }, { status: 400 });
  let body: { key?: unknown; keys?: unknown; on?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const keys = [...new Set((Array.isArray(body.keys) ? body.keys : [body.key]).map((k) => String(k ?? "")))];
  if (!keys.length || keys.some((k) => !LABELS.has(k))) return NextResponse.json({ error: "ไม่รู้จักข้อนี้" }, { status: 400 });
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
  const { data: liveRows, error: liveErr } = await admin.from("erp_task_readiness_skips").select("id, item_key").eq("task_id", id).in("item_key", keys).is("deleted_at", null);
  if (liveErr) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const live = (liveRows ?? []) as { id: string; item_key: string }[];
  // เฉพาะข้อที่เปลี่ยนจริง (ข้ามซ้ำ / ยกเลิกซ้ำ = ไม่ทำอะไร)
  const changed = on ? keys.filter((k) => !live.some((l) => l.item_key === k)) : live.map((l) => l.item_key);
  if (!changed.length) return NextResponse.json({ ok: true, unchanged: true, changed: [] });

  if (on) {
    const { error } = await admin.from("erp_task_readiness_skips").insert(changed.map((k) => ({ task_id: id, item_key: k, skipped_by: user?.id ?? null, skipped_by_name: name })));
    if (error) return NextResponse.json({ error: "ข้ามไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  } else {
    const { error } = await admin.from("erp_task_readiness_skips").update({ deleted_at: new Date().toISOString(), deleted_by: user?.id ?? null }).in("id", live.map((l) => l.id));
    if (error) return NextResponse.json({ error: "ยกเลิกข้ามไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  const t = task as { task_no: string | null; title: string | null };
  await writeAuditMany(admin, changed.map((key) => {
    const label = LABELS.get(key) ?? key;
    return {
      action: on ? "readiness_skip" : "readiness_unskip", entityType: "erp_creative_tasks", entityId: id,
      actorId: user?.id ?? null, actorName: name,
      metadata: { item_key: key, item_label: label, task_no: t.task_no, title: t.title,
        changes: auditDiff({ [`ข้าม: ${label}`]: on ? "ไม่ข้าม" : "ข้าม" }, { [`ข้าม: ${label}`]: on ? "ข้าม" : "ไม่ข้าม" }) },
    };
  }));
  return NextResponse.json({ ok: true, by: name, changed });
}
