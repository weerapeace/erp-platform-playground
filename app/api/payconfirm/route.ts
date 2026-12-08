/**
 * /api/payconfirm — รายการสลิปใน PayConfirm (ยืนยันการจ่ายเงินจากสลิป · สเปกการเงินข้อ 5)
 *   GET  ?tab=waiting|done|not_found|hidden|undone → { rows, counts, accounts, settings }
 *   POST { file_name, channel? } → สร้างแถวสลิปเปล่า (ได้ id ไปอัปไฟล์ผ่านไฟล์แนบกลาง entity payment_matches) แล้วเรียก
 *        POST /api/payconfirm/[id] { action: "read" } ให้อ่านสลิป + จับคู่
 * สิทธิ์: ดู cashflow.view · เพิ่ม cashflow.manage · กติกา lib/payconfirm.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor } from "@/lib/audit";
import { PAY_TABS, type PayMatchStatus } from "@/lib/payconfirm";
import { RECORD_FILES_SIGNED_TTL } from "@/lib/record-files";
import { loadBankAccounts, loadPayConfirmSettings, PAY_MATCH_SELECT } from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const tab = request.nextUrl.searchParams.get("tab") || "waiting";
  const tabDef = PAY_TABS.find((t) => t.key === tab);
  const statuses: PayMatchStatus[] = tabDef ? tabDef.statuses : tab === "hidden" ? ["hidden"] : tab === "undone" ? ["undone"] : ["waiting", "failed"];

  const [rowsRes, countRes, accounts, settings] = await Promise.all([
    admin.from("payment_matches").select(PAY_MATCH_SELECT).in("status", statuses).order("created_at", { ascending: false }).limit(300),
    admin.from("payment_matches").select("status").limit(5000),
    loadBankAccounts(admin, { includeInactive: true }),
    loadPayConfirmSettings(admin),
  ]);
  if (rowsRes.error) return NextResponse.json({ error: "โหลดรายการสลิปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const counts: Record<string, number> = { waiting: 0, done: 0, not_found: 0, hidden: 0, undone: 0, failed: 0 };
  for (const r of countRes.data ?? []) {
    const s = String(r.status) as PayMatchStatus;
    const t = PAY_TABS.find((x) => x.statuses.includes(s));
    if (t) counts[t.key] += 1; else if (s in counts) counts[s] += 1;
    if (s === "failed") counts.failed += 1;
  }
  // ลิงก์ดูรูปสลิป (ไฟล์แนบกลาง bucket ส่วนตัว · ลิงก์หมดอายุ 1 ชม.)
  const rows = (rowsRes.data ?? []) as Record<string, unknown>[];
  const fileIds = rows.map((r) => r.slip_file_id).filter(Boolean) as string[];
  const urlOf = new Map<string, { url: string; mime: string }>();
  if (fileIds.length) {
    const { data: files } = await admin.from("erp_record_files").select("id, bucket, storage_path, content_type").in("id", fileIds);
    const byBucket = new Map<string, { id: string; path: string; mime: string }[]>();
    for (const f of files ?? []) { const arr = byBucket.get(String(f.bucket)) ?? []; arr.push({ id: String(f.id), path: String(f.storage_path), mime: String(f.content_type ?? "") }); byBucket.set(String(f.bucket), arr); }
    for (const [bucket, arr] of byBucket) {
      const { data: signed } = await admin.storage.from(bucket).createSignedUrls(arr.map((a) => a.path), RECORD_FILES_SIGNED_TTL);
      (signed ?? []).forEach((sg, i) => { if (sg?.signedUrl) urlOf.set(arr[i].id, { url: sg.signedUrl, mime: arr[i].mime }); });
    }
  }
  const out = rows.map((r) => ({ ...r, slip_url: urlOf.get(String(r.slip_file_id))?.url ?? null, slip_mime: urlOf.get(String(r.slip_file_id))?.mime ?? "" }));
  return NextResponse.json({ rows: out, counts, accounts, settings, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: { file_name?: unknown; channel?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const channel = ["upload", "email", "line", "statement"].includes(String(body.channel)) ? String(body.channel) : "upload";
  const { data, error } = await admin.from("payment_matches")
    .insert({ file_name: String(body.file_name ?? "").slice(0, 200), channel, status: "waiting", match_reason: "กำลังอ่านสลิป", created_by: user?.email ?? null, updated_by: user?.email ?? null })
    .select("id").single();
  if (error || !data) return NextResponse.json({ error: "สร้างรายการสลิปไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, { action: "create", entityType: "payment_matches", entityId: String(data.id), metadata: { what: "อัปโหลดสลิป (PayConfirm)", file_name: body.file_name, channel } });
  return NextResponse.json({ id: data.id, error: null });
}
