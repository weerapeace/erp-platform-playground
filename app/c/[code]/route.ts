/**
 * ลิงก์สั้นโดเมนบริษัท เฉพาะพอร์ทัลลูกค้า: isgtrading.com/c/<code> → ลิงก์ QR รายร้าน (LIFF) — เจ้าของขอ 2026-12-03
 *   ใช้ตารางลิงก์สั้นกลางตัวเดิม (short_links + นับคลิกด้วย RPC short_link_hit เหมือน /go/ ของเว็บร้าน)
 *   เปิดได้เฉพาะลิงก์ที่ปลายทางเป็นพอร์ทัลลูกค้า (isPortalTarget) — ลิงก์สั้นอื่นตอบ "ไม่พบ" กันโดเมนบริษัทพาไปเว็บอื่น
 * ⚠️ สาธารณะโดยเจตนา (ลูกค้ากดจากไลน์/สแกน) — คืนแค่การพาไปปลายทาง ไม่มีข้อมูลภายใน · ห้าม cache (นับทุกคลิก)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { SHORT_CODE_RE, cleanTargetUrl, shortLinkSourceOf } from "@/lib/short-links";
import { isPortalTarget } from "@/lib/customer-portal-hub";

export const dynamic = "force-dynamic";

const notFound = () => new NextResponse(
  `<!doctype html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ไม่พบลิงก์</title></head>`
  + `<body style="font-family:sans-serif;padding:40px 20px;text-align:center;color:#334155"><h2>ลิงก์นี้ใช้ไม่ได้แล้ว</h2><p>ขอลิงก์ใหม่จากพนักงานขาย หรือทักแชตไลน์บริษัทได้เลย</p></body></html>`,
  { status: 404, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
);

export async function GET(request: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code: raw } = await ctx.params;
  const code = decodeURIComponent(raw ?? "").trim().toLowerCase();
  if (!SHORT_CODE_RE.test(code)) return notFound();
  const admin = supabaseAdmin();
  const { data: row } = await admin.from("short_links").select("target_url,is_active,deleted_at").eq("code", code).maybeSingle();
  const r = row as { target_url?: string; is_active?: boolean; deleted_at?: string | null } | null;
  if (!r || r.is_active === false || r.deleted_at || !isPortalTarget(r.target_url)) return notFound();
  const source = shortLinkSourceOf(request.headers.get("user-agent"), { qr: request.nextUrl.searchParams.get("q") === "1", referer: request.headers.get("referer") });
  const { data } = await admin.rpc("short_link_hit", { p_code: code, p_source: source });
  const url = cleanTargetUrl(data) ?? cleanTargetUrl(r.target_url);
  if (!url || !isPortalTarget(url)) return notFound();
  return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "no-store" } });
}
