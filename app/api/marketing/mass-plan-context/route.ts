/**
 * POST /api/marketing/mass-plan-context { brand_id, start, end, sources[] } → { lines, counts, notes }
 * ข้อมูลประกอบให้ prompt วางแผนแบบ Mass (ปุ่มขอ prompt) — อ่านอย่างเดียว · ตัวเดียวกับที่ /api/ai/mass-plan ใช้
 * ไม่มีต้นทุน/ข้อมูลส่วนตัวลูกค้า · สิทธิ์เดียวกับวางแผน (tasks.create)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isUuid } from "@/lib/marketing/sku-list";
import { isRealDate } from "@/lib/marketing/mass-plan";
import { loadMassPlanContext, normSources } from "@/lib/marketing/mass-plan-context-server";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "tasks.create"); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  if (!isUuid(body.brand_id)) return NextResponse.json({ error: "เลือกแบรนด์ก่อน" }, { status: 400 });
  const start = String(body.start ?? ""), end = String(body.end ?? "");
  if (!isRealDate(start) || !isRealDate(end) || end < start) return NextResponse.json({ error: "ช่วงวันที่ไม่ถูกต้อง" }, { status: 400 });
  const sources = normSources(body.sources);
  if (!sources.length) return NextResponse.json({ lines: [], counts: {}, notes: [] });
  const r = await loadMassPlanContext(supabaseAdmin(), { brandId: body.brand_id as string, start, end, sources });
  return NextResponse.json(r);
}
