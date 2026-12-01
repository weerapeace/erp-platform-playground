/**
 * PATCH /api/reorder/rules — ค่าตั้งหน้าแนะนำสั่งซื้อ/สั่งผลิต (ข้อ 1 · 2 · 6)
 *   { parent_id, rule: { lead?, safety?, moq?, mode? } | null }  → ตั้งรายรุ่น (null = ลบ กลับไปใช้ค่าเริ่ม)
 *   { default: { lead?, safety?, cover? } }                       → ค่าเริ่มทั้งหน้า
 *   ← { rules, previous } (previous = ค่าก่อนแก้ ส่งกลับมาที่ route นี้ = ย้อนกลับ)
 * สิทธิ์ products.platforms.edit · เก็บที่ ui_config reorder_rules · audit changes:auditDiff
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { REORDER_RULES_KEY, cleanParentRule, setDefaults, setParentRule, type ParentRule, type ReorderDefaults } from "@/lib/reorder";
import { loadReorderRules } from "@/lib/reorder-server";

export const dynamic = "force-dynamic";
const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { parent_id?: string; rule?: ParentRule | null; default?: Partial<ReorderDefaults> };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadReorderRules(admin);
  let next = before; let entityType = "ui_config"; let entityId: string | null = null;
  let oldV: Record<string, unknown>; let newV: Record<string, unknown>; let previous: Record<string, unknown>;

  if (body.default !== undefined) {
    if (!body.default || typeof body.default !== "object") return NextResponse.json({ error: "ค่าเริ่มไม่ถูกต้อง" }, { status: 400 });
    next = setDefaults(before, body.default);
    oldV = { ...before.default }; newV = { ...next.default }; previous = { default: before.default };
  } else {
    if (!body.parent_id || !UUID_RE.test(body.parent_id)) return NextResponse.json({ error: "ไม่พบรุ่นสินค้า" }, { status: 400 });
    if (body.rule && typeof body.rule === "object" && Object.keys(body.rule).length > 0 && !cleanParentRule(body.rule))
      return NextResponse.json({ error: "ค่าที่ตั้งไม่ถูกต้อง (วัน 0–365 · จำนวนขั้นต่ำ 2–100,000)" }, { status: 400 });
    const { data: p } = await admin.from("parent_skus_v2").select("id").eq("id", body.parent_id).maybeSingle();
    if (!p) return NextResponse.json({ error: "ไม่พบรุ่นสินค้า" }, { status: 404 });
    next = setParentRule(before, body.parent_id, body.rule ?? null);
    entityType = "parent_skus_v2"; entityId = body.parent_id;
    oldV = { ...(before.parents[body.parent_id] ?? {}) }; newV = { ...(next.parents[body.parent_id] ?? {}) };
    previous = { parent_id: body.parent_id, rule: before.parents[body.parent_id] ?? null };
  }
  const { error } = await admin.from("ui_config").upsert({ key: REORDER_RULES_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  await writeAuditFor(request, admin, { action: "update", entityType, entityId, metadata: { what: "reorder.rules", changes: auditDiff(oldV, newV) } });
  return NextResponse.json({ rules: next, previous });
}
