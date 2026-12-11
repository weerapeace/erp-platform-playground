/**
 * ลิงก์แชร์งานตัวอย่าง (ฝั่งลูกค้า · ไม่ต้องล็อกอิน · ดูอย่างเดียว) — หน้า app/portal/sample/[token]
 * POST { token } → รายละเอียดใบงาน (ข้อมูลชุดเดียวกับพอร์ทัล ผ่านตัวกันข้อมูลหลุด)
 * POST { token, quote_id } → HTML ใบเสนอราคา (เฉพาะที่ส่งแล้ว + ผูกกับใบนี้)
 * ใช้ POST เพื่อไม่ให้ token ไปค้างใน log ของ query string · กติกา lib/design-sheet-share-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PortalUserError } from "@/lib/customer-portal";
import { loadSharedSample, sharedQuoteHtml } from "@/lib/design-sheet-share-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function POST(req: NextRequest) {
  let body: { token?: unknown; quote_id?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400, headers: NO_STORE }); }
  const token = String(body.token ?? "");
  try {
    const admin = supabaseAdmin();
    const data = body.quote_id ? await sharedQuoteHtml(admin, token, String(body.quote_id)) : await loadSharedSample(admin, token);
    return NextResponse.json({ data, error: null }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 404, headers: NO_STORE });
    console.error("[sample-share]", e);
    return NextResponse.json({ data: null, error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500, headers: NO_STORE });
  }
}
