/**
 * /api/reconcile/statements — ไฟล์สเตทเมนต์ของบัญชีบริษัท (Reconcile · สเปกการเงินข้อ 6)
 *   GET    ?account_id=                         → ไฟล์ที่นำเข้าแล้ว (รวมที่ยกเลิก) ใหม่สุดก่อน
 *   POST   { account_id, file_name, file_kind, rows: [{date, description, money_in, money_out, balance}] }
 *          → สร้างไฟล์ + บรรทัด (กันบรรทัดซ้ำต่อบัญชีด้วย fingerprint) → { id, inserted, skipped, from, to }
 *          ป๊อปโหลดสเตทเมนต์ให้คนตรวจทุกแถวก่อนส่ง (ไม่บันทึกผลอ่าน AI ตรง ๆ)
 *   PATCH  { id, record_file_id }               → ผูกไฟล์ต้นฉบับ (ไฟล์แนบกลาง) หลังอัปเสร็จ
 *   PATCH  { id, action: "cancel" | "restore" } → ยกเลิกไฟล์ (บรรทัด is_active false · เก็บไว้) / กู้คืน
 * บริษัทมาจากบัญชีที่เลือก (เจ้าของตัดสินข้อ 12.2 — ป๊อปไม่ถามบริษัทแยก)
 * สิทธิ์: ดู cashflow.view · นำเข้า/ยกเลิก cashflow.manage · audit ทุกครั้ง (entityType statement_files)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadBankAccounts } from "@/lib/payconfirm-server";
import { statementFingerprints, normalizeAiStatementRows, type StatementRow } from "@/lib/reconcile";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KINDS = ["csv", "excel", "pdf", "image", "paste"];
const MAX_ROWS = 3000;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });
const actorOf = async (request: Request) => (await supabaseFromRequest(request).auth.getUser()).data.user?.email ?? null;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const accountId = new URL(request.url).searchParams.get("account_id") ?? "";
  if (!UUID_RE.test(accountId)) return err("เลือกบัญชีก่อน");
  const { data, error } = await supabaseAdmin().from("statement_files")
    .select("id, file_name, file_kind, record_file_id, period_from, period_to, line_count, skipped_count, status, created_by, created_at, cancelled_at, cancelled_by")
    .eq("account_id", accountId).order("created_at", { ascending: false }).limit(200);
  if (error) return err("โหลดรายการไฟล์ไม่สำเร็จ", 500);
  return NextResponse.json({ data: data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: { account_id?: unknown; file_name?: unknown; file_kind?: unknown; rows?: unknown };
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const accountId = String(body.account_id ?? "");
  const admin = supabaseAdmin();
  const accounts = await loadBankAccounts(admin);
  const account = accounts.find((a) => a.id === accountId);
  if (!account) return err("เลือกบัญชีที่จะตรวจก่อน");
  const rows: StatementRow[] = normalizeAiStatementRows(body.rows);
  if (!rows.length) return err("ไม่มีบรรทัดที่อ่านได้ — ตรวจวันที่และยอดเงิน");
  if (rows.length > MAX_ROWS) return err(`นำเข้าได้ไม่เกิน ${MAX_ROWS} บรรทัดต่อครั้ง — แบ่งไฟล์ก่อน`);
  const kind = KINDS.includes(String(body.file_kind)) ? String(body.file_kind) : "csv";
  const fileName = String(body.file_name ?? "").slice(0, 200) || "สเตทเมนต์";
  const actor = await actorOf(request);

  const fps = statementFingerprints(rows);
  const { data: existing } = await admin.from("statement_lines").select("fingerprint").eq("account_id", accountId).eq("is_active", true).in("fingerprint", fps.slice(0, MAX_ROWS));
  const seen = new Set((existing ?? []).map((e) => String(e.fingerprint)));
  const fresh = rows.map((r, i) => ({ r, fp: fps[i], i })).filter((x) => !seen.has(x.fp));
  const dates = rows.map((r) => r.date).sort();

  const { data: file, error: fErr } = await admin.from("statement_files").insert({
    account_id: accountId, file_name: fileName, file_kind: kind, period_from: dates[0], period_to: dates[dates.length - 1],
    line_count: fresh.length, skipped_count: rows.length - fresh.length, created_by: actor, updated_by: actor,
  }).select("id").single();
  if (fErr || !file) return err("บันทึกไฟล์ไม่สำเร็จ ลองใหม่อีกครั้ง", 500);

  if (fresh.length) {
    const { error } = await admin.from("statement_lines").insert(fresh.map(({ r, fp, i }) => ({
      file_id: file.id, account_id: accountId, line_no: i + 1, line_date: r.date, description: r.description,
      money_in: r.money_in, money_out: r.money_out, balance: r.balance, fingerprint: fp,
    })));
    if (error) {
      await admin.from("statement_files").update({ status: "cancelled", note: "บันทึกบรรทัดไม่สำเร็จ", cancelled_at: new Date().toISOString() }).eq("id", file.id);
      return err("บันทึกบรรทัดสเตทเมนต์ไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
    }
  }
  await writeAuditFor(request, admin, {
    action: "reconcile.statement_import", entityType: "statement_files", entityId: String(file.id),
    metadata: { account: account.label, file_name: fileName, kind, inserted: fresh.length, skipped: rows.length - fresh.length, from: dates[0], to: dates[dates.length - 1] },
  });
  return NextResponse.json({ id: file.id, inserted: fresh.length, skipped: rows.length - fresh.length, from: dates[0], to: dates[dates.length - 1], error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: { id?: unknown; record_file_id?: unknown; action?: unknown };
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const id = String(body.id ?? "");
  if (!UUID_RE.test(id)) return err("ไม่พบไฟล์นี้", 404);
  const admin = supabaseAdmin();
  const { data: cur } = await admin.from("statement_files").select("id, account_id, file_name, status, record_file_id").eq("id", id).maybeSingle();
  if (!cur) return err("ไม่พบไฟล์นี้", 404);
  const actor = await actorOf(request);
  const now = new Date().toISOString();

  if (body.record_file_id !== undefined) {
    const rf = String(body.record_file_id ?? "");
    if (!UUID_RE.test(rf)) return err("ไฟล์แนบไม่ถูกต้อง");
    await admin.from("statement_files").update({ record_file_id: rf, updated_by: actor, updated_at: now }).eq("id", id);
    return NextResponse.json({ ok: true, error: null });
  }

  const action = String(body.action ?? "");
  if (action !== "cancel" && action !== "restore") return err("คำสั่งไม่ถูกต้อง");
  const next = action === "cancel" ? "cancelled" : "active";
  if (cur.status === next) return err(action === "cancel" ? "ไฟล์นี้ยกเลิกไปแล้ว" : "ไฟล์นี้ใช้งานอยู่แล้ว");

  if (action === "restore") {
    // กู้คืนได้เฉพาะบรรทัดที่ยังไม่ซ้ำกับไฟล์อื่นที่นำเข้าทีหลัง
    const { data: lines } = await admin.from("statement_lines").select("id, fingerprint").eq("file_id", id).eq("is_active", false);
    const fps = (lines ?? []).map((l) => String(l.fingerprint));
    const { data: clash } = fps.length ? await admin.from("statement_lines").select("fingerprint").eq("account_id", cur.account_id).eq("is_active", true).in("fingerprint", fps) : { data: [] };
    const taken = new Set((clash ?? []).map((c) => String(c.fingerprint)));
    const ids = (lines ?? []).filter((l) => !taken.has(String(l.fingerprint))).map((l) => l.id);
    if (ids.length) await admin.from("statement_lines").update({ is_active: true }).in("id", ids);
  } else {
    await admin.from("statement_lines").update({ is_active: false }).eq("file_id", id);
  }
  await admin.from("statement_files").update({
    status: next, updated_by: actor, updated_at: now,
    cancelled_at: action === "cancel" ? now : null, cancelled_by: action === "cancel" ? actor : null,
  }).eq("id", id);
  await writeAuditFor(request, admin, {
    action: `reconcile.statement_${action}`, entityType: "statement_files", entityId: id,
    metadata: { file_name: cur.file_name, changes: auditDiff({ status: cur.status }, { status: next }) },
  });
  return NextResponse.json({ ok: true, error: null });
}
