/**
 * GET /api/tv/feed?k=<โทเคนทีวี> — ข้อมูลทุกจอให้หน้าทีวี (/tv) · ทีวีเรียกทุก ~60 วินาที
 *   ไม่ต้องล็อกอิน · โทเคน = อ่านอย่างเดียว (เส้นนี้เส้นเดียวที่รับโทเคน · ไม่มีเส้นไหนให้โทเคนเขียนข้อมูล)
 *   ทุกครั้งที่เรียก = สัญญาณ "ทีวียังทำงานอยู่" (จดเวลาเห็นล่าสุด → ใช้แจ้ง Discord เมื่อหลุด)
 *   ข้อมูล = buildTvFeed (lib/tv-dashboard-server) → DeptSummary ก้อนเดียวกับ /status/<แผนก>
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { clientIp, hitRateLimit } from "@/lib/rate-limit";
import { buildTvFeed, deviceByToken, touchDevice } from "@/lib/tv-dashboard-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const ip = clientIp(request);
  if (!(await hitRateLimit("tv-feed:ip", ip || "none", 20, 60))) {
    return NextResponse.json({ error: "เรียกถี่เกินไป รอสักครู่" }, { status: 429, headers: NO_STORE });
  }
  const token = request.nextUrl.searchParams.get("k") ?? request.headers.get("x-tv-key") ?? "";
  const admin = supabaseAdmin();
  const { device, state } = await deviceByToken(admin, token);
  if (state === "revoked") return NextResponse.json({ error: "ลิงก์ทีวีนี้ถูกยกเลิกแล้ว — ขอลิงก์ใหม่จากหน้าตั้งค่าทีวี", code: "revoked" }, { status: 403, headers: NO_STORE });
  if (!device) return NextResponse.json({ error: "ลิงก์ทีวีไม่ถูกต้อง", code: "unknown" }, { status: 401, headers: NO_STORE });
  await touchDevice(admin, device, ip, request.headers.get("user-agent")).catch(() => { /* จดเวลาไม่ได้ ไม่ทำให้จอดับ */ });
  try {
    const feed = await buildTvFeed(admin, { device });   // ค่ากลาง + หัวข้อที่เครื่องนี้ตั้งเอง
    return NextResponse.json({ data: { ...feed, device: { id: device.id, name: device.name } } }, { headers: NO_STORE });
  } catch (e) {
    console.error("[tv/feed]", e);
    return NextResponse.json({ error: "โหลดข้อมูลไม่สำเร็จ กำลังลองใหม่" }, { status: 503, headers: NO_STORE });
  }
}
