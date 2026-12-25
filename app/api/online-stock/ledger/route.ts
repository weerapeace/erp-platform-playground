/**
 * ตัด/คืนคลังออนไลน์อัตโนมัติ (แท็บส่งยอดขึ้นร้าน · ข้อ 3 รอบซิงก์)
 *   GET  → { settings, preview: ถ้ารันตอนนี้จะตัดกี่ออเดอร์/คืนกี่รายการ + ตัวอย่าง, counted } · สิทธิ์ stock.view
 *   POST { action: "enable" | "disable", returns? } → เปิด/ปิด (เปิด = จดเวลา + ออเดอร์ค้างตอนนี้) · สิทธิ์ stock.adjust · audit changes
 *   POST { action: "run" } → รันตอนนี้ (เฉพาะเมื่อเปิดอยู่) · สิทธิ์ stock.adjust
 * ⚠️ แตะยอดคลังออนไลน์ในระบบ (ไม่แตะร้าน) · ปิดเป็นค่าเริ่ม — เปิดหลังนับตั้งยอดเสร็จ
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { previewLedger, setLedgerEnabled, runLedger } from "@/lib/online-stock-ledger-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const denied = await guardApi(request, "stock.view"); if (denied) return denied;
  try {
    const p = await previewLedger(supabaseAdmin());
    return NextResponse.json({
      settings: { ...p.settings, inflight: p.settings.inflight.length }, counted: p.counted, inflight_now: p.inflight_now,
      ship: { orders: p.ship.orders, lines: p.ship.lines.length, sample: p.ship.lines.slice(0, 30), skipped: p.ship.skipped.length, skipped_sample: p.ship.skipped.slice(0, 20) },
      returns: { lines: p.returns.length, sample: p.returns.slice(0, 20) },
      swaps: { lines: p.swaps.length },
    });
  } catch (e) {
    console.error("[online-stock/ledger]", e);
    return NextResponse.json({ error: "โหลดไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardApi(request, "stock.adjust"); if (denied) return denied;
  let body: { action?: string; returns?: boolean };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = user?.email ?? "ไม่ทราบ";
  try {
    if (body.action === "enable" || body.action === "disable") {
      const { before, after } = await setLedgerEnabled(admin, body.action === "enable", actor, typeof body.returns === "boolean" ? body.returns : undefined);
      await writeAuditFor(request, admin, { action: "update", entityType: "ui_config", entityId: null, metadata: { what: "online_stock.ledger", changes: auditDiff({ enabled: before.enabled, from: before.from, returns: before.returns }, { enabled: after.enabled, from: after.from, returns: after.returns }), inflight: after.inflight.length } });
      return NextResponse.json({ settings: { ...after, inflight: after.inflight.length } });
    }
    if (body.action === "run") return NextResponse.json(await runLedger(admin, actor));
    return NextResponse.json({ error: "คำสั่งไม่ถูกต้อง" }, { status: 400 });
  } catch (e) {
    console.error("[online-stock/ledger POST]", e);
    return NextResponse.json({ error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
