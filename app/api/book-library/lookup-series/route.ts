/**
 * POST /api/book-library/lookup-series — เติมข้อมูลชุดแบบฟรี (ไม่ใช้ AI)
 *   { op: "lookup", url?, q? }                         → { info, from, found, page_title }   (ไม่บันทึก · ฟอร์มเพิ่มทั้งชุดใช้)
 *   { op: "fill", series, info, fields: [...] }        → { changed, before }  (เติมเฉพาะช่องที่ยังว่างของทุกเล่มในชุด · audit ทุกเล่ม)
 *   { op: "undo", items: before }                      → { restored }
 * สิทธิ์ books.edit · ทางทำงานจริง lib/book-series-lookup-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { fillSeries, lookupSeries, undoSeriesFill, type FillBefore } from "@/lib/book-series-lookup-server";
import type { SeriesInfo } from "@/lib/book-series-lookup";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 30;

type Body = { op?: string; url?: string; q?: string; series?: string; info?: Partial<SeriesInfo>; fields?: string[]; items?: Partial<FillBefore>[] };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: Body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }

  if (body.op === "lookup") {
    const r = await lookupSeries({ url: body.url, q: body.q });
    return NextResponse.json("error" in r ? { error: r.error } : { ...r, error: null });
  }
  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };
  if (body.op === "fill") {
    const r = await fillSeries(admin, actor, String(body.series ?? ""), body.info ?? {}, Array.isArray(body.fields) ? body.fields.map(String) : []);
    return NextResponse.json(r.ok ? { changed: r.changed, before: r.before, error: null } : { error: r.error });
  }
  if (body.op === "undo") {
    const r = await undoSeriesFill(admin, actor, Array.isArray(body.items) ? body.items : []);
    return NextResponse.json({ ...r, error: null });
  }
  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
