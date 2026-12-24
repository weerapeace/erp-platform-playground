/**
 * ตั้งค่าหน้าลูกค้าต่อแบรนด์ (พนักงาน) — lib/sample-gallery-settings-server.ts
 * GET   ?brand=<id>                          → ค่ากลาง + ทุกชุดของแบรนด์ (assets.view)
 * PATCH { brand_id, version, settings }      → บันทึกทั้งก้อน คืนรุ่นใหม่ (assets.edit) · รุ่นไม่ตรง = มีคนบันทึกก่อน
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { PortalUserError } from "@/lib/customer-portal";
import { requestActor } from "@/lib/request-actor";
import { settingsBoard } from "@/lib/sample-gallery-server";
import { saveBrandSettings } from "@/lib/sample-gallery-settings-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

async function run(fn: () => Promise<unknown>) {
  try { return NextResponse.json({ data: await fn(), error: null }, { headers: { "Cache-Control": "no-store" } }); }
  catch (e) {
    if (e instanceof PortalUserError) return NextResponse.json({ data: null, error: e.message }, { status: 400 });
    console.error("[sample-gallery settings]", e);
    return NextResponse.json({ data: null, error: "ทำรายการไม่สำเร็จ กรุณาลองใหม่" }, { status: 500 });
  }
}
const readBody = async (req: NextRequest) => ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export async function GET(req: NextRequest) {
  const denied = await guardApi(req, "assets.view"); if (denied) return denied;
  return run(() => settingsBoard(supabaseAdmin(), new URL(req.url).searchParams.get("brand")));
}

export async function PATCH(req: NextRequest) {
  const denied = await guardApi(req, "assets.edit"); if (denied) return denied;
  const body = await readBody(req);
  return run(async () => saveBrandSettings(supabaseAdmin(), body, await requestActor(supabaseFromRequest(req))));
}
