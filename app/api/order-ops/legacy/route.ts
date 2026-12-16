// ============================================================
// /api/order-ops/legacy — ย้ายข้อมูลจากแอปเก่า + สวิตช์โหมดทดลอง (สเปกข้อ 7.1) · ทุกอย่างต้องสิทธิ์ order_ops.manage
//   GET    = ทดลองย้าย (ไม่เขียนอะไร) → ตัวเลขเทียบ + จับคู่ออเดอร์รายเดือน + ตัวอย่าง
//   POST   = ย้ายจริง (เพิ่มเฉพาะแถวใหม่ · รันซ้ำได้) · ลงประวัติ
//   DELETE = ย้อนการย้าย (แถวที่ยังไม่มีใครแก้ → ถังขยะ) · ลงประวัติ
//   PUT    { trial_mode: boolean } = เปิด/ปิดโหมดทดลอง · { stock_in: boolean } = สวิตช์รับเข้าสต๊อกตัดสต๊อกจริง · { cut_packed: boolean } = ตัดงานค้างตั้งแต่แพ็กแล้ว · ลงประวัติ (ย้อนได้ = สลับกลับ)
// ============================================================

import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { whoAmI } from "@/lib/order-ops-server";
import { applyLegacyImport, opsCutAtPacked, opsStockInEnabled, opsTrialMode, planLegacyImport, setLegacyLast, setOpsCutAtPacked, setOpsStockInEnabled, setOpsTrialMode, undoLegacyImport } from "@/lib/order-ops-legacy-server";

export const maxDuration = 60;

const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });

export async function GET(request: Request) {
  const denied = await guardApi(request, "order_ops.manage");
  if (denied) return denied;
  try { return NextResponse.json(await planLegacyImport(supabaseAdmin())); } catch (e) { return fail(e); }
}

export async function POST(request: Request) {
  const denied = await guardApi(request, "order_ops.manage");
  if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const me = await whoAmI(request, admin);
    const r = await applyLegacyImport(admin, me.id);
    await setLegacyLast(admin, { kind: "import", at: new Date().toISOString(), by: me.name, count: r.added.instructions + r.added.waitlist + r.added.cases + r.restored.instructions + r.restored.waitlist + r.restored.cases });
    await writeAudit(admin, { action: "import_legacy", entityType: "order_instructions", actorId: me.id, actorName: me.name, metadata: { what: "ย้ายข้อมูลจากแอปเก่า", ...r.added, restored: r.restored.instructions + r.restored.waitlist + r.restored.cases, errors: r.errors.length } });
    return NextResponse.json(r);
  } catch (e) { return fail(e); }
}

export async function DELETE(request: Request) {
  const denied = await guardApi(request, "order_ops.manage");
  if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const me = await whoAmI(request, admin);
    const r = await undoLegacyImport(admin);
    await setLegacyLast(admin, { kind: "undo", at: new Date().toISOString(), by: me.name, count: r.removed });
    await writeAudit(admin, { action: "undo_import_legacy", entityType: "order_instructions", actorId: me.id, actorName: me.name, metadata: { what: "ย้อนการย้ายข้อมูลจากแอปเก่า (ย้ายลงถังขยะ)", count: r.removed, kept_edited: r.kept_edited } });
    return NextResponse.json(r);
  } catch (e) { return fail(e); }
}

export async function PUT(request: Request) {
  const denied = await guardApi(request, "order_ops.manage");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as { trial_mode?: unknown; stock_in?: unknown; cut_packed?: unknown };
  // สวิตช์ "ตัดงานค้างตั้งแต่ร้านแพ็กแล้ว" (งานพิเศษ · 2026-12-16) — ลงประวัติ ย้อนได้ = สลับกลับ
  if (typeof body.cut_packed === "boolean") {
    try {
      const me = await whoAmI(request, admin);
      const before = await opsCutAtPacked(admin);
      await setOpsCutAtPacked(admin, body.cut_packed);
      await writeAudit(admin, { action: "update", entityType: "order_ops_settings", entityId: "cut_at_packed", actorId: me.id, actorName: me.name, metadata: { name: "ตัดงานพิเศษออกจากงานค้างตั้งแต่ร้านแพ็กแล้ว", ...auditChangeMeta({ cut_packed: before }, { cut_packed: body.cut_packed }) } });
      return NextResponse.json({ cut_packed: body.cut_packed });
    } catch (e) { return fail(e); }
  }
  if (typeof body.stock_in === "boolean") {
    try {
      const me = await whoAmI(request, admin);
      const before = await opsStockInEnabled(admin);
      await setOpsStockInEnabled(admin, body.stock_in);
      await writeAudit(admin, { action: "update", entityType: "order_ops_settings", entityId: "stock_in_enabled", actorId: me.id, actorName: me.name, metadata: { name: "รับเข้าสต๊อก ตัดสต๊อกจริง (หลังการขาย)", ...auditChangeMeta({ stock_in: before }, { stock_in: body.stock_in }) } });
      return NextResponse.json({ stock_in: body.stock_in });
    } catch (e) { return fail(e); }
  }
  if (typeof body.trial_mode !== "boolean") return NextResponse.json({ error: "ค่าที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  try {
    const me = await whoAmI(request, admin);
    const before = await opsTrialMode(admin);
    await setOpsTrialMode(admin, body.trial_mode);
    await writeAudit(admin, { action: "update", entityType: "order_ops_settings", entityId: "trial_mode", actorId: me.id, actorName: me.name, metadata: { name: "โหมดทดลอง คำสั่งพิเศษ/หลังการขาย", ...auditChangeMeta({ trial_mode: before }, { trial_mode: body.trial_mode }) } });
    return NextResponse.json({ trial_mode: body.trial_mode });
  } catch (e) { return fail(e); }
}
