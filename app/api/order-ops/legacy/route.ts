// ============================================================
// /api/order-ops/legacy — ย้ายข้อมูลจากแอปเก่า + สวิตช์โหมดทดลอง (สเปกข้อ 7.1) · ทุกอย่างต้องสิทธิ์ order_ops.manage
//   GET    = ทดลองย้าย (ไม่เขียนอะไร) → ตัวเลขเทียบ + จับคู่ออเดอร์รายเดือน + ตัวอย่าง
//   POST   = ย้ายจริง (เพิ่มเฉพาะแถวใหม่ · รันซ้ำได้) · ลงประวัติ
//   DELETE = ย้อนการย้าย (แถวที่ยังไม่มีใครแก้ → ถังขยะ) · ลงประวัติ
//   PUT    { trial_mode: boolean } = เปิด/ปิดโหมดทดลอง · ลงประวัติ (ย้อนได้ = สลับกลับ)
// ============================================================

import { NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditChangeMeta, writeAudit } from "@/lib/audit";
import { whoAmI } from "@/lib/order-ops-server";
import { applyLegacyImport, opsTrialMode, planLegacyImport, setOpsTrialMode, undoLegacyImport } from "@/lib/order-ops-legacy-server";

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
    await writeAudit(admin, { action: "undo_import_legacy", entityType: "order_instructions", actorId: me.id, actorName: me.name, metadata: { what: "ย้อนการย้ายข้อมูลจากแอปเก่า (ย้ายลงถังขยะ)", count: r.removed, kept_edited: r.kept_edited } });
    return NextResponse.json(r);
  } catch (e) { return fail(e); }
}

export async function PUT(request: Request) {
  const denied = await guardApi(request, "order_ops.manage");
  if (denied) return denied;
  const admin = supabaseAdmin();
  const body = (await request.json().catch(() => ({}))) as { trial_mode?: unknown };
  if (typeof body.trial_mode !== "boolean") return NextResponse.json({ error: "ค่าที่ส่งมาไม่ถูกต้อง" }, { status: 400 });
  try {
    const me = await whoAmI(request, admin);
    const before = await opsTrialMode(admin);
    await setOpsTrialMode(admin, body.trial_mode);
    await writeAudit(admin, { action: "update", entityType: "order_ops_settings", entityId: "trial_mode", actorId: me.id, actorName: me.name, metadata: { name: "โหมดทดลอง คำสั่งพิเศษ/หลังการขาย", ...auditChangeMeta({ trial_mode: before }, { trial_mode: body.trial_mode }) } });
    return NextResponse.json({ trial_mode: body.trial_mode });
  } catch (e) { return fail(e); }
}
