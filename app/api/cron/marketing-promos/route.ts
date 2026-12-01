/**
 * /api/cron/marketing-promos — ดึงรายการโปรทุกร้าน วันละครั้ง 08:50 เวลาไทย (vercel.json "50 1 * * *")
 *   Shopee (คูปอง · ลดราคา · แฟลชเซล · Bundle · Add-on) + Lazada (คูปอง · Flexi Combo · Flash Sale) + TikTok (ทุกชนิดที่อ่านได้)
 *   แล้วแจ้งเตือนโปรที่จะเริ่ม/จะจบใน 24 ชม. + คูปองใกล้หมด (กฎแจ้งเตือน promo.reminder)
 * เจ้าของเลือก 2026-11-25 (แผนการตลาด รอบ 6 ข้อ 1) · ขยาย 2026-12-01 ศูนย์โปรโมชันทุกร้าน (lib/promo-center-server) · ⚠️ อ่านจากร้านอย่างเดียว
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) · คนมีสิทธิ์ marketing.dashboard.view กด "ดึงตอนนี้" (POST) — หน้าศูนย์โปรใช้ POST /api/promotions
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { notifyPromoReminders, syncAllPromos } from "@/lib/promo-center-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

async function run(cron: boolean): Promise<NextResponse> {
  const admin = supabaseAdmin();
  try {
    const state = await syncAllPromos(admin, { deadline: Date.now() + 45_000 });
    const r = state.results;
    const saved = r.reduce((s, x) => s + (x.saved ?? 0), 0);
    const err = r.flatMap((x) => x.errors ?? [])[0];
    let remind = "";
    if (cron) {
      try { const n = await notifyPromoReminders(admin); if (n.promos) remind = ` · เตือน ${n.promos} โปร`; }
      catch (e) { console.error("[cron/marketing-promos] reminders", e); remind = " · แจ้งเตือนไม่สำเร็จ"; }
    }
    const summary = r.length ? `เก็บโปร ${saved} รายการ (${r.length} ร้าน)${remind}${err ? ` · ${err}` : ""}` : "ยังไม่มีร้านที่เชื่อมไว้";
    if (cron) await recordWorkerRun(admin, "marketing-promos", { ok: true, summary, warn: !!err });
    return NextResponse.json({ ok: true, results: r, summary, error: null });
  } catch (e) {
    console.error("[cron/marketing-promos]", e);
    if (cron) await recordWorkerRun(admin, "marketing-promos", { ok: false, error: "ดึงรายการโปรไม่สำเร็จ" });
    return NextResponse.json({ ok: false, error: "ดึงรายการโปรไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isTrustedCron(request)) return NextResponse.json({ error: "ใช้ POST จากแท็บโปรโมชั่น" }, { status: 401 });
  return run(true);
}
export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "marketing.dashboard.view"); if (denied) return denied;
  return run(false);
}
