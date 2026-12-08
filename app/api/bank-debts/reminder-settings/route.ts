/**
 * ค่าตั้ง "เตือนวันจ่ายหนี้" ทั้งบริษัท (สเปก 7.5 · การ์ด "ตั้งค่าการเตือน" หน้า /bank-debts)
 *   GET              → ค่าปัจจุบัน + ข้อมูลช่องทาง (loan_contracts.view)
 *   PATCH {…บางช่อง} → บันทึก (loan_contracts.edit · audit debt_reminder.settings_update พร้อม changes: auditDiff)
 * เก็บที่ china_app_settings skey "debt_reminder_settings" (ที่เก็บค่าตั้งกลาง key/value) — ไม่มีตารางใหม่
 * cron /api/cron/debt-due อ่านค่าชุดนี้ทุกเช้า
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { DEBT_REMINDER_SETTINGS_KEY, cleanDebtReminderSettings } from "@/lib/debt-reminders";
import { loadLineConfig } from "@/lib/line-send";
import { lineEventEnabled } from "@/lib/line-registry";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Admin = ReturnType<typeof supabaseAdmin>;

async function read(admin: Admin) {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", DEBT_REMINDER_SETTINGS_KEY).maybeSingle();
  return cleanDebtReminderSettings((data as { sval?: unknown } | null)?.sval);
}

/** LINE พร้อมส่งไหม — บอกผู้ใช้ตามจริง (มีโทเคนบอท · กลุ่มหลักเปิดเหตุการณ์หนี้ไหม) */
async function lineInfo(admin: Admin) {
  try {
    const cfg = await loadLineConfig(admin);
    return { hasBot: !!cfg.token, groupEnabled: !!(cfg.token && cfg.group_id && lineEventEnabled(cfg.disabled_events, "debt_due")) };
  } catch { return { hasBot: false, groupEnabled: false }; }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_contracts.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [data, line] = await Promise.all([read(admin), lineInfo(admin)]);
  return NextResponse.json({ data, line, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "loan_contracts.edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await read(admin);
  const after = cleanDebtReminderSettings({ ...before, ...body });
  const { error } = await admin.from("china_app_settings")
    .upsert({ skey: DEBT_REMINDER_SETTINGS_KEY, sval: after, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, {
    action: "debt_reminder.settings_update", entityType: "debt_reminder_settings", entityId: null,
    metadata: { changes: auditDiff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>) },
  });
  return NextResponse.json({ data: after, error: null });
}
