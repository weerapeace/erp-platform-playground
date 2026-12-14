/**
 * /api/cron/online-stock — ตัวตั้งเวลาของระบบสต็อกขายออนไลน์ (vercel.json ทุก 30 นาที)
 *   0) เติม SKU ให้รายการออเดอร์ใหม่ตามคู่รหัสที่จับไว้ (ทำเสมอ · lib/sku-match-orders-server)
 *   1) ตัด/คืนคลังออนไลน์อัตโนมัติ — ทำเฉพาะเมื่อเปิดที่แท็บส่งยอดขึ้นร้าน (ปิดเป็นค่าเริ่ม) · lib/online-stock-ledger-server
 *   2) ส่งยอดขึ้นร้าน — ทำเฉพาะเมื่อ ONLINE_STOCK_LIVE=1 และร้านตั้งโหมด "ส่งจริง" · lib/online-stock-push-server · ส่งไม่สำเร็จ = แจ้งกระดิ่งแอดมิน
 *   ปิดทั้งคู่ = ไม่ทำอะไร (เช็กค่าตั้งแล้วจบ) · บันทึกผลรอบ recordWorkerRun "online-stock" (ออฟฟิศทีม AI)
 * เข้าได้: ตัวตั้งเวลา (isTrustedCron) เท่านั้น · คนกดเองใช้ปุ่มในหน้า (/api/online-stock/ledger · /api/online-stock/push)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { loadLedgerSettings, runLedger } from "@/lib/online-stock-ledger-server";
import { runAutoSend, notifyPushFailures } from "@/lib/online-stock-push-server";
import { liveAllowed } from "@/lib/online-stock-sync-server";
import { applyMappingsToOrderItems } from "@/lib/sku-match-orders-server";
import { recordDailyMatch } from "@/lib/stock-migration-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

export async function GET(request: NextRequest) {
  if (!isTrustedCron(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = supabaseAdmin();
  const settings = await loadLedgerSettings(admin);
  const out: Record<string, unknown> = {};
  try {
    // 0) เติม SKU ให้รายการออเดอร์ใหม่ (2 วันล่าสุด) ตามคู่รหัสที่จับไว้ — ทำเสมอ (จับคู่ข้อมูล ไม่แตะสต็อก/ร้าน)
    out.order_items = await applyMappingsToOrderItems(admin, { sinceIso: new Date(Date.now() - 2 * 86400_000).toISOString(), actor: "ระบบ (เติม SKU รายการออเดอร์)" }).catch(() => 0);
    if (settings.enabled) out.ledger = await runLedger(admin, "ระบบ (ตัดคลังออนไลน์อัตโนมัติ)");
    if (liveAllowed()) {
      const r = await runAutoSend(admin, "ระบบ (ส่งยอดขึ้นร้านอัตโนมัติ)");
      out.push = r;
      await notifyPushFailures(admin, r);
    }
    // 3) ย้ายระบบ: เทียบยอดเรากับยอดบนร้านวันละครั้ง (หลัง 07:00 · เฉพาะแบรนด์ที่เริ่มใช้คู่ · อ่านอย่างเดียว · lib/stock-migration-server)
    const mm = await recordDailyMatch(admin).catch((e) => ({ recorded: 0, skipped: (e as Error).message }));
    if (mm.recorded) out.migration_match = mm;
    const summary = !settings.enabled && !liveAllowed() ? `ตัด/ส่งปิดอยู่ · เติม SKU รายการออเดอร์ ${out.order_items ?? 0}` : JSON.stringify(out).slice(0, 300);
    await recordWorkerRun(admin, "online-stock", { ok: true, summary });
    return NextResponse.json({ ok: true, ...out });
  } catch (e) {
    await recordWorkerRun(admin, "online-stock", { ok: false, error: (e as Error).message });
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}
