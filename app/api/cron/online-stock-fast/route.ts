/**
 * /api/cron/online-stock-fast — ส่งยอดขึ้นร้าน "ทันทีเมื่อมีออเดอร์ใหม่" (ตัวจับคู่สินค้า ข้อ 4 · เจ้าของเลือก 2026-12-01)
 *   vercel.json ทุก 2 นาที · ทำงานเฉพาะเมื่อสวิตช์ใหญ่ ONLINE_STOCK_LIVE=1 (ไม่งั้นจบทันที ไม่อ่านฐานข้อมูล)
 *   มีออเดอร์ใหม่ (ไม่ใช่จากเมล) ตั้งแต่รอบก่อน → ส่งยอดเฉพาะร้านโหมด "ส่งจริง" ของแบรนด์ที่ปลดล็อกแล้ว (runAutoSend เดิม · ไม่ส่งยอดเดิมซ้ำ)
 *   ไม่มีออเดอร์ใหม่ = จดเวลาแล้วจบ · ความเร็วจริงขึ้นกับตัวดึงออเดอร์ของแต่ละร้าน (Shopee/Lazada ราว 15 นาที · TikTok แจ้งทันที)
 *   รอบเต็มทุก 10 นาทียังอยู่ที่ /api/cron/online-stock
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isTrustedCron } from "@/lib/cron-auth";
import { liveAllowed } from "@/lib/online-stock-sync-server";
import { runAutoSend, notifyPushFailures } from "@/lib/online-stock-push-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;
const SEEN_KEY = "online_stock_fast_seen";

export async function GET(request: NextRequest) {
  if (!isTrustedCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!liveAllowed()) return NextResponse.json({ ok: true, skipped: "สวิตช์ใหญ่ปิดอยู่" });
  const admin = supabaseAdmin();
  const { data: seenRow } = await admin.from("ui_config").select("value").eq("key", SEEN_KEY).maybeSingle();
  const seen = typeof (seenRow as { value?: { at?: string } } | null)?.value?.at === "string" ? (seenRow as { value: { at: string } }).value.at : new Date(Date.now() - 5 * 60_000).toISOString();
  const now = new Date().toISOString();
  const { data: fresh } = await admin.from("platform_orders").select("id").gt("created_at", seen).or("source.is.null,source.neq.email").limit(1);
  await admin.from("ui_config").upsert({ key: SEEN_KEY, value: { at: now }, updated_at: now }, { onConflict: "key" });
  if (!fresh?.length) return NextResponse.json({ ok: true, new_orders: 0 });
  const r = await runAutoSend(admin, "ระบบ (ส่งยอดทันทีเมื่อมีออเดอร์ใหม่)");
  await notifyPushFailures(admin, r);
  return NextResponse.json({ ok: true, new_orders: true, ...r });
}
