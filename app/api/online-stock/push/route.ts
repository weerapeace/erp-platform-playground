/**
 * POST /api/online-stock/push { channel_id, code } — "ส่งทดสอบ 1 รหัส" ขึ้นร้านจริง (ข้อ 6 รอบซิงก์)
 *   ⚠️ แตะร้านจริง · ทำได้เฉพาะเมื่อ ONLINE_STOCK_LIVE=1 + ร้านนั้นโหมด "ส่งจริง" · ส่งตามแผน (ยอดในระบบ − รอส่ง − เผื่อ)
 *   สิทธิ์ products.platforms.publish (เท่ากับปุ่มส่งราคาขึ้นร้าน) · audit ที่ตัวส่ง
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { runAutoSend } from "@/lib/online-stock-push-server";
import { liveAllowed, brandLiveAllowed } from "@/lib/online-stock-sync-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.publish"); if (denied) return denied;
  if (!liveAllowed()) return NextResponse.json({ error: "โหมดส่งจริงยังล็อกอยู่ — เจ้าของต้องสั่งเปิดสวิตช์ใหญ่ก่อน" }, { status: 403 });
  let body: { channel_id?: string; code?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  if (!body.channel_id || !UUID_RE.test(body.channel_id) || !body.code) return NextResponse.json({ error: "เลือกร้านและรหัสก่อน" }, { status: 400 });
  const { data: chRow } = await supabaseAdmin().from("stock_sync_channels").select("brand_id").eq("id", body.channel_id).maybeSingle();
  const brandId = (chRow as { brand_id?: string } | null)?.brand_id;
  if (!brandId || !(await brandLiveAllowed(supabaseAdmin(), brandId))) return NextResponse.json({ error: "แบรนด์นี้ยังไม่ยืนยันว่าปิดซิงก์สต็อกใน Zort/BigSeller — ส่งไม่ได้ (กันสองระบบส่งทับกัน)" }, { status: 403 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const r = await runAutoSend(supabaseAdmin(), user?.email ?? "ไม่ทราบ", { channel_id: body.channel_id, code: body.code });
  if (!r.ran) return NextResponse.json({ error: r.reason ?? "ส่งไม่ได้" }, { status: 400 });
  return NextResponse.json(r, { status: r.failed.length && !r.sent ? 502 : 200 });
}
