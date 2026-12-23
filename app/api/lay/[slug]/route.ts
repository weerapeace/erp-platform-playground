/**
 * ✂️ โหมดลูกค้าวางผ้า — เข้าใช้ (สาธารณะ · ไม่ต้องล็อกอิน ERP)
 * GET    → { data: { state: none|off|expired|login|in, label, … } } (ยังไม่เข้า: gate = ผ้าของร้านที่สุ่มมาโชว์ รูป+ขนาดเท่านั้น · gate_look = แบบหน้าที่ตั้งไว้)
 * POST   { code } → ใส่รหัส (ใช้ได้ครั้งเดียว) → ตั้งคุกกี้ lay_cs_<slug> ถึงวันหมดอายุของลิงก์
 * DELETE → ออกจากระบบ (ลบคุกกี้)
 * กติกา lib/fabric-lay-customer(-server) · audit ทุกครั้งที่เข้า/ผิด/ล็อก
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { LayUserError, gateFabrics, layCookieName, loadTour, loginLink, sessionLink } from "@/lib/fabric-lay-customer-server";
import { layBad, type LayCtx } from "./_ctx";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const { slug } = await ctx.params;
  const s = await sessionLink(supabaseAdmin(), slug, request.cookies.get(layCookieName(slug))?.value);
  if (s.state === "none") return layBad("ไม่พบลิงก์นี้ — ตรวจลิงก์ที่ได้รับอีกครั้ง", 404);
  if (s.state !== "in") return NextResponse.json({ data: { state: s.state, label: s.label, renew_requested: s.renewRequested, locked_until: s.locked ?? null, code_len: s.codeLen ?? null, ...await gateFabrics(supabaseAdmin()) }, error: null });
  const l = s.link;
  const tour = await loadTour(supabaseAdmin());
  return NextResponse.json({ data: { state: "in", label: l.label, label_en: l.label_en, expires_at: l.expires_at, ai_quota: l.ai_quota, ai_used: l.ai_used, pattern_count: l.pattern_ids.length, tour }, error: null });
}

export async function POST(request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const { slug } = await ctx.params;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return layBad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  try {
    const r = await loginLink(supabaseAdmin(), slug, { code: body.code, ua: request.headers.get("user-agent"), ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null });
    const res = NextResponse.json({ data: { state: "in", label: r.link.label }, error: null });
    res.cookies.set(layCookieName(slug), r.token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", expires: new Date(r.expires) });
    return res;
  } catch (e) { return layBad(e instanceof LayUserError ? e.message : "เข้าใช้งานไม่สำเร็จ กรุณาลองใหม่", e instanceof LayUserError ? 400 : 500); }
}

export async function DELETE(_request: NextRequest, ctx: LayCtx): Promise<NextResponse> {
  const { slug } = await ctx.params;
  const res = NextResponse.json({ data: { ok: true }, error: null });
  res.cookies.set(layCookieName(slug), "", { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}
