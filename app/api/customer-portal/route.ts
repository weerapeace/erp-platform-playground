/**
 * พอร์ทัลลูกค้า (LIFF /a?me=portal · เว็บ /portal) — POST { id_token?, section, op, body?, as_partner? }
 *   มี id_token = เข้าด้วย LINE · ไม่มี = คุกกี้ cp_sess (เข้าด้วยรหัสลูกค้า) · ไม่มีทั้งคู่ = { gate: "need_login" }
 * ไม่ต้องล็อกอิน ERP: ร้านมาจาก id_token ของ LINE ที่ตรวจใหม่ทุกครั้ง · as_partner ใช้ได้เฉพาะไลน์แอดมิน (อ่านอย่างเดียว)
 * ทุกคำตอบผ่านตัวกันข้อมูลภายในหลุด + ลงประวัติ — lib/customer-portal-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { PortalUserError } from "@/lib/customer-portal";
import { portalCtxFromLine, portalCtxFromSession, runPortal } from "@/lib/customer-portal-server";
import { PORTAL_SESSION_COOKIE } from "@/lib/customer-portal-access";
import { sessionPartner } from "@/lib/customer-portal-access-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ data: null, error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  try {
    const admin = supabaseAdmin();
    if (!body.id_token) {
      const s = await sessionPartner(admin, req.cookies.get(PORTAL_SESSION_COOKIE)?.value);
      if (!s) return NextResponse.json({ data: { gate: "need_login" }, error: null }, { headers: NO_STORE });
      return NextResponse.json({ data: await runPortal(admin, await portalCtxFromSession(admin, s), body), error: null }, { headers: NO_STORE });
    }
    const who = await portalCtxFromLine(admin, body);
    if (!("ctx" in who)) return NextResponse.json({ data: { gate: who.gate, ...(who.adminPick ? { admin: who.adminPick } : {}) }, error: null }, { headers: NO_STORE });
    return NextResponse.json({ data: await runPortal(admin, who.ctx, body, who.adminPick), error: null }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400, headers: NO_STORE });
    console.error("[customer-portal]", e);
    return NextResponse.json({ data: null, error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500, headers: NO_STORE });
  }
}
