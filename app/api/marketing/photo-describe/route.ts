/**
 * AI อ่านรูปครั้งเดียว เก็บคำบรรยาย (วางแผนแบบ Mass)
 * GET  ?keys=a,b,c        → { data: { ready, items[{key, description, at, asset}] } }  (ไม่เรียก AI · ฟรี)
 * POST { keys[], force? } → อ่านเฉพาะรูปที่ยังไม่มีคำบรรยาย (force = อ่านใหม่ · ใช้ทีละรูป)
 *                           → { data: { ready, items, read, failed[] } }
 * สิทธิ์ tasks.create (เท่าปุ่มวางแผนแบบ Mass) · ราคาโชว์ที่ปุ่มด้วย AiPriceTag k="ai.photo_describe"
 * audit asset.ai_describe / asset.ai_describe.redo (เก็บคำเดิมไว้ย้อนดูได้)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { describePhotos, loadPhotoDescriptions } from "@/lib/marketing/photo-describe-server";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

const NOT_READY = "ยังไม่ได้เปิดที่เก็บคำบรรยายรูปในฐานข้อมูล — แจ้งผู้ดูแลระบบ";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  const keys = (request.nextUrl.searchParams.get("keys") ?? "").split(",");
  const out = await loadPhotoDescriptions(supabaseAdmin(), keys);
  return NextResponse.json({ data: out, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  let body: { keys?: unknown; force?: unknown } = {};
  try { body = await request.json(); } catch { /* */ }
  try {
    const out = await describePhotos(supabaseAdmin(), request, body.keys, body.force === true);
    if (!out.ready) return NextResponse.json({ data: out, error: NOT_READY }, { status: 503 });
    return NextResponse.json({ data: out, error: null });
  } catch (e) {
    const status = e instanceof ServiceOffError || e instanceof BudgetExceededError ? 403 : 502;
    return NextResponse.json({ data: null, error: (e as Error).message }, { status });
  }
}
