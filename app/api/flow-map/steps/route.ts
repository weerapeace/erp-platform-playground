/**
 * ➡️ /api/flow-map/steps — กฎแจ้งเตือนของ "เส้นทางงาน" (แดชบอร์ดผลิต) ในกระดานกลาง erp_canvas_sketches (flow_map_canvas/steps)
 * GET → { scene, rev, can_edit, runs: { [ruleId]: { n, last } } }   สิทธิ์ดู products.view (เท่าคนดูแผนผัง/แดชบอร์ดผลิต)
 * PUT { scene, base_rev } → เซฟทั้งก้อนแบบเช็กเวอร์ชัน (rev ไม่ตรง = { conflict, scene, rev } ไม่ทับ)   สิทธิ์ admin.users เท่านั้น
 *     audit flow_steps.update + changes (สรุปเพิ่ม/ลบ/แก้/ย้อนของกฎ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { cleanFlowSteps, flowStepsDiff } from "@/lib/flow-steps";
import { loadFlowSteps, saveFlowSteps, ruleRuns } from "@/lib/flow-steps-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const VIEW = "products.view", EDIT = "admin.users";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW); if (denied) return denied;
  const canEdit = (await guardApi(request, EDIT)) === null;
  const admin = supabaseAdmin();
  try {
    const [v, runs] = await Promise.all([loadFlowSteps(admin), ruleRuns(admin).catch(() => ({}))]);
    return NextResponse.json({ data: { scene: v.scene, rev: v.rev, can_edit: canEdit, runs }, error: null });
  } catch (e) {
    console.error("[flow-map/steps GET]", e);
    return NextResponse.json({ data: null, error: "โหลดกฎเส้นทางงานไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  if ((Number(request.headers.get("content-length")) || 0) > 1_000_000) return NextResponse.json({ error: "ข้อมูลใหญ่เกิน" }, { status: 400 });
  let body: { scene?: unknown; base_rev?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const cur = await loadFlowSteps(admin).catch(() => null);
  if (!cur) return NextResponse.json({ error: "อ่านข้อมูลเดิมไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const next = cleanFlowSteps(body.scene);
  const baseRev = Number.isFinite(Number(body.base_rev)) ? Number(body.base_rev) : 0;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await saveFlowSteps(admin, next, baseRev, user?.id ?? null);
  if (!r.ok) return NextResponse.json({ conflict: true, rev: r.rev, scene: r.scene, error: null });
  await writeAuditFor(request, admin, {
    action: "flow_steps.update", entityType: "flow_steps", entityId: null,
    metadata: { rev: r.rev, changes: flowStepsDiff(cur.scene, next), rules: next.rules.length },
  });
  return NextResponse.json({ ok: true, rev: r.rev, scene: next, error: null });
}
