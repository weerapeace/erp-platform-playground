/**
 * พอร์ทัลลูกค้า — เข้า/ออกด้วยรหัสลูกค้า (เว็บ isgtrading.com/portal · เจ้าของเลือก 2026-12-03 ข้อ 1,2,3)
 *   GET    → { logged_in, shop, login_code } (อ่านคุกกี้)
 *   POST   { code, pin, remember } → ตั้งคุกกี้ cp_sess (httpOnly · จำเครื่อง 30 วัน / ไม่จำ = ปิดเบราว์เซอร์หลุด)
 *   DELETE → ออกจากระบบ (ลบคุกกี้)
 * สาธารณะโดยเจตนา · ผิด 5 ครั้งล็อก 15 นาที · ลงประวัติทุกครั้ง — lib/customer-portal-access-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { PORTAL_SESSION_COOKIE } from "@/lib/customer-portal-access";
import { PortalLoginError, loginWithCode, sessionPartner } from "@/lib/customer-portal-access-server";

export const dynamic = "force-dynamic";
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(req: NextRequest) {
  const s = await sessionPartner(supabaseAdmin(), req.cookies.get(PORTAL_SESSION_COOKIE)?.value).catch(() => null);
  return NextResponse.json({ logged_in: !!s, shop: s?.shop ?? null, login_code: s?.loginCode ?? null }, { headers: NO_STORE });
}

export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  try {
    const r = await loginWithCode(supabaseAdmin(), {
      code: body.code, pin: body.pin, remember: body.remember,
      ua: req.headers.get("user-agent"), ip: (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || null,
    });
    const res = NextResponse.json({ ok: true, shop: r.shop, error: null }, { headers: NO_STORE });
    res.cookies.set(PORTAL_SESSION_COOKIE, r.token, {
      httpOnly: true, secure: true, sameSite: "lax", path: "/",
      ...(r.remember ? { expires: new Date(r.expires) } : {}),
    });
    return res;
  } catch (e) {
    if (e instanceof PortalLoginError) return NextResponse.json({ error: e.message }, { status: 401, headers: NO_STORE });
    console.error("[customer-portal/login]", e);
    return NextResponse.json({ error: "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่" }, { status: 500, headers: NO_STORE });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = supabaseAdmin();
  const s = await sessionPartner(admin, req.cookies.get(PORTAL_SESSION_COOKIE)?.value).catch(() => null);
  if (s) await writeAudit(admin, { action: "portal.logout", entityType: "partners_v2", entityId: s.partnerId, actorName: `${s.shop} (รหัสลูกค้า ${s.loginCode})` });
  const res = NextResponse.json({ ok: true, error: null }, { headers: NO_STORE });
  res.cookies.set(PORTAL_SESSION_COOKIE, "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
