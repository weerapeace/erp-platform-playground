/**
 * /api/cron/customer-files — ลองเก็บไฟล์จากลูกค้าที่ยังค้าง (vercel.json ทุก 5 นาที)
 *   - queued ที่ค้างเกิน 1 นาที (webhook ล้ม/หมดเวลา) → ดึงจากแชตใหม่
 *   - processing ค้างเกิน 10 นาที (เครื่องตายกลางทาง) → กลับเป็น queued
 *   - pending_drive (Drive พัง พักไว้ใน R2) → ลองขึ้น Drive ใหม่ (สูงสุด 20 ครั้ง แล้วเป็น failed + แจ้งในหน้า log)
 *   ไม่มีงานค้าง = query เดียวแล้วจบ · คนกดเอง (customer_files.manage) = ดูจำนวนค้าง ไม่ทำจริง
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { isTrustedCron } from "@/lib/cron-auth";
import { recordIdleRun, recordWorkerRun } from "@/lib/ai-office-runs";
import { finishCustomerFileBatch, loadCustomerFilesSettings, processCustomerFile } from "@/lib/customer-files-server";
import { lineFetcherForGroup } from "@/lib/customer-files-line";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 300;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const admin = supabaseAdmin();
  const minuteAgo = new Date(Date.now() - 60_000).toISOString();
  if (!isTrustedCron(request)) {
    const denied = await guardApi(request, "customer_files.manage"); if (denied) return denied;
    const { count } = await admin.from("customer_file_items").select("id", { count: "exact", head: true }).in("status", ["queued", "pending_drive", "processing"]);
    return NextResponse.json({ dry: true, pending: count ?? 0 }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const stuck = new Date(Date.now() - 10 * 60_000).toISOString();
    await admin.from("customer_file_items").update({ status: "queued", updated_at: new Date().toISOString() }).eq("status", "processing").lt("updated_at", stuck).is("temp_r2_key", null);
    await admin.from("customer_file_items").update({ status: "pending_drive", updated_at: new Date().toISOString() }).eq("status", "processing").lt("updated_at", stuck).not("temp_r2_key", "is", null);
    await admin.from("customer_file_items").update({ status: "failed", last_error: "ลองขึ้น Drive ครบ 20 ครั้งแล้ว — ไฟล์ยังอยู่ในคลัง (เก็บใน R2)" }).eq("status", "pending_drive").gte("attempts", 20);

    const { data: rows } = await admin.from("customer_file_items").select("id, group_id, submission_id, status")
      .in("status", ["queued", "pending_drive"]).lt("updated_at", minuteAgo).order("created_at").limit(30);
    if (!rows?.length) {
      await recordIdleRun(admin, "customer-files", 5, "ไม่มีไฟล์ค้าง");
      return NextResponse.json({ ok: true, done: 0 });
    }

    const st = await loadCustomerFilesSettings(admin);
    const started = Date.now();
    const fetchers = new Map<string, Awaited<ReturnType<typeof lineFetcherForGroup>>>();
    const out: Record<string, number> = {};
    const subs = new Map<string, string>();
    for (const r of rows) {
      if (Date.now() - started > 240_000) break;
      const gk = String(r.group_id ?? "");
      if (!fetchers.has(gk)) fetchers.set(gk, await lineFetcherForGroup(admin, r.group_id as string | null, st.max_mb * 1024 * 1024));
      const res = await processCustomerFile(admin, r.id as string, fetchers.get(gk)!).catch(() => "error");
      out[res] = (out[res] ?? 0) + 1;
      if (r.submission_id && r.status === "queued") subs.set(r.submission_id as string, r.id as string);
    }
    // ไฟล์ที่ webhook เก็บไม่ทัน → แจ้งทีมแทน (ไม่ตอบในกลุ่ม เพราะโทเคนตอบกลับหมดอายุแล้ว)
    for (const [sid] of subs) {
      const { data: last } = await admin.from("customer_file_items").select("id").eq("submission_id", sid).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (last?.id) await finishCustomerFileBatch(admin, sid, last.id as string, null).catch(() => {});
    }
    const summary = Object.entries(out).map(([k, v]) => `${k} ${v}`).join(" · ");
    await recordWorkerRun(admin, "customer-files", { ok: true, summary, warn: (out.failed ?? 0) > 0 });
    return NextResponse.json({ ok: true, ...out, summary });
  } catch (e) {
    const error = e instanceof Error ? e.message : "cron failed";
    await recordWorkerRun(admin, "customer-files", { ok: false, error });
    return NextResponse.json({ ok: false, error }, { status: 500 });
  }
}
