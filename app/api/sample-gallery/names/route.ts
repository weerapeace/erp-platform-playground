/**
 * ชื่อรุ่นที่ลูกค้าเห็นของอัลบั้มตัวอย่าง (พนักงาน) — lib/sample-album-names-server.ts
 * POST  { brand_id, album_ids? }                          → รายการอัลบั้ม + ชื่อ (ว่าง = ทั้งแบรนด์ · assets.view)
 * PATCH { brand_id, items: [{ album_id, name, name_en }] } → บันทึกหลายชื่อ คืนค่าเดิมไว้ย้อนกลับ (assets.edit)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { PortalUserError } from "@/lib/customer-portal";
import { requestActor } from "@/lib/request-actor";
import { albumNameBoard, setAlbumNames } from "@/lib/sample-album-names-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function run(fn: () => Promise<unknown>) {
  try { return NextResponse.json({ data: await fn(), error: null }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400 });
    console.error("[sample-gallery names]", e);
    return NextResponse.json({ data: null, error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
const readBody = async (req: NextRequest) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export async function POST(req: NextRequest) {
  const denied = await guardApi(req, "assets.view"); if (denied) return denied;
  const body = await readBody(req);
  return run(() => albumNameBoard(supabaseAdmin(), body));
}

export async function PATCH(req: NextRequest) {
  const denied = await guardApi(req, "assets.edit"); if (denied) return denied;
  const body = await readBody(req);
  return run(async () => setAlbumNames(supabaseAdmin(), body, await requestActor(supabaseFromRequest(req))));
}
