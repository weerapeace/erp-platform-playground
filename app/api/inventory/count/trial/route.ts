/**
 * โหมดทดลองนับ (เจ้าของเลือก 2026-12-16 ข้อ 1.1-1.3) — กติกา lib/stock-count-trial.ts
 *
 * GET  ?id=<count_id>                         → { session, health }  รายงานสุขภาพระบบ                 stock.view
 * POST { action: "log", count_id, events[] }  → บันทึกเหตุการณ์ (สแกนติด/ไม่ติด · เลือกเอง · เข้าช่อง)   stock.view
 *        รอบที่ไม่ใช่ทดลอง = ไม่บันทึก (ok:false) ไม่ error — หน้าจอส่งแบบไม่รอผล
 * POST { action: "convert", count_id, to_real } → เปลี่ยนเป็นรอบจริง (ถ่ายยอดระบบใหม่) / กลับเป็นทดลอง      stock.adjust
 *        ทำได้เฉพาะรอบที่กำลังนับ · ลง audit
 * ล้างรอบทดลองทิ้ง = action "cancel" เดิมของ /api/inventory/count (ยกเลิก ไม่ลบ · เปิดกลับได้ด้วย "reopen")
 * เปิดรอบทดลอง = /api/inventory/count action "open" | "open_scope" + trial: true
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { cleanTrialEvents } from "@/lib/stock-count-trial";
import { trialHealthOf } from "@/lib/stock-count-trial-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const UUID = /^[0-9a-f-]{36}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return bad("ไม่พบรอบนับ");
  try {
    const r = await trialHealthOf(supabaseAdmin(), id);
    if (!r) return bad("ไม่พบรอบนับ", 404);
    return NextResponse.json({ ...r, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return bad(e instanceof Error ? `โหลดรายงานไม่ได้: ${e.message}` : "โหลดรายงานไม่ได้", 500);
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const action = String(body.action ?? "");
  const countId = typeof body.count_id === "string" ? body.count_id : "";
  if (!UUID.test(countId)) return bad("ไม่พบรอบนับ");
  const admin = supabaseAdmin();

  if (action === "log") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const events = cleanTrialEvents(body.events);
    if (!events.length) return NextResponse.json({ ok: true, error: null });
    const { data, error } = await admin.rpc("erp_stock_count_trial_log", { p_count_id: countId, p_events: events });
    if (error) return bad("บันทึกไม่สำเร็จ", 500);
    return NextResponse.json({ ok: data === true, error: null });
  }

  if (action === "convert") {
    const denied = await guardApi(request, "stock.adjust"); if (denied) return denied;
    const toReal = body.to_real === true;
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const actor = user?.email ?? null;
    const { data: before } = await admin.from("erp_stock_counts").select("count_no, is_trial, status").eq("id", countId).maybeSingle();
    if (!before) return bad("ไม่พบรอบนับ", 404);
    const { data, error } = await admin.rpc("erp_stock_count_trial_convert", { p_count_id: countId, p_to_real: toReal, p_actor: actor });
    if (error) return bad(error.message);
    await writeAudit(admin, {
      action: toReal ? "count_trial_to_real" : "count_real_to_trial", entityType: "erp_stock_counts", entityId: countId, actorId: user?.id ?? null, actorName: actor,
      metadata: { count_no: (before as { count_no: string | null }).count_no, refreshed: (data as { refreshed?: number } | null)?.refreshed ?? 0,
        changes: auditDiff({ is_trial: (before as { is_trial: boolean }).is_trial }, { is_trial: !toReal }) },
    });
    return NextResponse.json({ ok: true, refreshed: (data as { refreshed?: number } | null)?.refreshed ?? 0, error: null });
  }

  return bad("ไม่รู้จัก action");
}
