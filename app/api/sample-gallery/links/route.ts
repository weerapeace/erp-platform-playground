/**
 * ลิงก์อัลบั้มตัวอย่างสำหรับลูกค้า (ฝั่งพนักงาน) — กติกา lib/sample-gallery-server.ts
 * GET   ?brand=<id> | ?id=<id>                    → ลิงก์ + คำตอบลูกค้า (assets.view)
 * POST  { title, message?, album_ids }            → สร้างลิงก์ + ลิงก์สั้น (assets.edit)
 * POST  { preview: true, title, album_ids }       → ข้อมูลแบบที่ลูกค้าเห็น ไม่สร้างลิงก์ (assets.view) · ใส่ card = รูป+คุยงานของชุดนั้น
 * PATCH { id, title, message?, album_ids }        → แก้ลิงก์ (assets.edit)
 * PATCH { id, revoke: boolean }                   → ยกเลิก / เปิดใช้อีกครั้ง (assets.edit)
 * PATCH { reply_id, deleted: boolean }            → ลบคำตอบ / เอากลับ (assets.edit)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { PortalUserError } from "@/lib/customer-portal";
import { isUuid } from "@/lib/sample-gallery";
import { createGalleryLink, listGalleryLinks, previewGallery, setReplyDeleted, updateGalleryLink } from "@/lib/sample-gallery-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function run(fn: () => Promise<unknown>) {
  try { return NextResponse.json({ data: await fn(), error: null }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400 });
    console.error("[sample-gallery links]", e);
    return NextResponse.json({ data: null, error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
const readBody = async (req: NextRequest) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export async function GET(req: NextRequest) {
  const denied = await guardApi(req, "assets.view"); if (denied) return denied;
  const sp = new URL(req.url).searchParams;
  const id = sp.get("id"), brandId = sp.get("brand");
  return run(async () => {
    if ((id && !isUuid(id)) || (brandId && !isUuid(brandId))) throw new PortalUserError("ไม่พบลิงก์นี้");
    return listGalleryLinks(supabaseAdmin(), { id, brandId });
  });
}

export async function POST(req: NextRequest) {
  const body = await readBody(req);
  const denied = await guardApi(req, body.preview === true ? "assets.view" : "assets.edit"); if (denied) return denied;
  return run(async () => (body.preview === true
    ? previewGallery(supabaseAdmin(), body)
    : createGalleryLink(supabaseAdmin(), body, await requestActor(supabaseFromRequest(req)))));
}

export async function PATCH(req: NextRequest) {
  const denied = await guardApi(req, "assets.edit"); if (denied) return denied;
  const body = await readBody(req);
  return run(async () => {
    const actor = await requestActor(supabaseFromRequest(req));
    if (isUuid(body.reply_id)) { await setReplyDeleted(supabaseAdmin(), body.reply_id, body.deleted !== false, actor); return { ok: true }; }
    if (!isUuid(body.id)) throw new PortalUserError("ไม่พบลิงก์นี้");
    return updateGalleryLink(supabaseAdmin(), body.id, body, actor);
  });
}
