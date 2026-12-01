/**
 * 🧹 ลบรูป "ถ่ายจากมือถือ" ที่ค้างเกิน 1 วัน — /api/cron/photo-relay-purge (เจ้าของขอ 2026-12-01)
 *
 * รูปที่มือถือส่งมาแต่ PC ปิดหน้าต่าง QR ไปก่อน จะค้างใน R2 `tmp/photo-relay/<token>/<เวลา ms>-xxx.jpg` (app/api/photo-relay)
 * ทุกวัน (vercel.json) ไล่ทั้งโฟลเดอร์ ลบไฟล์ที่เวลาในชื่อไฟล์เก่ากว่า 24 ชม. · ชื่อไฟล์อ่านเวลาไม่ได้ = ลบด้วย (ไม่ใช่ไฟล์ของระบบนี้)
 * เรียกได้ 2 ทาง: Vercel Cron (lib/cron-auth) หรือคนที่มีสิทธิ์ products.edit (กดทดสอบเอง)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { getR2Binding, r2DeleteObject, r2ListObjects } from "@/lib/r2";
import { recordWorkerRun } from "@/lib/ai-office-runs";
import { relayKeyExpired } from "@/lib/photo-relay";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const PREFIX = "tmp/photo-relay/";
const MAX_PAGES = 20;   // 20 × 1,000 ไฟล์ต่อรอบ — เกินนี้ค้างไว้รอบหน้า

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!isTrustedCron(request)) {
    const denied = await guardApi(request, "products.edit");
    if (denied) return denied;
  }
  const admin = supabaseAdmin();
  try {
    const bucket = await getR2Binding();
    if (!bucket) throw new Error("R2 ไม่พร้อม");
    const now = Date.now();
    let cursor: string | undefined, scanned = 0, deleted = 0, failed = 0;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await r2ListObjects(bucket, { prefix: PREFIX, cursor, limit: 1000 });
      if (!page) throw new Error("ไล่รายชื่อไฟล์ R2 ไม่ได้");
      scanned += page.objects.length;
      for (const o of page.objects) {
        if (!relayKeyExpired(o.key, now)) continue;
        try { await r2DeleteObject(o.key); deleted++; } catch { failed++; }
      }
      if (!page.cursor) break;
      cursor = page.cursor;
    }
    const summary = deleted || failed ? `ลบรูปค้าง ${deleted} ไฟล์${failed ? ` · ลบไม่ได้ ${failed}` : ""} (ตรวจ ${scanned})` : `ไม่มีรูปค้าง (ตรวจ ${scanned})`;
    await recordWorkerRun(admin, "photo-relay-purge", { ok: failed === 0, summary });
    return NextResponse.json({ ok: true, scanned, deleted, failed });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "purge failed";
    await recordWorkerRun(admin, "photo-relay-purge", { ok: false, error: msg });
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
