/**
 * Creative Content — รายตัว (detail พร้อม captions / update / soft-delete)
 *
 * GET    /api/creative-content/[id]   → คอนเทนต์ + captions (ต่อแพลตฟอร์ม)
 * PATCH  /api/creative-content/[id]   → แก้ฟิลด์ + แทนที่ captions/product_links ทั้งชุด (ถ้าส่งมา)
 *          status -> published จะ set published_at อัตโนมัติ
 * DELETE /api/creative-content/[id]   → soft delete
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi, apiCan } from "@/lib/api-auth";
import { writeAudit } from "@/lib/audit";
import { friendlyDbError } from "../../master-v2/[entity]/route";
import { loadContentDetail } from "../shared";
import { runContentPatch } from "./run-patch";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// ข้อมูลเต็ม = loadContentDetail (ตัวเดียวกับที่ตัวประกอบโพสต์ฝั่งเซิร์ฟเวอร์ใช้)
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const r = await loadContentDetail(supabaseAdmin(), id);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json({ data: r.detail, error: null });
}

type Caption = { platform: string; caption?: string | null; hashtags?: string | null; caption_type?: string | null };
type PatchBody = Record<string, unknown> & { captions?: Caption[]; product_links?: { platform: string; url: string }[]; products?: { parent_sku_id?: string | null; sku_id?: string | null }[] };

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.edit"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  let body: PatchBody;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const r = await runContentPatch(id, body, user ? { id: user.id, email: user.email ?? null } : null, (perm) => apiCan(request, perm));
  return NextResponse.json(r.body, { status: r.status });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.delete"); if (denied) return denied;
  const { id } = await params;
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const admin = supabaseAdmin();
  const { error } = await admin.from("erp_creative_content").update({ is_active: false, updated_at: new Date().toISOString() }).eq("id", id);
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 400 });
  await writeAudit(admin, { action: "delete", entityType: "creative_content", entityId: id, actorId: user?.id ?? null, actorName: user?.email ?? null, metadata: {} });
  return NextResponse.json({ success: true, error: null });
}
