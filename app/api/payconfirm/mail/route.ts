/**
 * PayConfirm เฟส 2 — ดึงเมลแจ้งโอนจากธนาคาร
 *   GET   → { settings, connections (กล่อง Gmail ที่เชื่อมไว้), configured, lastRun }   (cashflow.view)
 *   POST  { action: "preview" | "import", boxes, range: { preset, month?, from?, to? } }  (cashflow.manage)
 *         preview = สรุปก่อนดึง (เจอ / เคยนำเข้า / ใหม่ + ตัวอย่าง) · import = นำเข้าทีละ ≤ 15 ฉบับ (เหลือ = remaining กดต่อ)
 *   PATCH { boxes?, banks?, autoPull? } → บันทึกค่าตั้ง (cashflow.manage · audit ก่อน/หลัง)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { gmailConfigured, listGmailConnections } from "@/lib/gmail-api";
import { cleanMailSettings, type MailRangePreset } from "@/lib/payconfirm-mail";
import { loadMailSettings, saveMailSettings, loadMailRun, previewMail, importMail, type MailRangeInput } from "@/lib/payconfirm-mail-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const PRESETS: MailRangePreset[] = ["today", "7d", "30d", "month", "custom"];
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [settings, connections, lastRun] = await Promise.all([loadMailSettings(admin), listGmailConnections(admin), loadMailRun(admin)]);
  return NextResponse.json({ settings, connections: connections.map((c) => ({ email: c.email, last_error: c.last_error })), configured: gmailConfigured(), lastRun, error: null }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  if (!gmailConfigured()) return err("ยังไม่ได้ตั้งค่าการเชื่อม Gmail ของระบบ (ผู้ดูแล)");
  const admin = supabaseAdmin();
  const connected = new Set((await listGmailConnections(admin)).map((c) => c.email.toLowerCase()));
  const boxes = (Array.isArray(body.boxes) ? body.boxes : []).map((b) => String(b ?? "").trim().toLowerCase()).filter((b) => connected.has(b)).slice(0, 10);
  if (!boxes.length) return err("เลือกกล่องเมลที่เชื่อม Gmail ไว้แล้วอย่างน้อย 1 กล่อง");
  const r = (body.range && typeof body.range === "object" ? body.range : {}) as Record<string, unknown>;
  const preset = PRESETS.includes(r.preset as MailRangePreset) ? (r.preset as MailRangePreset) : "7d";
  const range: MailRangeInput = { preset, month: String(r.month ?? ""), from: String(r.from ?? ""), to: String(r.to ?? "") };

  if (body.action === "preview") {
    const p = await previewMail(admin, boxes, range);
    if (p.error) return err(p.error);
    return NextResponse.json(p);
  }
  if (body.action === "import") {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const res = await importMail(request, admin, { boxes, range, actor: user?.email ?? null, max: 15, allowAuto: true });
    if (res.error) return err(res.error);
    await writeAuditFor(request, admin, { action: "payconfirm.mail_pull", entityType: "payment_matches", entityId: null, metadata: { boxes, range, imported: res.imported, incoming: res.incoming, auto_cut: res.autoCut, failed: res.failed, remaining: res.remaining } });
    return NextResponse.json({ ...res, error: null });
  }
  return err("คำสั่งไม่ถูกต้อง");
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const before = await loadMailSettings(admin);
  const after = cleanMailSettings({
    boxes: body.boxes !== undefined ? body.boxes : before.boxes,
    banks: body.banks !== undefined ? body.banks : before.banks,
    autoPull: body.autoPull !== undefined ? body.autoPull === true : before.autoPull,
  });
  if (after.autoPull && !after.boxes.length) return err("เลือกกล่องเมลก่อนเปิดดึงอัตโนมัติ");
  const e = await saveMailSettings(admin, after);
  if (e) return err("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  await writeAuditFor(request, admin, { action: "setting_change", entityType: "payconfirm_settings", entityId: null, metadata: { what: "ตั้งค่าดึงเมลแจ้งโอน (PayConfirm)", changes: auditDiff(before as unknown as Record<string, unknown>, after as unknown as Record<string, unknown>) } });
  return NextResponse.json({ data: after, error: null });
}
