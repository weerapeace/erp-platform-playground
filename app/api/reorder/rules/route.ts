/**
 * PATCH /api/reorder/rules — ค่าตั้งหน้าแนะนำสั่งซื้อ/สั่งผลิต (ข้อ 1 · 2 · 6)
 *   { parent_id, rule: { lead?, safety?, moq?, mode? } | null }  → ตั้งรายรุ่น (null = ลบ กลับไปใช้ค่าเริ่ม)
 *   { default: { lead?, safety?, cover? } }                       → ค่าเริ่มทั้งหน้า
 *   { parent_id, mode: "make" | "buy" | null }                    → ตั้งแค่ผลิตเอง/ซื้อ รายรุ่น (คงค่าอื่นของรุ่นไว้ · ปุ่มในการ์ดแดชบอร์ด)
 *   { brand_id, mode: "make" | "buy" | null }                     → ผลิตเอง/ซื้อ เดาจากแบรนด์ (แดชบอร์ด v2 ข้อเสนอ 2 · null = ไม่เดา)
 *   ← { rules, previous } (previous = ค่าก่อนแก้ ส่งกลับมาที่ route นี้ = ย้อนกลับ)
 * สิทธิ์ products.platforms.edit · เก็บที่ ui_config reorder_rules · audit changes:auditDiff
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { REORDER_RULES_KEY, cleanParentRule, setBrandMode, setDefaults, setParentRule, type ParentRule, type ReorderDefaults, type SupplyMode } from "@/lib/reorder";
import { loadReorderRules } from "@/lib/reorder-server";

export const dynamic = "force-dynamic";
const UUID_RE = /^[0-9a-f-]{36}$/i;

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { parent_id?: string; rule?: ParentRule | null; default?: Partial<ReorderDefaults>; brand_id?: string; mode?: SupplyMode | null };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadReorderRules(admin);
  let next = before; let entityType = "ui_config"; let entityId: string | null = null;
  let oldV: Record<string, unknown>; let newV: Record<string, unknown>; let previous: Record<string, unknown>;

  if (body.default !== undefined) {
    if (!body.default || typeof body.default !== "object") return NextResponse.json({ error: "ค่าเริ่มไม่ถูกต้อง" }, { status: 400 });
    next = setDefaults(before, body.default);
    oldV = { ...before.default }; newV = { ...next.default }; previous = { default: before.default };
  } else if (body.brand_id !== undefined) {
    if (!body.brand_id || !UUID_RE.test(body.brand_id)) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 400 });
    if (body.mode != null && body.mode !== "make" && body.mode !== "buy") return NextResponse.json({ error: "เลือกได้แค่ ผลิตเอง / ซื้อ" }, { status: 400 });
    const { data: b } = await admin.from("brands").select("id, name").eq("id", body.brand_id).maybeSingle();
    if (!b) return NextResponse.json({ error: "ไม่พบแบรนด์" }, { status: 404 });
    next = setBrandMode(before, body.brand_id, body.mode ?? null);
    entityType = "brands"; entityId = body.brand_id;
    oldV = { brand_mode: before.brands[body.brand_id] ?? null }; newV = { brand_mode: next.brands[body.brand_id] ?? null };
    previous = { brand_id: body.brand_id, mode: before.brands[body.brand_id] ?? null };
  } else {
    if (!body.parent_id || !UUID_RE.test(body.parent_id)) return NextResponse.json({ error: "ไม่พบรุ่นสินค้า" }, { status: 400 });
    if (body.rule && typeof body.rule === "object" && Object.keys(body.rule).length > 0 && !cleanParentRule(body.rule))
      return NextResponse.json({ error: "ค่าที่ตั้งไม่ถูกต้อง (วัน 0–365 · จำนวนขั้นต่ำ 2–100,000)" }, { status: 400 });
    const { data: p } = await admin.from("parent_skus_v2").select("id").eq("id", body.parent_id).maybeSingle();
    if (!p) return NextResponse.json({ error: "ไม่พบรุ่นสินค้า" }, { status: 404 });
    let rule = body.rule ?? null;
    if (body.rule === undefined && body.mode !== undefined) {
      if (body.mode != null && body.mode !== "make" && body.mode !== "buy") return NextResponse.json({ error: "เลือกได้แค่ ผลิตเอง / ซื้อ" }, { status: 400 });
      const cur: ParentRule = { ...(before.parents[body.parent_id] ?? {}) };
      if (body.mode) cur.mode = body.mode; else delete cur.mode;
      rule = Object.keys(cur).length ? cur : null;
    }
    next = setParentRule(before, body.parent_id, rule);
    entityType = "parent_skus_v2"; entityId = body.parent_id;
    oldV = { ...(before.parents[body.parent_id] ?? {}) }; newV = { ...(next.parents[body.parent_id] ?? {}) };
    previous = { parent_id: body.parent_id, rule: before.parents[body.parent_id] ?? null };
  }
  const { error } = await admin.from("ui_config").upsert({ key: REORDER_RULES_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  await writeAuditFor(request, admin, { action: "update", entityType, entityId, metadata: { what: "reorder.rules", changes: auditDiff(oldV, newV) } });
  return NextResponse.json({ rules: next, previous });
}
