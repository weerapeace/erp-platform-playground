/**
 * POST /api/line-tasks — หน้าเล็ก "งานของฉัน" ในไลน์ (LIFF /a?me=tasks) · ไม่ใช้การล็อกอินเว็บ (ไม่มี guardApi)
 * ทุกคำขอต้องมี id_token ของ LINE → ตรวจกับ LINE ทุกครั้ง → บัญชี ERP ที่ผูกไลน์ → สิทธิ์เท่าบัญชีนั้น (lib/line-task-view-server)
 * body: { id_token, op, ... }
 *   op=list                                  → { gate } | { me, items, counts }
 *   op=detail     task_id                    → รายละเอียด + รูป + สินค้า + ความพร้อม + ปุ่มที่กดได้
 *   op=transition task_id, to, reason?, photos?  → เปลี่ยนสถานะงาน (ตัวแก้กลาง updateCreativeTask) · คืน undo {from,to}
 *   op=undo       task_id, from, to          → ย้อนที่ตัวเองเพิ่งเปลี่ยน (≤ 10 นาที)
 *   op=claim      task_id                    → รับงาน
 *   op=subtask    task_id, subtask_id, to, reason?, photos?  → งานย่อย (ตัวแก้กลาง updateCreativeSubtask)
 *   op=photo_remove task_id, key             → เอารูปประกอบที่เพิ่งแนบออก
 * รูปประกอบ = POST /api/line-tasks/photo (multipart)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import {
  lineTaskAuth, lineTaskClaim, lineTaskDetail, lineTaskList, lineTaskPhotoRemove, lineTaskTransition, lineTaskUndo, lineSubtaskSet,
} from "@/lib/line-task-view-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const str = (v: unknown) => (typeof v === "string" ? v.trim().slice(0, 120) : "");
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const ok = (data: unknown) => NextResponse.json({ data, error: null }, { headers: { "Cache-Control": "no-store" } });

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const admin = supabaseAdmin();
  let auth;
  try { auth = await lineTaskAuth(admin, body.id_token); }
  catch (e) { return fail(e instanceof Error ? e.message : "ยืนยันบัญชี LINE ไม่สำเร็จ", 401); }
  if (!auth.ok) return ok({ gate: auth.gate });
  const c = auth.ctx;
  const taskId = str(body.task_id);
  try {
    switch (str(body.op)) {
      case "list": { const r = await lineTaskList(c); return "error" in r ? fail("โหลดงานไม่สำเร็จ ลองใหม่อีกครั้ง", 500) : ok({ gate: "ok", ...r }); }
      case "detail": { const r = await lineTaskDetail(c, taskId); return "error" in r ? fail(r.error, r.status) : ok({ gate: "ok", task: r.data }); }
      case "transition": { const r = await lineTaskTransition(c, taskId, str(body.to), body.reason, body.photos); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "undo": { const r = await lineTaskUndo(c, taskId, str(body.from), str(body.to)); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "claim": { const r = await lineTaskClaim(c, taskId); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "subtask": { const r = await lineSubtaskSet(c, taskId, str(body.subtask_id), str(body.to), body.reason, body.photos); return r.ok ? ok(r) : fail(r.error, r.status); }
      case "photo_remove": { const r = await lineTaskPhotoRemove(c, taskId, typeof body.key === "string" ? body.key.slice(0, 300) : ""); return r.ok ? ok(r) : fail(r.error, r.status); }
      default: return fail("คำสั่งไม่ถูกต้อง", 400);
    }
  } catch (e) {
    console.error("[line-tasks]", e instanceof Error ? e.message : e);
    return fail("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", 500);
  }
}
