/**
 * ⚡ /api/automation — หน้า "ระบบอัตโนมัติ" (/master/automation)
 *   GET  → { ready, pending, history }                      สิทธิ์ดู products.view
 *   POST { op: "dry", rule }   → ลองกฎกับเอกสารจริง 30 วันล่าสุด (ไม่แก้ข้อมูล)   สิทธิ์ admin.users
 *   POST { op: "confirm", id } → ยืนยันการ์ดแจ้งเตือน/สร้างงาน/ความเห็น ในนามคนกด   สิทธิ์ products.view · audit automation.confirm
 *   POST { op: "run" }         → ทำตอนนี้ (ไม่ต้องรอ 5 นาที)  สิทธิ์ admin.users
 *   POST { op: "undo", id }    → ย้อน "ทำเลย" (สถานะ = revert ของประตูเดิม ในนามคนกด · สร้างงาน = ปิดงาน) · audit automation.undo
 * กฎเก็บที่ /api/flow-map/steps (scene.chains) ตัวเดียวกับกฎเส้นทางงาน
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { cleanChains } from "@/lib/automation-chain";
import { chainHistory, chainStatus, tryChain, processChainEvents, undoChain, confirmActCard } from "@/lib/automation-chain-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const [st, history] = await Promise.all([chainStatus(admin), chainHistory(admin)]);
    return NextResponse.json({ data: { ...st, history }, error: null });
  } catch (e) {
    console.error("[automation GET]", e);
    return NextResponse.json({ data: null, error: "โหลดข้อมูลระบบอัตโนมัติไม่สำเร็จ" }, { status: 500 });
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: { op?: unknown; rule?: unknown; id?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 }); }
  const admin = supabaseAdmin();
  // ยืนยันการ์ด (แจ้งเตือน/สร้างงาน/ความเห็น) — ใครเห็นแท็บรอยืนยันก็กดได้ ทำในนามคนกด
  if (body.op === "confirm" && typeof body.id === "string") {
    const denied = await guardApi(request, "products.view"); if (denied) return denied;
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (!user) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
    const { data: p } = await admin.from("user_profiles").select("display_name, email").eq("id", user.id).maybeSingle();
    try {
      const r = await confirmActCard(admin, body.id, { id: user.id, name: String(p?.display_name || p?.email || user.email || "—") });
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      await writeAuditFor(request, admin, { action: "automation.confirm", entityType: "automation", entityId: body.id, metadata: { card_id: body.id } });
      return NextResponse.json({ ok: true, error: null });
    } catch (e) { console.error("[automation confirm]", e); return NextResponse.json({ error: "ทำไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 }); }
  }
  const denied = await guardApi(request, "admin.users"); if (denied) return denied;
  try {
    if (body.op === "dry") {
      const rule = cleanChains([body.rule])[0];
      if (!rule) return NextResponse.json({ error: "กฎยังไม่ครบ" }, { status: 400 });
      return NextResponse.json({ data: await tryChain(admin, rule), error: null });
    }
    if (body.op === "run") return NextResponse.json({ data: await processChainEvents(admin), error: null });
    if (body.op === "undo" && typeof body.id === "string") {
      const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
      if (!user) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
      const r = await undoChain(admin, body.id, user.id);
      if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
      await writeAuditFor(request, admin, { action: "automation.undo", entityType: "automation", entityId: body.id, metadata: { audit_id: body.id } });
      return NextResponse.json({ ok: true, error: null });
    }
    return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
  } catch (e) {
    console.error("[automation POST]", e);
    return NextResponse.json({ error: "ทำไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
}
