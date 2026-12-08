/**
 * /api/reconcile/colors — สีของ 4 สถานะในหน้าตรวจตามสเตทเมนต์ ต่อผู้ใช้ (⚙ · ตาราง reconcile_status_colors)
 *   GET → { colors: { matched, amount_mismatch, missing_in_system, missing_in_statement } } (ไม่ได้ตั้ง = สีเริ่มต้น)
 *   PUT { colors: {...} } → บันทึกของตัวเอง · PUT { reset: true } → กลับสีเริ่มต้น (ลบค่าของตัวเอง)
 * สิทธิ์ cashflow.view (ค่าส่วนตัว) · audit ทุกครั้ง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { DEFAULT_STATUS_COLORS, RECON_STATUSES, isHexColor, type ReconStatus } from "@/lib/reconcile";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function mine(request: Request) {
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  return user?.id ?? null;
}
async function load(userId: string): Promise<Record<ReconStatus, string>> {
  const { data } = await supabaseAdmin().from("reconcile_status_colors").select("status, color").eq("user_id", userId);
  const out = { ...DEFAULT_STATUS_COLORS };
  for (const r of data ?? []) if ((RECON_STATUSES as string[]).includes(String(r.status)) && isHexColor(r.color)) out[r.status as ReconStatus] = String(r.color);
  return out;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const uid = await mine(request);
  return NextResponse.json({ colors: uid ? await load(uid) : DEFAULT_STATUS_COLORS, error: null });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const uid = await mine(request);
  if (!uid) return NextResponse.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });
  let body: { colors?: Record<string, unknown>; reset?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await load(uid);
  if (body.reset === true) {
    const { error } = await admin.from("reconcile_status_colors").delete().eq("user_id", uid);
    if (error) return NextResponse.json({ error: "รีเซ็ตสีไม่สำเร็จ" }, { status: 500 });
  } else {
    const rows = RECON_STATUSES.filter((s) => isHexColor(body.colors?.[s])).map((s) => ({ user_id: uid, status: s, color: String(body.colors![s]).toUpperCase(), updated_at: new Date().toISOString() }));
    if (!rows.length) return NextResponse.json({ error: "ไม่มีสีที่ถูกต้อง" }, { status: 400 });
    const { error } = await admin.from("reconcile_status_colors").upsert(rows, { onConflict: "user_id,status" });
    if (error) return NextResponse.json({ error: "บันทึกสีไม่สำเร็จ" }, { status: 500 });
  }
  const after = await load(uid);
  await writeAuditFor(request, admin, { action: "reconcile.status_colors", entityType: "reconcile_status_colors", entityId: uid, metadata: { reset: body.reset === true, changes: auditDiff(before, after) } });
  return NextResponse.json({ colors: after, error: null });
}
