/**
 * 🎬 Reference ของงาน — คลิป/รูปบนกระดานบรีฟของงาน (entity creative_task_brief) เป็นรายการ + ติ๊กเสร็จ
 *
 * GET  /api/creative-tasks/[id]/references                         → { albums, marks, total, done, can_edit }
 * POST /api/creative-tasks/[id]/references { item_key, done }      → ติ๊ก/ยกเลิกเสร็จ (เก็บที่ตัวคลิปบนกระดาน)
 * POST /api/creative-tasks/[id]/references { add: { link, width, height } } → วางกล่องคลิปลงกระดานบรีฟ
 *
 * สิทธิ์: ดู/ติ๊ก = tasks.view (คนถ่ายต้องติ๊กได้) · เพิ่มลิงก์ = tasks.edit
 * เขียนกระดานแบบเช็กเวอร์ชัน (rev) เหมือน /api/canvas-sketch — คนอื่นเซฟแทรก = ลองใหม่ 1 รอบ (กันทับงานกัน)
 * ตรรกะ = lib/task-references · ทุกการเปลี่ยน = audit log
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { userLabelMap } from "@/lib/creative-tasks-server";
import { parseShotLink } from "@/lib/video-shot";
import { appendReferenceEmbed, setReferenceMark, taskReferences } from "@/lib/task-references";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ENTITY = "creative_task_brief";
type Admin = ReturnType<typeof supabaseAdmin>;
type Scene = Record<string, unknown> & { elements?: unknown[] };

async function loadBoard(admin: Admin, taskId: string) {
  const { data } = await admin.from("erp_canvas_sketches").select("scene, rev").eq("entity_type", ENTITY).eq("entity_id", taskId).maybeSingle();
  return data ? { scene: (data.scene ?? null) as Scene | null, rev: Number(data.rev) || 0, exists: true } : { scene: null, rev: 0, exists: false };
}

/** เขียนกระดานแบบเช็กเวอร์ชัน · คืน false = มีคนเซฟแทรก (ให้ลองใหม่) */
async function saveBoard(admin: Admin, taskId: string, scene: Scene, rev: number, exists: boolean, userId: string | null): Promise<boolean> {
  if (!exists) {
    const { error } = await admin.from("erp_canvas_sketches").insert({ entity_type: ENTITY, entity_id: taskId, scene, updated_by: userId, rev: 1 });
    return !error;
  }
  const { data } = await admin.from("erp_canvas_sketches").update({ scene, rev: rev + 1, updated_by: userId, updated_at: new Date().toISOString() })
    .eq("entity_type", ENTITY).eq("entity_id", taskId).eq("rev", rev).select("rev").maybeSingle();
  return !!data;
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const board = await loadBoard(supabaseAdmin(), id);
  const r = taskReferences(board.scene);
  return NextResponse.json({ data: { ...r, can_edit: await apiCan(request, "tasks.edit") }, error: null });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  let body: { item_key?: string; done?: boolean; add?: { link?: string; width?: number; height?: number } };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const me = user?.id ?? null;
  const meName = me ? ((await userLabelMap(admin, [me])).get(me) ?? user?.email ?? null) : null;

  // ── เพิ่มลิงก์ → วางกล่องคลิปบนกระดานบรีฟ ──
  if (body.add) {
    const editDenied = await guardApi(request, "tasks.edit"); if (editDenied) return editDenied;
    const link = String(body.add.link ?? "").trim();
    if (!link || link.length > 600 || !/^https:\/\//i.test(link) || !parseShotLink(link)) {
      return NextResponse.json({ error: "ลิงก์นี้ใช้ไม่ได้ — รองรับ TikTok / Pinterest / YouTube / Instagram" }, { status: 400 });
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const board = await loadBoard(admin, id);
      const { scene, id: elId } = appendReferenceEmbed(board.scene, { link, width: Number(body.add.width) || 345, height: Number(body.add.height) || 560 });
      if (await saveBoard(admin, id, scene, board.rev, board.exists, me)) {
        await writeAudit(admin, { action: "reference_add", entityType: "creative_task", entityId: id, actorId: me, actorName: meName, metadata: { link, element_id: elId } });
        return NextResponse.json({ data: { ...taskReferences(scene), added: elId }, error: null });
      }
    }
    return NextResponse.json({ error: "มีคนกำลังแก้กระดานนี้ ลองใหม่อีกครั้ง" }, { status: 409 });
  }

  // ── ติ๊ก / ยกเลิกเสร็จ ──
  const itemKey = String(body.item_key ?? "").trim();
  if (!itemKey || itemKey.length > 100) return NextResponse.json({ error: "ต้องระบุชิ้นที่จะติ๊ก" }, { status: 400 });
  for (let attempt = 0; attempt < 2; attempt++) {
    const board = await loadBoard(admin, id);
    if (!board.scene) return NextResponse.json({ error: "ไม่พบกระดานบรีฟของงานนี้" }, { status: 404 });
    const next = setReferenceMark(board.scene, itemKey, body.done ? { by: meName, at: new Date().toISOString() } : null);
    if (!next) return NextResponse.json({ error: "ไม่พบคลิปนี้บนกระดานแล้ว (อาจถูกลบ)" }, { status: 404 });
    if (await saveBoard(admin, id, next, board.rev, true, me)) {
      await writeAudit(admin, {
        action: body.done ? "reference_done" : "reference_undo", entityType: "creative_task", entityId: id, actorId: me, actorName: meName,
        metadata: { item_key: itemKey, changes: { ref_done: { from: !body.done, to: !!body.done } } },
      });
      return NextResponse.json({ data: taskReferences(next), error: null });
    }
  }
  return NextResponse.json({ error: "มีคนกำลังแก้กระดานนี้ ลองใหม่อีกครั้ง" }, { status: 409 });
}
