/**
 * /api/customer-files/log — บันทึกว่าบอทเก็บ/ไม่เก็บไฟล์อะไร เพราะอะไร (ความปลอดภัย · ตรวจย้อนหลัง)
 *   GET (customer_files.view) ?status=skipped|failed|pending_drive|all · POST (customer_files.manage) { id } = ลองเก็บใหม่ (ไฟล์ที่เก็บไม่สำเร็จ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";

export const dynamic = "force-dynamic";
type Rec = Record<string, unknown>;
const one = (v: unknown): Rec | null => (Array.isArray(v) ? ((v[0] as Rec) ?? null) : v && typeof v === "object" ? (v as Rec) : null);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.view"); if (denied) return denied;
  const st = request.nextUrl.searchParams.get("status") ?? "all";
  const admin = supabaseAdmin();
  let q = admin.from("customer_file_items")
    .select("id, created_at, status, reason, last_error, attempts, original_name, ext, size_bytes, sender_name, message_type, storage, submission_id, customer_file_groups(name, partners_v2(display_name, code))")
    .order("created_at", { ascending: false }).limit(200);
  if (["skipped", "failed", "pending_drive", "queued", "stored", "drive"].includes(st)) q = q.eq("status", st);
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = (data ?? []).map((r) => {
    const g = one(r.customer_file_groups); const p = one(g?.partners_v2);
    return { ...r, customer_file_groups: undefined, group_name: (g?.name as string | null) ?? null, customer: p ? String(p.display_name || p.code || "") : null };
  });
  return NextResponse.json({ rows }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "customer_files.manage"); if (denied) return denied;
  const body = (await request.json().catch(() => ({}))) as Rec;
  const id = String(body.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const admin = supabaseAdmin();
  const { data: it } = await admin.from("customer_file_items").select("id, status, temp_r2_key").eq("id", id).maybeSingle();
  if (!it) return NextResponse.json({ error: "ไม่พบรายการ" }, { status: 404 });
  if (it.status !== "failed") return NextResponse.json({ error: "ลองใหม่ได้เฉพาะรายการที่เก็บไม่สำเร็จ" }, { status: 400 });
  await admin.from("customer_file_items").update({ status: it.temp_r2_key ? "pending_drive" : "queued", attempts: 0, updated_at: new Date(Date.now() - 120_000).toISOString() }).eq("id", id);
  await writeAuditFor(request, admin, { action: "retry", entityType: "customer_file_item", entityId: id, metadata: {} });
  return NextResponse.json({ ok: true, hint: "จะลองใหม่ในรอบถัดไป (ภายใน 5 นาที)" });
}
