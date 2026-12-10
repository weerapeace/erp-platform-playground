/** ของใช้ร่วม API ลูกค้า /api/lay/[slug]/* — เช็กคุกกี้ลิงก์ทุกครั้ง (ไม่ใช้ล็อกอิน ERP) */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { layCookieName, layLinkFromRequest, type LinkRow } from "@/lib/fabric-lay-customer-server";

export type LayCtx = { params: Promise<{ slug: string }> };
export const layBad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

/** null = ส่ง 401 (ฝั่งหน้าจอจะพาไปหน้าใส่รหัส/หมดอายุ) */
export async function requireLink(request: NextRequest, slug: string): Promise<LinkRow | null> {
  return layLinkFromRequest(supabaseAdmin(), slug, request.cookies.get(layCookieName(slug))?.value);
}
export const needLogin = () => layBad("หมดเวลาใช้งาน — ใส่รหัสใหม่", 401);
