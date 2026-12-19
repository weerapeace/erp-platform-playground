/**
 * /api/cron/stock-daily — จดยอดสต๊อกบนร้านรายวันลงตาราง sku_stock_daily (vercel.json วันละ 2 รอบ 06:00 + 18:00 เวลาไทย)
 *   สเปกช่องทางขาย ข้อ 1.1 · ข้อเสนอ 2 (เจ้าของอนุมัติ 2026-12-05)
 *   ยอด = ยอดบนร้านแบบเดียวกับหน้าแนะนำสั่ง (shopStockQty: Shopee → TikTok → LINE → Lazada) · 1 แถว = SKU × วัน · จดซ้ำในวันเดียวกัน = เก็บค่าต่ำสุด
 *   ใช้ทำอะไร: สูตรขาย/วัน (lib/reorder demandRate) หักวันที่ของหมดออก เมื่อมีประวัติครบ 7 วัน → จำนวนแนะนำผลิต/สั่งไม่ต่ำเกินจริง
 *   เก็บย้อนหลัง 120 วัน (ลบที่เก่ากว่านั้นทุกรอบ — เป็นข้อมูลจดซ้ำได้ ไม่ใช่เอกสาร)
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) = จด · คนมีสิทธิ์ products.platforms.view = ดูว่าจดไว้กี่วัน (ไม่จด)
 * ⚠️ อ่านจากระบบอย่างเดียว (ข้อมูลร้านที่ดึงมาแล้ว) ไม่ถามร้าน · ไม่แก้สต๊อกที่ไหน
 * พ่วง (2026-12-17 คลังแพลตฟอร์มรอบ 3): ดึงยอดคลัง Shopee ตรงจาก Shopee (อ่านอย่างเดียว) เทียบกับคลังในระบบ → ไม่ตรง = กระดิ่ง (lib/platform-warehouse-reconcile-server) · ทำหลังงานหลัก พังไม่กระทบ
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { loadOnlineStock } from "@/lib/online-stock-server";
import { shopStockQty } from "@/lib/dead-stock";
import { STOCK_DAILY_TABLE } from "@/lib/reorder-server";
import { notifyStaleCounts } from "@/lib/stock-count-round-server";
import { notifyPresaleOverdue } from "@/lib/online-receive-server";
import { pruneOrlLog } from "@/lib/online-receive-line-server";
import { runPlatformWhDaily } from "@/lib/platform-warehouse-reconcile-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 180;   // งานหลัก ~เร็ว + เทียบยอดคลัง Shopee (ถาม Shopee ≤40 วิ)

const KEEP_DAYS = 120;
const bkkDate = (ms: number) => new Date(ms + 7 * 3600_000).toISOString().slice(0, 10);

export async function GET(request: NextRequest): Promise<NextResponse> {
  const cron = isTrustedCron(request);
  if (!cron) { const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied; }
  const admin = supabaseAdmin();
  const today = bkkDate(Date.now());

  if (!cron) {
    const [{ count: todayRows }, { data: first }] = await Promise.all([
      admin.from(STOCK_DAILY_TABLE).select("sku_id", { count: "exact", head: true }).eq("snap_date", today),
      admin.from(STOCK_DAILY_TABLE).select("snap_date").order("snap_date", { ascending: true }).limit(1),
    ]);
    return NextResponse.json({ ok: true, dry: true, today, today_rows: todayRows ?? 0, first_date: (first as { snap_date: string }[] | null)?.[0]?.snap_date ?? null, error: null },
      { headers: { "Cache-Control": "no-store" } });
  }

  // พ่วง: เตือนรอบนับสต๊อกที่เปิดค้างเกิน 7 วัน (กระดิ่งกลาง · วันละครั้งต่อรอบ · lib/stock-count-round-server) — พังก็ไม่กระทบการจดสต๊อก
  await notifyStaleCounts(admin).catch((e) => console.error("[cron/stock-daily] stale counts", e));
  // เปิดขายก่อนตรวจ QC ค้างเกิน 3 วัน → กระดิ่ง QC (lib/online-receive-server · เจ้าของเลือก 2026-12-19 ข้อเสนอ 3)
  await notifyPresaleOverdue(admin).catch((e) => console.error("[cron/stock-daily] presale overdue", e));
  await pruneOrlLog(admin).catch((e) => console.error("[cron/stock-daily] line log prune", e));   // ประวัติข้อความบอทรับของ เก็บ 30 วัน

  try {
    const stock = await loadOnlineStock(admin);
    const fresh = new Map<string, number>();
    for (const r of stock.rows) {
      const s = shopStockQty(r.shops);
      if (s) fresh.set(r.sku_id, Math.round(s.qty));
    }

    // จดซ้ำในวันเดียวกัน = เก็บค่าต่ำสุด (ช่วงไหนของวันที่หมด ถือว่าวันนั้นหมด)
    const existing = new Map<string, number>();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await admin.from(STOCK_DAILY_TABLE).select("sku_id, qty").eq("snap_date", today).range(from, from + 999);
      if (error) throw new Error(error.message);
      for (const r of (data ?? []) as { sku_id: string; qty: number }[]) existing.set(r.sku_id, r.qty);
      if (!data || data.length < 1000) break;
    }
    const rows = [...fresh].map(([sku_id, qty]) => ({ snap_date: today, sku_id, qty: existing.has(sku_id) ? Math.min(existing.get(sku_id)!, qty) : qty }))
      .filter((r) => existing.get(r.sku_id) !== r.qty);
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await admin.from(STOCK_DAILY_TABLE).upsert(rows.slice(i, i + 500), { onConflict: "snap_date,sku_id" });
      if (error) throw new Error(error.message);
    }
    const cutoff = bkkDate(Date.now() - KEEP_DAYS * 86400_000);
    await admin.from(STOCK_DAILY_TABLE).delete().lt("snap_date", cutoff);

    const out = [...fresh.values()].filter((q) => q <= 0).length;
    const pw = await runPlatformWhDaily(admin).catch((e) => { console.error("[cron/stock-daily] platform wh", e); return []; });
    const pwText = pw.map((p) => ` · คลัง ${p.platform}: ${p.error ? `ดึงไม่สำเร็จ (${p.error})` : `${p.skus} SKU ไม่ตรง ${p.mismatch}${p.notified ? " (แจ้งเตือนแล้ว)" : ""}`}`).join("");
    const summary = `จดสต๊อก ${fresh.size.toLocaleString("th-TH")} SKU (หมด ${out.toLocaleString("th-TH")}) · อัปเดต ${rows.length.toLocaleString("th-TH")} แถว${pwText}`;
    await recordWorkerRun(admin, "stock-daily", { ok: true, summary });
    return NextResponse.json({ ok: true, today, skus: fresh.size, out, written: rows.length, platform_wh: pw, error: null });
  } catch (e) {
    console.error("[cron/stock-daily]", e);
    await recordWorkerRun(admin, "stock-daily", { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "จดสต๊อกรายวันไม่สำเร็จ" });
    return NextResponse.json({ ok: false, error: "จดสต๊อกรายวันไม่สำเร็จ" }, { status: 500 });
  }
}
