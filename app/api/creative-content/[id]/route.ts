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
import { SELECT, flattenContent, attachAssignees, loadContentProducts } from "../shared";
import { r2ImageUrl } from "@/lib/r2-image";
import { runContentPatch } from "./run-patch";

// รูปหน้าปกของคอนเทนต์ (ให้การ์ดบนกระดานแคมเปญโชว์รูป) — ลำดับ: สื่อที่แนบ(รูป) → รูป SKU → รูปงานที่ผูก
async function resolveContentCover(admin: ReturnType<typeof supabaseAdmin>, contentId: string, flat: Record<string, unknown>): Promise<string | null> {
  const { data: att } = await admin.from("erp_creative_attachments").select("r2_key").eq("content_id", contentId).eq("kind", "image").not("r2_key", "is", null).order("created_at", { ascending: true }).limit(1);
  if (att?.[0]?.r2_key) return r2ImageUrl(String(att[0].r2_key), 480);
  const skuId = flat.sku_id as string | null;
  if (skuId) { const { data: sk } = await admin.from("skus_v2").select("cover_image_r2_key").eq("id", skuId).maybeSingle(); if (sk?.cover_image_r2_key) return r2ImageUrl(String(sk.cover_image_r2_key), 480); }
  const taskId = flat.task_id as string | null;
  if (taskId) { const { data: tk } = await admin.from("erp_creative_tasks").select("cover_image_r2_key").eq("id", taskId).maybeSingle(); if (tk?.cover_image_r2_key) return r2ImageUrl(String(tk.cover_image_r2_key), 480); }
  return null;
}

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.view"); if (denied) return denied;
  const { id } = await params;
  const admin = supabaseAdmin();
  const { data, error } = await admin.from("erp_creative_content").select(SELECT).eq("id", id).maybeSingle();
  if (error) return NextResponse.json({ error: friendlyDbError(error.message) }, { status: 500 });
  if (!data) return NextResponse.json({ error: "ไม่พบคอนเทนต์" }, { status: 404 });
  const { data: caps } = await admin.from("erp_creative_content_captions").select("*").eq("content_id", id).order("sort_order", { ascending: true });
  const flat = flattenContent(data as Record<string, unknown>);
  await attachAssignees(admin, [flat]);
  const cover_image_url = await resolveContentCover(admin, id, flat);
  const products = (await loadContentProducts(admin, [id])).get(id) ?? [];   // สินค้าทุกตัวในโพสต์ (ตัวหลัก + เพิ่มเติม)
  return NextResponse.json({ data: { ...flat, captions: caps ?? [], cover_image_url, products }, error: null });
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
