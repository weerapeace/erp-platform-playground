/**
 * 📤 ค่าตั้ง "ส่งงาน → อนุมัติ / ขอแก้" — /api/creative-tasks/review-flow (กติกา lib/task-review-flow · การ์ด lib/task-review-card-server)
 *   GET  → { data: { flow, canEdit, channel: ชื่อห้อง Discord | null, bot: บอทพร้อมไหม, waiting: งานรอตรวจตอนนี้ } }
 *   PUT  { flow } → บันทึก (แอดมิน) + ประวัติ (changes) → ตอบค่าเดิมไว้ให้ปุ่มย้อนกลับ
 *   POST { action: "test" } → ส่งการ์ดตัวอย่างไป Discord (แอดมิน)
 *   หน้าจอ = components/task-workflow/review-flow-card.tsx (ป๊อป ตั้งค่า Workflow กดกล่อง "รอตรวจ")
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { discordReady } from "@/lib/discord";
import { cleanReviewFlow, REVIEW_STATUS, TASK_REVIEW_FLOW_KEY } from "@/lib/task-review-flow";
import { loadReviewFlow, reviewChannel, sendTestReviewCard } from "@/lib/task-review-card-server";

export const dynamic = "force-dynamic";
const VIEW = "tasks.view", EDIT = "admin.users";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, VIEW); if (denied) return denied;
  try {
    const admin = supabaseAdmin();
    const [flow, ch, canEdit, waiting] = await Promise.all([
      loadReviewFlow(admin), reviewChannel(admin).catch(() => null), guardApi(request, EDIT).then((d) => d === null),
      admin.from("erp_creative_tasks").select("id", { count: "exact", head: true }).eq("status", REVIEW_STATUS).not("is_active", "is", false),
    ]);
    return NextResponse.json({ data: { flow, canEdit, channel: ch?.name ?? (ch ? "" : null), bot: discordReady().bot, waiting: waiting.count ?? 0 } });
  } catch (e) {
    console.error("[review-flow GET]", e);
    return NextResponse.json({ data: null, error: "โหลดค่าตั้งไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  let body: { flow?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadReviewFlow(admin);
  const next = cleanReviewFlow(body.flow);
  const { error } = await admin.from("ui_config").upsert({ key: TASK_REVIEW_FLOW_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) { console.error("[review-flow PUT]", error); return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 }); }
  await writeAuditFor(request, admin, {
    action: "setting_change", entityType: "ui_config", entityId: null,
    metadata: { key: TASK_REVIEW_FLOW_KEY, label: "ส่งงาน → อนุมัติ", changes: auditDiff(before as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>) },
  });
  return NextResponse.json({ data: { flow: next, before } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, EDIT); if (denied) return denied;
  let body: { action?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (body.action !== "test") return NextResponse.json({ error: "ไม่รู้จักคำสั่ง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let by: string | null = null;
  if (user) { const { data: p } = await admin.from("user_profiles").select("display_name, email").eq("id", user.id).maybeSingle(); by = String(p?.display_name || (p?.email ?? user.email ?? "").split("@")[0] || "") || null; }
  const r = await sendTestReviewCard(admin, by);
  return NextResponse.json({ data: r });
}
