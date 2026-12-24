/**
 * จับคู่อัลบั้มตัวอย่าง ↔ ใบงานออกแบบ + ตอบลูกค้าชุดที่ยังไม่มีใบงาน (พนักงาน)
 * POST  { brand_id, album_ids? }                        → รายการ + ใบที่เสนอ + ข้อความลูกค้า (products.view)
 * PATCH { brand_id, items: [{ album_id, sheet_ids }] }  → บันทึกหลายคู่ คืนค่าเดิมไว้ย้อนกลับ (products.edit)
 * PATCH { brand_id, ref, reply }                        → ตอบลูกค้า (products.edit)
 * PATCH { brand_id, message_id, deleted }               → ลบข้อความ / เอากลับ (products.edit)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { PortalUserError } from "@/lib/customer-portal";
import { requestActor } from "@/lib/request-actor";
import { isUuid } from "@/lib/sample-gallery";
import { setMessageDeleted, staffReply } from "@/lib/sample-cards-server";
import { brandCardRef, setSheetPairs, sheetBoard } from "@/lib/sample-sheet-match-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function run(fn: () => Promise<unknown>) {
  try { return NextResponse.json({ data: await fn(), error: null }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400 });
    console.error("[sample-gallery sheets]", e);
    return NextResponse.json({ data: null, error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
const readBody = async (req: NextRequest) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export async function POST(req: NextRequest) {
  const denied = await guardApi(req, "products.view"); if (denied) return denied;
  const body = await readBody(req);
  return run(() => sheetBoard(supabaseAdmin(), body));
}

export async function PATCH(req: NextRequest) {
  const denied = await guardApi(req, "products.edit"); if (denied) return denied;
  const body = await readBody(req);
  return run(async () => {
    const admin = supabaseAdmin(), actor = await requestActor(supabaseFromRequest(req));
    if (typeof body.reply === "string") { const c = await brandCardRef(admin, body); return staffReply(admin, c.brandId, c.ref, body.reply, actor); }
    if (body.message_id !== undefined) {
      if (!isUuid(body.brand_id) || !isUuid(body.message_id)) throw new PortalUserError("ไม่พบข้อความนี้");
      await setMessageDeleted(admin, body.brand_id, body.message_id, body.deleted !== false, actor);
      return { ok: true };
    }
    return setSheetPairs(admin, body, actor);
  });
}
