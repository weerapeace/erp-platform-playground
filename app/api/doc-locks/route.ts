/**
 * 🔒 พิมพ์แล้วล็อก / ปลดล็อก (ของกลาง · กติกา lib/doc-print-lock.ts)
 *   GET  ?doc_type=quotation&doc_id=<id>          → { state, history: [พิมพ์ + ปลด/ล็อกกลับ ล่าสุดก่อน] }
 *   GET  ?doc_type=quotation&ids=a,b,c            → { states: { id: state } }  (ตารางรายการ ≤500)
 *   POST { doc_type, doc_id, doc_no?, action: "unlock" | "relock", reason? }
 *        unlock ต้องมีเหตุผล · ทั้งสองอย่างต้องมีสิทธิ์ sales.unlock_printed · ลง audit log
 * ตาราง: doc_print_unlocks + print_logs (service role)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { isLockDocType, LOCK_DOC_LABEL, LOCK_DOC_VIEW_PERM, UNLOCK_PERM, UNLOCK_REASON_MAX } from "@/lib/doc-print-lock";
import { docLockState, docLockStatesOf } from "@/lib/doc-print-lock-server";

export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const sp = new URL(request.url).searchParams;
  const docType = sp.get("doc_type");
  if (!isLockDocType(docType)) return bad("ชนิดเอกสารไม่ถูกต้อง");
  const denied = await guardApi(request, LOCK_DOC_VIEW_PERM[docType]); if (denied) return denied;
  const admin = supabaseAdmin();
  try {
    const ids = (sp.get("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    if (ids.length) {
      if (ids.length > 500) return bad("ขอทีละไม่เกิน 500 ใบ");
      const m = await docLockStatesOf(admin, docType, ids);
      return NextResponse.json({ states: Object.fromEntries(m) });
    }
    const docId = (sp.get("doc_id") ?? "").trim();
    if (!docId) return bad("ระบุ doc_id");
    const [state, prints, events] = await Promise.all([
      docLockState(admin, docType, docId),
      admin.from("print_logs").select("printed_at, printed_by_name, variant").eq("doc_type", docType).eq("doc_id", docId).order("printed_at", { ascending: false }).limit(50),
      admin.from("doc_print_unlocks").select("action, reason, actor_name, created_at").eq("doc_type", docType).eq("doc_id", docId).order("created_at", { ascending: false }).limit(50),
    ]);
    const history = [
      ...((prints.data ?? []) as { printed_at: string; printed_by_name: string | null }[]).map((p) => ({ kind: "print" as const, at: p.printed_at, by: p.printed_by_name, reason: null })),
      ...((events.data ?? []) as { action: "unlock" | "relock"; reason: string | null; actor_name: string | null; created_at: string }[]).map((e) => ({ kind: e.action, at: e.created_at, by: e.actor_name, reason: e.reason })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    return NextResponse.json({ state, history });
  } catch (e) {
    console.error("[doc-locks] GET", e instanceof Error ? e.message : e);
    return bad("โหลดสถานะล็อกไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const body = await request.json().catch(() => null) as { doc_type?: unknown; doc_id?: unknown; doc_no?: unknown; action?: unknown; reason?: unknown } | null;
  if (!body || !isLockDocType(body.doc_type)) return bad("ชนิดเอกสารไม่ถูกต้อง");
  const docType = body.doc_type;
  const denied = await guardApi(request, UNLOCK_PERM); if (denied) return denied;
  const docId = typeof body.doc_id === "string" ? body.doc_id.trim() : "";
  if (!docId) return bad("ระบุใบที่จะปลดล็อก");
  const action = body.action === "relock" ? "relock" : body.action === "unlock" ? "unlock" : null;
  if (!action) return bad("action ต้องเป็น unlock หรือ relock");
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, UNLOCK_REASON_MAX) : "";
  if (action === "unlock" && !reason) return bad("ใส่เหตุผลที่ปลดล็อกก่อน");
  const docNo = typeof body.doc_no === "string" ? body.doc_no.slice(0, 80) : null;

  const admin = supabaseAdmin();
  const before = await docLockState(admin, docType, docId);
  if (action === "unlock" && !before.locked) return bad(before.printed ? "ใบนี้ปลดล็อกอยู่แล้ว" : "ใบนี้ยังไม่ได้พิมพ์ ไม่ได้ล็อก");
  if (action === "relock" && !before.unlocked) return bad("ใบนี้ล็อกอยู่แล้ว");

  const actor = await requestActor(supabaseFromRequest(request));
  const { error } = await admin.from("doc_print_unlocks").insert({
    doc_type: docType, doc_id: docId, doc_no: docNo, action, reason: reason || null, actor_id: actor.id, actor_name: actor.name,
  });
  if (error) { console.error("[doc-locks] insert", error.message); return bad("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", 500); }
  await writeAudit(admin, {
    action: action === "unlock" ? "unlock_printed" : "relock_printed",
    entityType: docType === "quotation" ? "erp_playground_quote" : docType === "so_round" ? "so_delivery_round" : "so_order",
    entityId: docId, actorId: actor.id, actorName: actor.name,
    metadata: {
      doc_no: docNo, doc_label: LOCK_DOC_LABEL[docType], reason: reason || null,
      changes: [{ field: "print_lock", label: "ล็อกหลังพิมพ์", old: action === "unlock" ? "ล็อก" : "ปลดล็อก", new: action === "unlock" ? "ปลดล็อก" : "ล็อก" }],
    },
  });
  const state = await docLockState(admin, docType, docId);
  return NextResponse.json({ ok: true, state });
}
