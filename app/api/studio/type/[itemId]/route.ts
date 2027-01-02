/**
 * 🎨 Creative Studio รอบ 5 — ตัวหนังสือศิลป์ 1 ชิ้น
 * PATCH  /api/studio/type/<itemId>  { action: "star" | "unstar" | "restore" | "edit", words?, style_key?, category? (ป้ายเท่านั้น · รอบ 15) }
 *   star   = เก็บเข้าคลังรูปกลาง (assets) แท็ก "Studio type" ใช้ซ้ำงานอื่นได้ไม่เสียค่า AI (ข้อ 5)
 *   unstar = เอาออกจากคลัง (รูปในคลังย้ายไปถังขยะของคลัง · กดดาวใหม่ = กู้กลับ)
 *   edit   = แก้คำ/สไตล์ที่จดไว้ (รูปไม่เปลี่ยน — เป็นรูป แก้คำในรูปไม่ได้)
 * DELETE /api/studio/type/<itemId>         → ถังขยะ (กู้คืนได้) · ?hard=1 = ลบถาวร (studio.manage · ต้องอยู่ในถังขยะก่อน)
 * สิทธิ์ studio.edit · audit (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { attachTags } from "@/app/api/assets/shared";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_TABLE, isUuid } from "@/lib/creative-studio";
import { STUDIO_TYPE_TABLE, STUDIO_TYPE_TAG, canTypeAction, cleanWords, typeStyle, type TypeAction } from "@/lib/creative-studio-type";
import { loadTypeItems } from "@/lib/creative-studio-server";
import { STUDIO_ELEMENT_TAG, cleanWhat, elementStyle, isElementCategory } from "@/lib/creative-studio-elements";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ itemId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });
const ACTIONS: TypeAction[] = ["star", "unstar", "restore", "edit"];

async function item(ctx: Ctx) {
  const { itemId } = await ctx.params;
  if (!isUuid(itemId)) return null;
  return (await loadTypeItems(supabaseAdmin(), { ids: [itemId] }))[0] ?? null;
}
const snap = (x: { words: string; style_key: string | null; category?: string | null; starred_at: string | null; asset_id: string | null; deleted_at: string | null }) =>
  ({ words: x.words, style_key: x.style_key, category: x.category ?? null, starred_at: x.starred_at, asset_id: x.asset_id, deleted_at: x.deleted_at });

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const it = await item(ctx);
  if (!it) return bad(t("ไม่พบตัวหนังสือนี้", "Lettering not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const action = ACTIONS.find((a) => a === b.action);
  if (!action) return bad(t("คำสั่งไม่ถูกต้อง", "The command is not valid"));
  if (!canTypeAction(it, action)) return bad(it.deleted_at ? t("ชิ้นนี้อยู่ในถังขยะ — กู้คืนก่อน", "This item is in the trash — restore it first") : t("ทำรายการนี้ไม่ได้ในตอนนี้", "This cannot be done right now"), 409);
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };

  if (action === "restore") { patch.is_active = true; patch.deleted_at = null; }
  if (action === "edit") {
    const el = it.kind === "element";
    if ("words" in b) patch.words = el ? cleanWhat(b.words) : cleanWords(b.words);
    if ("style_key" in b) patch.style_key = (el ? elementStyle(String(b.style_key ?? "")) : typeStyle(String(b.style_key ?? "")))?.key ?? null;
    if (el && "category" in b) patch.category = isElementCategory(b.category) ? b.category : null;
  }
  if (action === "star") {
    let assetId = it.asset_id;
    if (assetId) {
      await admin.from("assets").update({ status: "active" }).eq("id", assetId);
    } else {
      const { data: proj } = await admin.from(STUDIO_TABLE).select("brand_id, name").eq("id", it.project_id).maybeSingle();
      let me: string | null = null;
      try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); me = user?.id ?? null; } catch { /* ไม่มีตัวตน */ }
      const ext = it.r2_key.split(".").pop() ?? "png";
      const title = (it.words || (it.kind === "element" ? "ป้าย/สติกเกอร์" : "ตัวหนังสือศิลป์")).slice(0, 120);
      const { data: ins, error } = await admin.from("assets").insert({
        title, file_name: `${title}.${ext}`, r2_key: it.r2_key, asset_type: "image", content_type: ext === "jpg" ? "image/jpeg" : `image/${ext}`, ext,
        width: it.width, height: it.height, status: "active", source: "upload", uploaded_by: me,
        brand_id: (proj as { brand_id: string | null } | null)?.brand_id ?? null, keywords: it.words || null,
      }).select("id").single();
      if (error || !ins) return bad(t("เก็บเข้าคลังรูปไม่สำเร็จ กรุณาลองใหม่", "Could not save to the image library. Please try again"), 500);
      assetId = (ins as { id: string }).id;
    }
    await attachTags(admin, assetId, [it.kind === "element" ? STUDIO_ELEMENT_TAG : STUDIO_TYPE_TAG]);
    patch.asset_id = assetId; patch.starred_at = now;
  }
  if (action === "unstar") {
    // ป้าย/สติกเกอร์อยู่ในคลังสติกเกอร์กลางเสมอ (คนอื่นอาจหยิบไปใช้) — เอาดาวออกไม่ลบจากคลัง
    if (it.asset_id && it.kind !== "element") await admin.from("assets").update({ status: "trashed" }).eq("id", it.asset_id);
    patch.starred_at = null;
  }

  const { error } = await admin.from(STUDIO_TYPE_TABLE).update(patch).eq("id", it.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const [after] = await loadTypeItems(admin, { ids: [it.id] });
  await writeAuditFor(request, admin, { action: action === "restore" ? "restore" : action === "edit" ? "update" : action, entityType: STUDIO_TYPE_TABLE, entityId: it.id,
    metadata: { project_id: it.project_id, changes: auditDiff(snap(it), snap(after)) } });
  return NextResponse.json({ data: after, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const hard = new URL(request.url).searchParams.get("hard") === "1";
  const denied = await guardApi(request, hard ? STUDIO_MANAGE : STUDIO_EDIT); if (denied) return denied;
  const it = await item(ctx);
  if (!it) return bad(t("ไม่พบตัวหนังสือนี้", "Lettering not found"), 404);
  const admin = supabaseAdmin();
  if (hard) {
    if (!it.deleted_at) return bad(t("ย้ายเข้าถังขยะก่อน จึงลบถาวรได้", "Move it to the trash before deleting permanently"), 409);
    // ไฟล์รูปใน R2 ไม่ลบ — ถ้าเคยเก็บเข้าคลังรูป รูปในคลังยังต้องเปิดได้
    const { error } = await admin.from(STUDIO_TYPE_TABLE).delete().eq("id", it.id);
    if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
    await writeAuditFor(request, admin, { action: "delete", entityType: STUDIO_TYPE_TABLE, entityId: it.id, metadata: { project_id: it.project_id, hard: true, before: snap(it), r2_key: it.r2_key } });
    return NextResponse.json({ data: { id: it.id }, error: null });
  }
  if (it.deleted_at) return bad(t("ชิ้นนี้อยู่ในถังขยะแล้ว", "This item is already in the trash"));
  const now = new Date().toISOString();
  const { error } = await admin.from(STUDIO_TYPE_TABLE).update({ is_active: false, deleted_at: now, updated_at: now }).eq("id", it.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  // ?undo=1 = กดย้อนกลับทันทีหลังสร้าง → เอาออกจากคลังกลางด้วย เฉพาะไฟล์ที่เกิดจากชิ้นนี้เอง (key เดียวกัน) · ลบปกติ = ในคลังกลางยังอยู่
  if (new URL(request.url).searchParams.get("undo") === "1" && it.kind === "element" && it.asset_id)
    await admin.from("assets").update({ status: "trashed", trashed_at: now }).eq("id", it.asset_id).eq("r2_key", it.r2_key);
  await writeAuditFor(request, admin, { action: "delete", entityType: STUDIO_TYPE_TABLE, entityId: it.id, metadata: { project_id: it.project_id, soft: true, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { ...it, deleted_at: now }, error: null });
}
