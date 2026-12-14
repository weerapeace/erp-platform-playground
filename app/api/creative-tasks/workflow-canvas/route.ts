/**
 * 🎨 ค่าจัดวางแคนวาส Workflow — /api/creative-tasks/workflow-canvas (กติกา lib/workflow-canvas · หน้าจอ components/workflow-canvas)
 *   GET ?flow=task|post|pt|prod → { data: { layout, canEdit } }
 *   PUT { flow, layout }   → บันทึก (แอดมิน admin.users) + ประวัติ (changes) → ตอบ before ไว้ย้อนกลับ
 *   ui_config key = workflow_canvas_<flow> · ดูตามสิทธิ์ของเส้นทางนั้น (งาน/โพสต์ tasks.view · Pattern pattern.view)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { cleanWfLayout, type WfLayout } from "@/lib/workflow-canvas";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const FLOWS = { task: "tasks.view", post: "tasks.view", pt: "pattern.view", album: "assets.view", prod: "products.view" } as const;   // prod = เส้นทางงานฝ่ายผลิต (ป๊อปแดชบอร์ดผลิต · สิทธิ์เดียวกับ /api/flow-map/health)
type F = keyof typeof FLOWS;
const isF = (v: unknown): v is F => typeof v === "string" && v in FLOWS;
const keyOf = (f: F) => `workflow_canvas_${f}`;
const EDIT = "admin.users";

async function load(admin: ReturnType<typeof supabaseAdmin>, f: F): Promise<WfLayout> {
  const { data, error } = await admin.from("ui_config").select("value").eq("key", keyOf(f)).maybeSingle();
  if (error) throw new Error(error.message);
  return cleanWfLayout(data?.value);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const f = request.nextUrl.searchParams.get("flow");
  if (!isF(f)) return NextResponse.json({ error: "เส้นทางไม่ถูกต้อง" }, { status: 400 });
  const denied = await guardApi(request, FLOWS[f]); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const [layout, canEdit] = await Promise.all([load(admin, f), guardApi(request, EDIT).then((d) => d === null)]);
    return NextResponse.json({ data: { layout, canEdit } });
  } catch (e) {
    console.error("[workflow-canvas GET]", e);
    return NextResponse.json({ data: null, error: "โหลดค่าจัดวางไม่สำเร็จ" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  let body: { flow?: unknown; layout?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (!isF(body.flow)) return NextResponse.json({ error: "เส้นทางไม่ถูกต้อง" }, { status: 400 });
  const f = body.flow;
  const admin = supabaseAdmin();
  try {
    const before = await load(admin, f);
    const next = cleanWfLayout(body.layout);
    const { error } = await admin.from("ui_config").upsert({ key: keyOf(f), value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (error) throw new Error(error.message);
    await writeAuditFor(request, admin, {
      action: "setting_change", entityType: "ui_config", entityId: null,
      metadata: { key: keyOf(f), label: "แคนวาส Workflow", changes: auditDiff(before as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>) },
    });
    return NextResponse.json({ data: { layout: next, before } });
  } catch (e) {
    console.error("[workflow-canvas PUT]", e);
    return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
