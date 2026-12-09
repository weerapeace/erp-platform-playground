/**
 * ตั้งค่าช่อง "ต้องมี / ควรมี / ไม่บังคับ" ของหน้านับสต๊อก (สเปก A5) — กติกา lib/stock-count-fill-rules
 *   GET → { rules: FillRules, canEdit }            (stock.view)
 *   PUT { rules: Partial<FillRules> } → { rules }   (stock.count_approve · ลงประวัติ auditDiff)
 * เก็บที่ china_app_settings skey stock_count_fill_rules (ที่เก็บค่าตั้งกลางเดิม)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit, auditDiff } from "@/lib/audit";
import { cleanFillRules, FILL_RULES_KEY, type FillRules } from "@/lib/stock-count-fill-rules";

type Admin = ReturnType<typeof supabaseAdmin>;

async function readRules(admin: Admin): Promise<FillRules> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", FILL_RULES_KEY).maybeSingle();
  return cleanFillRules((data as { sval?: unknown } | null)?.sval);
}

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const [rules, canEdit] = await Promise.all([readRules(admin), apiCan(request, "stock.count_approve")]);
  return NextResponse.json({ rules, canEdit, error: null });
}

export async function PUT(request: NextRequest) {
  const denied = await guardApi(request, "stock.count_approve"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await readRules(admin);
  const next = cleanFillRules({ ...before, ...((body.rules ?? {}) as Record<string, unknown>) });
  const { error } = await admin.from("china_app_settings").upsert({ skey: FILL_RULES_KEY, sval: next, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) return NextResponse.json({ error: "บันทึกการตั้งค่าไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  await writeAudit(admin, {
    action: "update", entityType: "china_app_settings", actorId: user?.id ?? null, actorName: user?.email ?? null,
    metadata: { setting: FILL_RULES_KEY, label: "ช่องต้องมี/ควรมี หน้านับสต๊อก", changes: auditDiff(before, next) },
  });
  return NextResponse.json({ rules: next, error: null });
}
