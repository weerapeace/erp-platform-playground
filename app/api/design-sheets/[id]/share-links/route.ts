/**
 * ลิงก์แชร์งานตัวอย่างรายใบ (ฝั่งพนักงาน) — เจ้าของเลือก 2026-12-11 ข้อ 4 · กติกา lib/design-sheet-share-server.ts
 * GET    → รายการลิงก์ของใบนี้ (products.view)
 * POST   → สร้างลิงก์ใหม่ อายุ 30 วัน (products.edit)
 * PATCH  { link_id, revoke: boolean } → ยกเลิก / เปิดใช้อีกครั้ง+ต่ออายุ (= ปุ่มย้อนกลับ) (products.edit)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { PortalUserError } from "@/lib/customer-portal";
import { createShareLink, listShareLinks, setShareLinkRevoked } from "@/lib/design-sheet-share-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(e: unknown) {
  if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400 });
  console.error("[design-sheet share-links]", e);
  return NextResponse.json({ data: null, error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(req, "products.view"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ data: [], error: "ไม่พบใบงาน" }, { status: 400 });
  try { return NextResponse.json({ data: await listShareLinks(supabaseAdmin(), id), error: null }); } catch (e) { return fail(e); }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(req, "products.edit"); if (denied) return denied;
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ data: null, error: "ไม่พบใบงาน" }, { status: 400 });
  try {
    const actor = await requestActor(supabaseFromRequest(req));
    return NextResponse.json({ data: await createShareLink(supabaseAdmin(), id, actor), error: null });
  } catch (e) { return fail(e); }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await guardApi(req, "products.edit"); if (denied) return denied;
  const { id } = await params;
  let body: { link_id?: unknown; revoke?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const linkId = String(body.link_id ?? "");
  if (!UUID.test(id) || !UUID.test(linkId)) return NextResponse.json({ data: null, error: "ไม่พบลิงก์" }, { status: 400 });
  try {
    const actor = await requestActor(supabaseFromRequest(req));
    return NextResponse.json({ data: await setShareLinkRevoked(supabaseAdmin(), id, linkId, body.revoke !== false, actor), error: null });
  } catch (e) { return fail(e); }
}
