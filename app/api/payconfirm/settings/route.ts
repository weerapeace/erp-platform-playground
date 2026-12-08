/**
 * /api/payconfirm/settings — ค่าตั้ง PayConfirm (china_app_settings skey payconfirm_settings · ไม่มีตารางใหม่)
 *   GET → { autoCut } · PATCH { autoCut } (cashflow.manage · audit ก่อน/หลัง)
 *   autoCut = ตัดเองเมื่อตรงชัด (ยอด + ชื่อ + ใบเดียว) · เริ่มต้นปิด = ทุกใบถามก่อน (เจ้าของเลือก 2026-12-08)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { cleanPayConfirmSettings, PAYCONFIRM_SETTINGS_KEY } from "@/lib/payconfirm";
import { loadPayConfirmSettings } from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  return NextResponse.json({ data: await loadPayConfirmSettings(supabaseAdmin()), error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadPayConfirmSettings(admin);
  const after = cleanPayConfirmSettings({ ...before, ...body });
  const { error } = await admin.from("china_app_settings")
    .upsert({ skey: PAYCONFIRM_SETTINGS_KEY, sval: after, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, { action: "payconfirm.settings_update", entityType: "payconfirm_settings", entityId: null, metadata: { before, after, changes: auditDiff(before, after) } });
  return NextResponse.json({ data: after, error: null });
}
