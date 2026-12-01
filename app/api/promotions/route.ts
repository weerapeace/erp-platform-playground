/**
 * ศูนย์โปรโมชันทุกร้าน — /api/promotions (หน้า /master/promotions · สิทธิ์ products.platforms.view)
 * --------------------------------------------------------------------------
 * GET ?from=YYYY-MM-DD&to=YYYY-MM-DD (ค่าเริ่ม: ย้อน 14 วัน → อีก 45 วัน · เวลาไทย)
 *   → { promos (โปรทุกร้าน + สถานะ + โปรทับกัน + ต่ำกว่าทุน), covers (ชุดเปลี่ยนปกโปร), sync (ผลดึงรอบล่าสุดรายร้าน), with_cost, range }
 *   ต่ำกว่าทุน = เฉพาะคนมีสิทธิ์ products.cost.view (lib/cost-access) · คนอื่น server ไม่ถามทุนเลย (cost = null)
 * POST → ดึงโปรจากทุกร้านตอนนี้ (อ่านอย่างเดียว · ตัวเดียวกับตัวตั้งเวลา /api/cron/marketing-promos) · ล็อกกันกดซ้อน 60 วิ
 * ⚠️ ไม่สร้าง/แก้/ปิดโปรบนร้าน (รอบ 2 จะมีหน้ายืนยันทุกครั้ง)
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { COST_PERM } from "@/lib/cost-access";
import { loadPromoCenter, syncAllPromos } from "@/lib/promo-center-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" };
const isYmd = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d);
const bkkStart = (d: string) => new Date(Date.parse(`${d}T00:00:00+07:00`)).toISOString();
const bkkYmd = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  const sp = request.nextUrl.searchParams;
  const now = Date.now();
  let from = sp.get("from"), to = sp.get("to");
  if (!isYmd(from)) from = bkkYmd(now - 14 * 86400_000);
  if (!isYmd(to)) to = bkkYmd(now + 45 * 86400_000);
  if (from > to) [from, to] = [to, from];
  try {
    const withCost = await apiCan(request, COST_PERM);
    const data = await loadPromoCenter(supabaseAdmin(), { from: bkkStart(from), to: new Date(Date.parse(bkkStart(to)) + 86400_000).toISOString(), withCost, now });
    return NextResponse.json({ ...data, range: { from, to }, now: new Date(now).toISOString() }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/promotions]", e);
    return NextResponse.json({ error: "โหลดรายการโปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

let running = 0;
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  if (Date.now() - running < 60_000) return NextResponse.json({ error: "กำลังดึงโปรอยู่แล้ว รอสักครู่แล้วกดดูใหม่" }, { status: 409 });
  running = Date.now();
  try {
    const state = await syncAllPromos(supabaseAdmin(), { deadline: Date.now() + 45_000 });
    return NextResponse.json({ ok: true, sync: state }, { headers: NO_STORE });
  } catch (e) {
    console.error("[api/promotions POST]", e);
    return NextResponse.json({ error: "ดึงโปรจากร้านไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  } finally { running = 0; }
}
