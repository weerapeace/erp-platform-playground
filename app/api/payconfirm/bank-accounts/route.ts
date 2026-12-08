/**
 * /api/payconfirm/bank-accounts — บัญชีธนาคารบริษัท (ตาราง company_bank_accounts · ใช้ร่วม PayConfirm / Reconcile / ที่มาของเงิน)
 *   GET ?all=1           → รายการ (all = รวมที่ลบไปแล้ว ไว้กู้คืน)
 *   POST  { company_id, bank_id, account_no, account_name?, nickname?, note? } → เพิ่ม
 *   PATCH { id, ...ช่องเดียวกัน, is_active? } → แก้ / กู้คืน (is_active true)
 *   DELETE ?id=          → ลบแบบเก็บไว้ก่อน (is_active false · สลิปที่อ้างบัญชีนี้ไม่พัง)
 * สิทธิ์: ดู cashflow.view · แก้ cashflow.manage · audit ทุกครั้ง (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { loadBankAccounts } from "@/lib/payconfirm-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FIELDS = ["company_id", "bank_id", "account_no", "account_name", "nickname", "note", "sort_order", "is_active"] as const;
type Admin = ReturnType<typeof supabaseAdmin>;

function clean(body: Record<string, unknown>): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  const row: Record<string, unknown> = {};
  for (const k of FIELDS) {
    if (body[k] === undefined) continue;
    const v = body[k];
    if (k === "company_id" || k === "bank_id") {
      if (v && !UUID_RE.test(String(v))) return { ok: false, error: k === "bank_id" ? "เลือกธนาคาร" : "เลือกบริษัท" };
      row[k] = v ? String(v) : null;
    } else if (k === "is_active") row[k] = v !== false;
    else if (k === "sort_order") row[k] = Math.round(Number(v) || 0);
    else row[k] = String(v ?? "").trim().slice(0, k === "note" ? 500 : 120);
  }
  if (row.account_no !== undefined && !/\d{3,}/.test(String(row.account_no))) return { ok: false, error: "ใส่เลขบัญชี (อย่างน้อย 3 หลัก)" };
  return { ok: true, row };
}

async function actor(request: NextRequest) {
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); return user?.email ?? null; } catch { return null; }
}

async function readOne(admin: Admin, id: string) {
  const { data } = await admin.from("company_bank_accounts").select("id, company_id, bank_id, account_no, account_name, nickname, note, sort_order, is_active").eq("id", id).maybeSingle();
  return data as Record<string, unknown> | null;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [accounts, banks, companies] = await Promise.all([
    loadBankAccounts(admin, { includeInactive: request.nextUrl.searchParams.get("all") === "1" }),
    admin.from("banks").select("id, name, code").eq("is_active", true).order("sort_order").limit(200),
    admin.from("companies").select("id, company_code, name").order("sort_order").limit(50),
  ]);
  return NextResponse.json({ data: accounts, banks: banks.data ?? [], companies: companies.data ?? [], error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const c = clean(body); if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  if (!c.row.company_id) return NextResponse.json({ error: "เลือกบริษัทเจ้าของบัญชี" }, { status: 400 });
  if (!c.row.bank_id) return NextResponse.json({ error: "เลือกธนาคาร" }, { status: 400 });
  if (!c.row.account_no) return NextResponse.json({ error: "ใส่เลขบัญชี" }, { status: 400 });
  const admin = supabaseAdmin();
  const who = await actor(request);
  const { data, error } = await admin.from("company_bank_accounts").insert({ ...c.row, is_active: true, created_by: who, updated_by: who }).select("id").single();
  if (error || !data) return NextResponse.json({ error: "เพิ่มบัญชีไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, { action: "create", entityType: "company_bank_accounts", entityId: String(data.id), metadata: { what: "เพิ่มบัญชีธนาคารบริษัท", changes: auditDiff(null, c.row) } });
  return NextResponse.json({ data: { id: data.id }, error: null });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const id = String(body.id ?? ""); if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบบัญชีนี้" }, { status: 404 });
  const c = clean(body); if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 });
  if (!Object.keys(c.row).length) return NextResponse.json({ error: "ไม่มีอะไรเปลี่ยน" }, { status: 400 });
  const admin = supabaseAdmin();
  const before = await readOne(admin, id); if (!before) return NextResponse.json({ error: "ไม่พบบัญชีนี้" }, { status: 404 });
  const { error } = await admin.from("company_bank_accounts").update({ ...c.row, updated_by: await actor(request), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const restored = c.row.is_active === true && before.is_active === false;
  await writeAuditFor(request, admin, { action: restored ? "restore" : "update", entityType: "company_bank_accounts", entityId: id, metadata: { what: restored ? "กู้คืนบัญชีธนาคารบริษัท" : "แก้บัญชีธนาคารบริษัท", changes: auditDiff(before, c.row) } });
  return NextResponse.json({ data: { id }, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.manage"); if (denied) return denied;
  const id = request.nextUrl.searchParams.get("id") ?? ""; if (!UUID_RE.test(id)) return NextResponse.json({ error: "ไม่พบบัญชีนี้" }, { status: 404 });
  const admin = supabaseAdmin();
  const before = await readOne(admin, id); if (!before) return NextResponse.json({ error: "ไม่พบบัญชีนี้" }, { status: 404 });
  const { error } = await admin.from("company_bank_accounts").update({ is_active: false, updated_by: await actor(request), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: "ลบไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await writeAuditFor(request, admin, { action: "delete", entityType: "company_bank_accounts", entityId: id, metadata: { what: "ลบบัญชีธนาคารบริษัท (เก็บไว้ กู้คืนได้)", changes: auditDiff({ is_active: true }, { is_active: false }) } });
  return NextResponse.json({ data: { id }, error: null });
}
