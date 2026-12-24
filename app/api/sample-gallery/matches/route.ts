/**
 * จับคู่รูปตัวอย่างกับ SKU (พนักงาน) — กติกา lib/sample-sku-match-server.ts · ทุกคำสั่งส่ง { brand_id, album_ids? } (ว่าง = ทั้งแบรนด์)
 * POST  { action: "list" }                                  → รูป + คู่ที่เสนอ/ยืนยัน (assets.view)
 * POST  { action: "scan", skip? }                           → อ่านรูปชุดถัดไป เสียเงินต่อรูป (assets.edit)
 * POST  { action: "rematch" }                               → เทียบใหม่ ไม่อ่านรูปซ้ำ (assets.edit)
 * PATCH { items: [{ asset_id, status, sku_id }] }           → ยืนยัน/เปลี่ยน/ไม่ใช่/ย้อนกลับ (assets.edit)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { PortalUserError } from "@/lib/customer-portal";
import { requestActor } from "@/lib/request-actor";
import { matchBoard, rematch, scanMatches, setMatches } from "@/lib/sample-sku-match-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

async function run(fn: () => Promise<unknown>) {
  try { return NextResponse.json({ data: await fn(), error: null }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400 });
    console.error("[sample-gallery matches]", e);
    return NextResponse.json({ data: null, error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
const readBody = async (req: NextRequest) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
const actorOf = (req: NextRequest) => requestActor(supabaseFromRequest(req));

export async function POST(req: NextRequest) {
  const body = await readBody(req), list = body.action === "list";
  const denied = await guardApi(req, list ? "assets.view" : "assets.edit"); if (denied) return denied;
  const ctx = { request: req, place: "sample_sku_match" };
  return run(async () => {
    if (list) return matchBoard(supabaseAdmin(), body, ctx);
    if (body.action === "scan") return scanMatches(supabaseAdmin(), body, ctx, await actorOf(req));
    if (body.action === "rematch") return rematch(supabaseAdmin(), body);
    throw new PortalUserError("ไม่รู้จักคำสั่งนี้");
  });
}

export async function PATCH(req: NextRequest) {
  const denied = await guardApi(req, "assets.edit"); if (denied) return denied;
  const body = await readBody(req);
  return run(async () => setMatches(supabaseAdmin(), body, await actorOf(req)));
}
