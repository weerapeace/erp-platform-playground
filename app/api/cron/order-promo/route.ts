/**
 * /api/cron/order-promo — โหมดโปร: ดึงออเดอร์ Shopee + Lazada ทุก 5 นาที (เจ้าของเลือก 2026-12-16 ข้อ 8 · หน้าย้ายระบบสต๊อก)
 *   ปกติตัวดึงหลัก (/api/cron/tiktok-orders) วิ่งทุก 15 นาที · ช่วงโปรเปิดตัวนี้ให้ดึงถี่ขึ้น กันขายเกินของที่เหลือน้อย
 *   เปิด/ปิด = ui_config order_pull_promo (lib/stock-migration-server setPromo) · หมดเวลาแล้วปิดเอง · ปิดอยู่ = ออกทันที (แทบไม่กินอะไร)
 *   ใช้ตัวดึงทีละร้านตัวเดิม (../../platform-orders/pull-runner) — ไม่มีตัวดึงตัวที่ 2 · TikTok ไม่ต้อง (เข้าแทบทันทีอยู่แล้ว)
 *   ⚠️ อ่านจากร้านอย่างเดียว · ใช้โควตา API ร้านมากขึ้น (ข้อเสียที่เจ้าของรับทราบ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordIdleRun, recordWorkerRun } from "@/lib/ai-office-runs";
import { shopeeConfigured } from "@/lib/shopee";
import { claimPromoRound } from "@/lib/stock-migration-server";
import { getPlatformId } from "../../tiktok-shop/shared";
import { shopeeConnectedBrandIds } from "../../shopee/orders-sync";
import { lazadaConnectedBrandIds } from "../../lazada/orders-sync";
import { pullShop, type PullOutcome } from "../../platform-orders/pull-runner";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;
const ROUND_END_MS = 100_000;
const WINDOW_SEC = 3600;   // ย้อน 1 ชม. — รอบไหนล้ม รอบถัดไป (หรือตัวดึงหลัก ย้อน 3 ชม.) เก็บตก

export async function GET(request: NextRequest) {
  if (!isTrustedCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = supabaseAdmin();
  if (!(await claimPromoRound(admin))) {
    await recordIdleRun(admin, "order-promo", 5, "โหมดโปรปิดอยู่ — รอเปิดจากหน้าย้ายระบบสต๊อก");
    return NextResponse.json({ ok: true, skipped: "promo off / not due" });
  }
  const t0 = Date.now();
  const left = () => ROUND_END_MS - (Date.now() - t0);
  const jobs: { platform: "shopee" | "lazada"; brandId: string }[] = [];
  const spId = shopeeConfigured() ? await getPlatformId(admin, "shopee") : null;
  if (spId) for (const b of await shopeeConnectedBrandIds(admin, spId).catch(() => [] as string[])) jobs.push({ platform: "shopee", brandId: b });
  const lzId = await getPlatformId(admin, "lazada");
  if (lzId) for (const b of await lazadaConnectedBrandIds(admin, lzId).catch(() => [] as string[])) jobs.push({ platform: "lazada", brandId: b });
  const out: PullOutcome[] = [];
  for (const j of jobs) {
    const budget = Math.min(40_000, left() - 5_000);
    if (budget < 5_000) break;
    out.push(await pullShop(admin, { platform: j.platform, brandId: j.brandId, windowSec: WINDOW_SEC, budgetMs: budget }));
  }
  const failed = out.filter((o) => !o.ok);
  await recordWorkerRun(admin, "order-promo", failed.length && failed.length === out.length
    ? { ok: false, error: `ดึงไม่สำเร็จทั้ง ${failed.length} ร้าน: ${failed[0].error ?? "ไม่ทราบสาเหตุ"}` }
    : { ok: true, warn: failed.length > 0, summary: `ดึง ${out.length} ร้าน · ออเดอร์ใหม่ ${out.reduce((n, o) => n + (o.created ?? 0), 0)}${failed.length ? ` · ไม่สำเร็จ ${failed.length} ร้าน` : ""}` });
  return NextResponse.json({ ok: true, pulled: out.map((o) => ({ platform: o.platform, brand_id: o.brand_id, ok: o.ok, created: o.created, updated: o.updated, error: o.error })) });
}
