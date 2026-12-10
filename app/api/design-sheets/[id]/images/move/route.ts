/**
 * Design Sheets — สลับรูป "รูปงานออกแบบ" ⇄ "รูปใน Comment ลูกค้า" (ของกลาง lib/design-sheet-image-move)
 *
 * GET  /api/design-sheets/[id]/images/move → { from_comment: [attachment id] } รูปในแกลเลอรีที่สลับมาจากคอมเมนต์ (ป้าย)
 * POST /api/design-sheets/[id]/images/move
 *   { attachment_id, to: "comment" | "gallery", comment_id?: uuid | null }  → { ok, undo, comment_id }
 *   { undo: <token จากครั้งก่อน> }                                          → ย้อนกลับ
 * ของกลาง: guardApi (ดู products.view · สลับ products.edit แบบเดียวกับ comment) + writeAudit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { cleanMoveUndo, imagesFromComment, isUuid, moveSheetImage, undoSheetImageMove } from "@/lib/design-sheet-image-move";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.view"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ from_comment: [] });
  const ids = await imagesFromComment(supabaseAdmin(), id).catch(() => []);
  return NextResponse.json({ from_comment: ids });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "products.edit"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: "รหัสใบงานไม่ถูกต้อง" }, { status: 400 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { id: user?.id ?? null, name: user?.email ?? null };
  const admin = supabaseAdmin();

  if (body.undo !== undefined) {
    const token = cleanMoveUndo(body.undo);
    if (!token) return NextResponse.json({ error: "ข้อมูลย้อนกลับไม่ถูกต้อง" }, { status: 400 });
    const r = await undoSheetImageMove(admin, id, token, actor);
    return r.ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
  }

  const to = body.to === "comment" ? "comment" : body.to === "gallery" ? "gallery" : null;
  if (!to || !isUuid(body.attachment_id)) return NextResponse.json({ error: "ข้อมูลไม่ครบ (attachment_id / to)" }, { status: 400 });
  const commentId = isUuid(body.comment_id) ? body.comment_id : null;
  const r = await moveSheetImage(admin, id, body.attachment_id, to, commentId, actor);
  return r.ok ? NextResponse.json({ ok: true, undo: r.undo, comment_id: r.comment_id }) : NextResponse.json({ error: r.error }, { status: r.status ?? 400 });
}
