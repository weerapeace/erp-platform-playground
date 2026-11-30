/**
 * PATCH /api/online-stock/rules — ตั้งจุดเตือนใกล้หมด (หน้าสต็อกขายออนไลน์ · ข้อเสนอ 3)
 *   { parent_id, low_at }  → ตั้งรายรุ่น (low_at = null → กลับไปใช้ค่าเริ่ม)
 *   { default: n }         → เปลี่ยนค่าเริ่มของทุกรุ่นที่ไม่ได้ตั้งเอง
 *   ← { rules, previous } (previous = ค่าก่อนแก้ ไว้ให้ปุ่ม "ย้อนกลับ" ส่งกลับมา)
 * สิทธิ์ products.platforms.edit · เก็บที่ ui_config online_stock_low_rules · audit changes:auditDiff
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { LOW_RULES_KEY, LOW_AT_MAX, setDefaultLowAt, setParentLowAt } from "@/lib/online-stock";
import { loadLowRules } from "@/lib/online-stock-server";

export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f-]{36}$/i;
const validQty = (v: unknown) => v === null || (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= LOW_AT_MAX);

export async function PATCH(request: NextRequest) {
  const denied = await guardApi(request, "products.platforms.edit"); if (denied) return denied;
  let body: { parent_id?: string; low_at?: number | null; default?: number };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const before = await loadLowRules(admin);
  let next = before; let entityId: string | null = null; let field: string; let oldV: unknown; let newV: unknown;
  if (body.default !== undefined) {
    if (body.default === null || !validQty(body.default)) return NextResponse.json({ error: `จุดเตือนต้องเป็นจำนวนเต็ม 0–${LOW_AT_MAX}` }, { status: 400 });
    next = setDefaultLowAt(before, Number(body.default));
    field = "default"; oldV = before.default; newV = next.default;
  } else {
    if (!body.parent_id || !UUID_RE.test(body.parent_id)) return NextResponse.json({ error: "ไม่พบรุ่นสินค้า" }, { status: 400 });
    if (body.low_at === undefined || !validQty(body.low_at)) return NextResponse.json({ error: `จุดเตือนต้องเป็นจำนวนเต็ม 0–${LOW_AT_MAX} หรือว่างไว้` }, { status: 400 });
    const { data: p } = await admin.from("parent_skus_v2").select("id").eq("id", body.parent_id).maybeSingle();
    if (!p) return NextResponse.json({ error: "ไม่พบรุ่นสินค้า" }, { status: 404 });
    next = setParentLowAt(before, body.parent_id, body.low_at === null ? null : Number(body.low_at));
    entityId = body.parent_id; field = "low_at"; oldV = before.parents[body.parent_id] ?? null; newV = next.parents[body.parent_id] ?? null;
  }
  const { error } = await admin.from("ui_config").upsert({ key: LOW_RULES_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  await writeAuditFor(request, admin, {
    action: "update", entityType: entityId ? "parent_skus_v2" : "ui_config", entityId,
    metadata: { what: "online_stock.low_at", changes: auditDiff({ [field]: oldV }, { [field]: newV }) },
  });
  return NextResponse.json({ rules: next, previous: field === "default" ? { default: oldV } : { parent_id: entityId, low_at: oldV } });
}
