/**
 * GET /api/reconcile — หน้า "ตรวจตามสเตทเมนต์" (สเปกการเงินข้อ 6)
 *   ไม่ส่ง account_id → { accounts } (บัญชีบริษัท จัดกลุ่มบริษัทที่หน้าจอ)
 *   ?account_id=&from=YYYY-MM-DD&to=YYYY-MM-DD → { accounts, rows, summary, lineCount, files, limits, unpaired }
 * ผลจับคู่คิดสดทุกครั้ง (lib/reconcile.ts) แล้วทับด้วยการตัดสินของคน (reconcile_results) · อ่านอย่างเดียว
 * สิทธิ์ cashflow.view
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { loadBankAccounts } from "@/lib/payconfirm-server";
import { buildReconcile } from "@/lib/reconcile-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "cashflow.view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  const accounts = await loadBankAccounts(admin);
  const accountId = sp.get("account_id") ?? "";
  if (!accountId) return NextResponse.json({ accounts, error: null });
  if (!UUID_RE.test(accountId) || !accounts.some((a) => a.id === accountId)) return NextResponse.json({ accounts, error: "ไม่พบบัญชีนี้" }, { status: 404 });
  const from = sp.get("from") ?? "", to = sp.get("to") ?? "";
  if (!DATE_RE.test(from) || !DATE_RE.test(to) || from > to) return NextResponse.json({ accounts, error: "ช่วงวันที่ไม่ถูกต้อง" }, { status: 400 });
  try {
    const data = await buildReconcile(admin, accountId, from, to);
    return NextResponse.json({ accounts, ...data, error: null });
  } catch (e) {
    console.error("[reconcile] build failed", e);
    return NextResponse.json({ accounts, error: "โหลดผลตรวจไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
