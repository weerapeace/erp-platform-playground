/**
 * 💸 เกณฑ์ราคาผิดปกติ — /api/platform-catalog/price-rules (เช็กข้ามร้าน › ราคาผิดปกติ › ตั้งเกณฑ์ · เจ้าของเลือก 2026-12-01 ข้อ 2)
 *  GET   (products.platforms.view) → { rules, defaults, can_edit }
 *  PATCH (products.platforms.edit) { min_price?, below_sys_pct?, spread_pct? } → { rules, before } (0 = ปิดเกณฑ์นั้น · ลง audit · ย้อนได้ด้วย PATCH ค่าเดิม)
 *  เก็บใน ui_config platform_price_alert_rules · กติกา lib/platform-price-alert
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { auditDiff, writeAudit } from "@/lib/audit";
import { loadPriceRules } from "@/lib/banned-words-server";
import { DEFAULT_PRICE_RULES, PRICE_RULES_KEY, normalizePriceRules } from "@/lib/platform-price-alert";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.view"); if (denied) return denied;
  return NextResponse.json({ rules: await loadPriceRules(supabaseAdmin()), defaults: DEFAULT_PRICE_RULES, can_edit: await apiCan(request, "products.platforms.edit"), error: null }, { headers: NO_STORE });
}

export async function PATCH(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadPriceRules(admin);
  const rules = normalizePriceRules({ ...before, ...body });
  const { error } = await admin.from("ui_config").upsert({ key: PRICE_RULES_KEY, value: rules, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, { action: "update", entityType: "platform_price_alert_rules", entityId: null, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: { changes: auditDiff(before, rules) } });
  return NextResponse.json({ rules, before, error: null }, { headers: NO_STORE });
}
