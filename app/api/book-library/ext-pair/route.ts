/**
 * 🧩 จับคู่ส่วนเสริม Chrome "ปกหนังสือ" กับบัญชี (เรียกจากหน้าคลังหนังสือ · ล็อกอินเว็บ · สิทธิ์ books.edit)
 *   GET            → { tokens: การเชื่อมต่อของฉัน }
 *   POST {name}    → { code: รหัสจับคู่ (โชว์ครั้งเดียว), row }
 *   PATCH {id,name}→ เปลี่ยนชื่อการเชื่อมต่อ
 *   DELETE ?id=    → ยกเลิก (ส่วนเสริมเครื่องนั้นใช้ไม่ได้ทันที · เก็บแถวไว้เป็นประวัติ)
 * ทุกการเปลี่ยนลง audit · docs/book-cover-extension.md
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { writeAudit, auditDiff } from "@/lib/audit";
import { createExtToken, listExtTokens } from "@/lib/book-ext-auth-server";
import { encodePairCode, EXT_TOKEN_PREFIX } from "@/lib/book-ext";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function me(request: NextRequest) {
  const denied = await guardApi(request, "books.edit");
  if (denied) return { denied };
  const p = await browserPerson(request);
  if (!p) return { denied: NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 }) };
  return { p };
}

/** ที่อยู่เว็บที่ผู้ใช้เปิดอยู่ (ให้ส่วนเสริมเรียกกลับมาที่เดียวกัน) */
function originOf(request: NextRequest): string {
  const proto = request.headers.get("x-forwarded-proto") ?? new URL(request.url).protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  return `${proto}://${host}`;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const r = await me(request); if (r.denied) return r.denied;
  return NextResponse.json({ tokens: await listExtTokens(supabaseAdmin(), r.p.id), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const r = await me(request); if (r.denied) return r.denied;
  let body: { name?: string } = {};
  try { body = await request.json(); } catch { /* ใช้ชื่อเริ่มต้น */ }
  const admin = supabaseAdmin();
  try {
    const { token, row } = await createExtToken(admin, r.p.id, String(body.name ?? ""));
    await writeAudit(admin, {
      action: "book_ext.pair", entityType: "erp_api_tokens", entityId: row.id, actorId: r.p.id, actorName: r.p.name,
      metadata: { name: row.name, hint: row.token_hint, expires_at: row.expires_at },
    });
    return NextResponse.json({ code: encodePairCode(originOf(request), token), row, error: null });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}

async function myRow(id: string, userId: string) {
  const { data } = await supabaseAdmin().from("erp_api_tokens").select("id, name, token_hint, revoked_at")
    .eq("id", id).eq("user_id", userId).maybeSingle();
  const row = data as { id: string; name: string; token_hint: string; revoked_at: string | null } | null;
  return row && row.token_hint.startsWith(EXT_TOKEN_PREFIX) ? row : null;
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const r = await me(request); if (r.denied) return r.denied;
  let body: { id?: string; name?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const id = String(body.id ?? ""), name = String(body.name ?? "").trim().slice(0, 60);
  if (!UUID.test(id) || !name) return NextResponse.json({ error: "ต้องมีชื่อ" }, { status: 400 });
  const row = await myRow(id, r.p.id);
  if (!row) return NextResponse.json({ error: "ไม่พบการเชื่อมต่อนี้" }, { status: 404 });
  const admin = supabaseAdmin();
  const { error } = await admin.from("erp_api_tokens").update({ name }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, { action: "book_ext.rename", entityType: "erp_api_tokens", entityId: id, actorId: r.p.id, actorName: r.p.name,
    metadata: { changes: auditDiff({ name: row.name }, { name }) } });
  return NextResponse.json({ ok: true, error: null });
}

export async function DELETE(request: NextRequest): Promise<NextResponse> {
  const r = await me(request); if (r.denied) return r.denied;
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "ไม่ได้ระบุการเชื่อมต่อ" }, { status: 400 });
  const row = await myRow(id, r.p.id);
  if (!row) return NextResponse.json({ error: "ไม่พบการเชื่อมต่อนี้" }, { status: 404 });
  if (row.revoked_at) return NextResponse.json({ ok: true, error: null });
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from("erp_api_tokens").update({ revoked_at: now, revoked_by: r.p.id }).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(admin, { action: "book_ext.revoke", entityType: "erp_api_tokens", entityId: id, actorId: r.p.id, actorName: r.p.name,
    metadata: { name: row.name, hint: row.token_hint, changes: auditDiff({ revoked_at: null }, { revoked_at: now }) } });
  return NextResponse.json({ ok: true, error: null });
}
