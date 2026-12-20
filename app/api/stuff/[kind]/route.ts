/**
 * 📦 ของของฉัน — เพิ่มรายการ (kind = items | boxes | statuses)
 * POST /api/stuff/<kind>  body = ช่องของชนิดนั้น (lib/stuff STUFF_FIELDS) → { data: row, audit_id }
 * สิทธิ์ stuff.use · audit create (+ ขั้นย้อนกลับ)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { isStuffKind } from "@/lib/stuff";
import { runStuffOp } from "@/lib/stuff-server";
import { auditWeb, bad, me, opError } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ kind: string }> };

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  const { kind } = await ctx.params;
  if (!isStuffKind(kind)) return bad("ไม่รู้จักชนิดข้อมูลนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const r = await runStuffOp(admin, u.id, { op: "add", kind, body });
  if (!r.ok) return opError(r);
  const audit_id = await auditWeb(admin, u, kind, r);
  return NextResponse.json({ data: r.row, audit_id, error: null });
}
