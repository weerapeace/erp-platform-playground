/**
 * /api/cron/buyer-province — เติม "จังหวัดผู้ซื้อ" ให้ออเดอร์ออนไลน์ (vercel.json ทุก 30 นาที · ตัวทำงานจริง ./fill.ts)
 * เจ้าของเลือก 2026-11-30 (รายงานลูกค้า แบบ A + ข้อ 1 "เก็บจังหวัดอย่างเดียว + ย้อนหลังถึง 15 ต.ค.")
 *   ย้อนหลังครั้งแรก ~3,800 ใบ ใช้หลายรอบจนครบ แล้วตามเก็บใบใหม่ของ Shopee เอง (ตัวดึงหลักของ Shopee ไม่ขอที่อยู่)
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) = ทำงาน · คนมีสิทธิ์ marketing.dashboard.view = ดูสถานะรอบล่าสุด + ค้างกี่ใบ (ไม่ถามร้าน)
 * ⚠️ อ่านจากร้านอย่างเดียว · เก็บแค่ชื่อจังหวัด
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { fillBuyerProvinces, FILL_STATUS_KEY } from "./fill";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "marketing.dashboard.view"); if (denied) return denied; }
  const admin = supabaseAdmin();
  if (!cron) {
    const { data } = await admin.from("ui_config").select("value, updated_at").eq("key", FILL_STATUS_KEY).maybeSingle();
    return NextResponse.json({ ok: true, dry: true, last: (data as { value?: unknown } | null)?.value ?? null, error: null }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const status = await fillBuyerProvinces(admin, 45_000);
    await admin.from("ui_config").upsert({ key: FILL_STATUS_KEY, value: status, updated_at: status.at }, { onConflict: "key" });
    const names: Record<string, string> = { shopee: "Shopee", tiktok: "TikTok", lazada: "Lazada" };
    const parts = Object.entries(status.platforms).map(([p, s]) => `${names[p] ?? p} ${s.found + s.by_postal}/${s.asked}${status.pending[p as keyof typeof status.pending] ? ` (ค้าง ${status.pending[p as keyof typeof status.pending]})` : ""}`);
    const errs = Object.entries(status.platforms).filter(([, s]) => s.error).map(([p, s]) => `${names[p] ?? p}: ${s.error}`);
    await recordWorkerRun(admin, "buyer-province", { ok: true, warn: errs.length > 0, summary: `ได้จังหวัด ${parts.join(" · ") || "—"}${errs.length ? ` ⚠️ ${errs.join(" · ").slice(0, 160)}` : ""}` });
    return NextResponse.json({ ok: true, ...status, error: null });
  } catch (e) {
    console.error("[cron/buyer-province]", e);
    await recordWorkerRun(admin, "buyer-province", { ok: false, error: "เติมจังหวัดผู้ซื้อไม่สำเร็จ" });
    const at = new Date().toISOString();
    await admin.from("ui_config").upsert({ key: FILL_STATUS_KEY, value: { at, error: e instanceof Error ? e.message.slice(0, 200) : "ผิดพลาด" }, updated_at: at }, { onConflict: "key" });
    return NextResponse.json({ ok: false, error: "เติมจังหวัดผู้ซื้อไม่สำเร็จ" }, { status: 500 });
  }
}
