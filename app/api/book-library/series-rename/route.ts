/**
 * POST /api/book-library/series-rename — เปลี่ยนชื่อเรื่อง (ชุด) ทั้งเรื่องทีเดียว
 *
 * เปลี่ยน:   { op: "rename", from, to, to_en?, rename_titles? } → { changed, before: [...] }
 *            to_en ไม่ส่ง = ไม่แตะชื่ออังกฤษ · rename_titles=false = เปลี่ยนแค่ชื่อเรื่อง ไม่แตะชื่อเล่ม
 * ย้อนกลับ: { op: "undo", to, items: before } → { restored, skipped }
 *
 * สิทธิ์ books.edit · audit ทุกเล่ม · ทางทำงานจริง lib/book-series-rename-server.ts
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { renameSeries, undoSeriesRename, type SeriesBefore } from "@/lib/book-series-rename-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Body = { op?: string; from?: string; to?: string; to_en?: string | null; rename_titles?: boolean; items?: Partial<SeriesBefore>[] };

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "books.edit"); if (denied) return denied;
  let body: Body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "ข้อมูลที่ส่งมาไม่ถูกต้อง" }, { status: 400 }); }

  const admin = supabaseAdmin();
  const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
  const actor = { actorId: user?.id ?? null, actorName: user?.email ?? null };

  if (body.op === "rename") {
    const r = await renameSeries(admin, actor, {
      from: String(body.from ?? ""), to: String(body.to ?? ""),
      toEn: body.to_en === undefined ? undefined : body.to_en, renameTitles: body.rename_titles !== false,
    });
    return NextResponse.json(r.ok ? { changed: r.changed, before: r.before, error: null } : { error: r.error });
  }
  if (body.op === "undo") {
    const r = await undoSeriesRename(admin, actor, String(body.to ?? ""), Array.isArray(body.items) ? body.items : []);
    return NextResponse.json(r.ok ? { restored: r.restored, skipped: r.skipped, error: null } : { error: r.error });
  }
  return NextResponse.json({ error: "ไม่รู้จักคำสั่งนี้" }, { status: 400 });
}
