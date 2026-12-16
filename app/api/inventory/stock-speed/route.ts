/**
 * ความเร็วขายต่อ SKU สำหรับตัวแนะนำการเก็บบนผังคลัง 3D (lib/warehouse-slotting · lib/warehouse-slotting-server)
 * GET  → { settings } (สิทธิ์ stock.view)
 * POST { action: "picks", ids: string[] }      → { picks: { [sku_id]: SkuPicks }, settings } (stock.view · ไม่มีเงิน)
 * POST { action: "save_settings", settings }   → { settings } (stock.layout_edit · audit changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { loadSkuPicks, loadSpeedSettings, saveSpeedSettings } from "@/lib/warehouse-slotting-server";
import { cleanSpeedSettings, SPEED_SETTINGS_KEY } from "@/lib/warehouse-slotting";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  return NextResponse.json({ settings: await loadSpeedSettings(supabaseAdmin()), error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  if (b.action === "picks") {
    const denied = await guardApi(request, "stock.view"); if (denied) return denied;
    const ids = (Array.isArray(b.ids) ? b.ids : []).filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 3000);
    try {
      const [picks, settings] = await Promise.all([loadSkuPicks(admin, ids), loadSpeedSettings(admin)]);
      return NextResponse.json({ picks, settings, error: null });
    } catch (e) {
      return NextResponse.json({ error: `โหลดยอดขาย/เบิกไม่สำเร็จ ลองใหม่อีกครั้ง (${e instanceof Error ? e.message : String(e)})`, retryable: true }, { status: 503 });
    }
  }
  if (b.action === "save_settings") {
    const denied = await guardApi(request, "stock.layout_edit"); if (denied) return denied;
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const before = await loadSpeedSettings(admin);
    const next = cleanSpeedSettings(b.settings);
    try { await saveSpeedSettings(admin, next); } catch (e) { return NextResponse.json({ error: `บันทึกเกณฑ์ไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}` }, { status: 500 }); }
    await writeAudit(admin, {
      action: "update", entityType: "setting", entityId: SPEED_SETTINGS_KEY, actorId: user?.id ?? null,
      actorName: (typeof b.actor === "string" && b.actor.slice(0, 80)) || user?.email || null,
      metadata: { record_label: "เกณฑ์ความเร็วขาย (ผังคลัง 3D)", changes: auditDiff(before, next) },
    });
    return NextResponse.json({ settings: next, error: null });
  }
  return NextResponse.json({ error: "unknown action" }, { status: 400 });
}
