/**
 * /api/payconfirm/debit-watch — เตือนล่วงหน้าเงินในบัญชีไม่พอวันตัด (สเปกการเงินข้อ 5.5 · แถบแดงหน้า PayConfirm)
 *   GET → { warnings, balances, debts, missing } (กติกา lib/payconfirm.ts computeDebitWarnings · โหลด lib/payconfirm-server.ts loadDebitWatch)
 *   PATCH { kind: "balance" | "loan" | "card", id, account_id | null }
 *     balance → cashflow_opening_balances.bank_account_id (ยอดตั้งต้นแถวนี้คือบัญชีไหน)
 *     loan / card → loan_contracts / debt_cards .debit_account_id (หนี้นี้หักบัญชีอัตโนมัติจากบัญชีไหน)
 * สิทธิ์: ดู cashflow.view · ตั้งค่า cashflow.manage · audit ทุกครั้ง (changes: auditDiff) · ไม่แตะยอดเงิน/หนี้ แค่ผูกบัญชี
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadDebitWatch } from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TARGET = {
  balance: { table: "cashflow_opening_balances", col: "bank_account_id", what: "ผูกยอดเงินตั้งต้นกับบัญชีธนาคารบริษัท" },
  loan: { table: "loan_contracts", col: "debit_account_id", what: "ตั้งบัญชีหักอัตโนมัติของสัญญาเงินกู้" },
  card: { table: "debt_cards", col: "debit_account_id", what: "ตั้งบัญชีหักอัตโนมัติของบัตร/หนี้" },
} as const;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  try {
    return NextResponse.json({ ...(await loadDebitWatch(supabaseAdmin())), error: null });
  } catch {
    return err("โหลดข้อมูลเตือนวันตัดไม่สำเร็จ", 500);
  }
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return err("ข้อมูลไม่ถูกต้อง"); }
  const t = TARGET[String(body.kind ?? "") as keyof typeof TARGET];
  if (!t) return err("ข้อมูลไม่ถูกต้อง");
  const id = String(body.id ?? ""); if (!UUID_RE.test(id)) return err("ไม่พบรายการนี้", 404);
  const acc = body.account_id ? String(body.account_id) : null;
  if (acc && !UUID_RE.test(acc)) return err("บัญชีไม่ถูกต้อง");
  const admin = supabaseAdmin();
  if (acc) {
    const { data } = await admin.from("company_bank_accounts").select("id").eq("id", acc).eq("is_active", true).maybeSingle();
    if (!data) return err("ไม่พบบัญชีนี้ (อาจถูกลบไปแล้ว)");
  }
  const { data: before } = await admin.from(t.table).select(`id, ${t.col}`).eq("id", id).maybeSingle();
  if (!before) return err("ไม่พบรายการนี้", 404);
  const { error } = await admin.from(t.table).update({ [t.col]: acc }).eq("id", id);
  if (error) return err("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  await writeAuditFor(request, admin, {
    action: "update", entityType: t.table, entityId: id,
    metadata: { what: `${t.what} (PayConfirm)`, changes: auditDiff({ [t.col]: (before as Record<string, unknown>)[t.col] ?? null }, { [t.col]: acc }) },
  });
  return NextResponse.json({ data: { id }, error: null });
}
