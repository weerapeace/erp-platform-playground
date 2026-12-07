/**
 * /api/customer-files/settings — ค่าตั้ง "ไฟล์จากลูกค้า" (ชนิดที่รับ · ชนิดที่ไป Drive · ขนาดตัด · กติการูป · ตอบในกลุ่ม · แจ้งเตือน · โฟลเดอร์ Drive)
 *   GET (customer_files.view) · PUT (customer_files.manage) → คืน prev ไว้ย้อนกลับ · audit changes
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { driveConfigured, driveFolderAccess } from "@/lib/google-drive";
import { loadCustomerFilesSettings, saveCustomerFilesSettings } from "@/lib/customer-files-server";
import { normalizeCustomerFilesSettings } from "@/lib/customer-files";
import { lineBot, loadLineConfig } from "@/lib/line-send";

/** ?check=1 → ถามไลน์ว่าโทเคนบอทบริษัทยังใช้ได้ไหม (GET /v2/bot/info — อ่านอย่างเดียว ไม่เสียโควตา) */
async function checkCompanyBot(admin: ReturnType<typeof supabaseAdmin>): Promise<{ ok: boolean; name: string | null; basic_id: string | null; error: string | null }> {
  const cfg = await loadLineConfig(admin);
  const key = String(cfg.company_bot ?? "");
  const bot = key ? lineBot(cfg, key) : null;
  if (!bot) return { ok: false, name: null, basic_id: null, error: "ยังไม่ได้เลือกบอทบริษัท — ตั้งที่ /admin/line" };
  if (!bot.token) return { ok: false, name: bot.label, basic_id: bot.basic_id || null, error: "บอทนี้ยังไม่มีโทเคน — ใส่ที่ /admin/line" };
  try {
    const r = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${bot.token}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return { ok: false, name: bot.label, basic_id: bot.basic_id || null, error: r.status === 401 ? "โทเคนบอทหมดอายุหรือไม่ถูกต้อง — แก้ที่ /admin/line" : `ไลน์ตอบกลับผิดปกติ (${r.status})` };
    const j = (await r.json().catch(() => ({}))) as { displayName?: string; basicId?: string };
    return { ok: true, name: j.displayName || bot.label, basic_id: j.basicId || bot.basic_id || null, error: null };
  } catch { return { ok: false, name: bot.label, basic_id: bot.basic_id || null, error: "ติดต่อไลน์ไม่ได้ ลองใหม่อีกครั้ง" }; }
}

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const settings = await loadCustomerFilesSettings(admin);
  const { data: line } = await admin.from("china_app_settings").select("sval").eq("skey", "line_config").maybeSingle();
  const cfg = (line?.sval ?? {}) as { company_bot?: string; bots?: Record<string, { label?: string; basic_id?: string }> };
  const bot = cfg.company_bot ? cfg.bots?.[cfg.company_bot] : undefined;
  const bot_check = request.nextUrl.searchParams.get("check") === "1" ? await checkCompanyBot(admin) : undefined;
  return NextResponse.json({
    settings, drive_on: driveConfigured(), bot_check,
    bot: cfg.company_bot ? { label: bot?.label ?? "บอทไลน์บริษัท", basic_id: bot?.basic_id ?? null } : null,
  }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.manage"); if (denied) return denied;
  const admin = supabaseAdmin();
  const body = await request.json().catch(() => ({}));
  const next = normalizeCustomerFilesSettings(body?.settings ?? body);
  if (next.drive_folder_id && driveConfigured()) {
    const acc = await driveFolderAccess(next.drive_folder_id).catch(() => null);
    if (!acc?.canAddChildren) return NextResponse.json({ error: "เข้าโฟลเดอร์ Drive นี้ไม่ได้ — แชร์โฟลเดอร์ให้อีเมลบอท ERP เป็น Content manager ก่อน" }, { status: 400 });
  }
  const prev = await loadCustomerFilesSettings(admin);
  const err = await saveCustomerFilesSettings(admin, next);
  if (err) return NextResponse.json({ error: err }, { status: 500 });
  await writeAuditFor(request, admin, { action: "setting_change", entityType: "customer_files_settings", metadata: { changes: auditDiff(prev as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>) } });
  return NextResponse.json({ ok: true, settings: next, prev });
}
