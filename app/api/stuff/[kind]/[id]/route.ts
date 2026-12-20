/**
 * 📦 ของของฉัน — แก้ / ลบ / กู้คืน รายการเดียว
 * PATCH  /api/stuff/<kind>/<id>                    → ส่งเฉพาะช่องที่แก้ · {is_active:true} = กู้คืนจากถังขยะ
 * DELETE /api/stuff/<kind>/<id>[?move_to=<id|none>] → ลบแบบเก็บไว้ก่อน (ถังขยะ) · กล่อง/สถานะที่ยังมีของ ต้องส่ง move_to (none = ไม่มีกล่อง/สถานะ) ไม่งั้นตอบ 409 + in_use
 * DELETE /api/stuff/<kind>/<id>?hard=1             → ลบถาวร — เฉพาะของในถังขยะ (ย้อนไม่ได้)
 * สิทธิ์ stuff.use · audit ทุกการเขียน (changes + ขั้นย้อนกลับ) → { data, audit_id }
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { isStuffKind, STUFF_TABLE } from "@/lib/stuff";
import { purgeStuff, runStuffOp } from "@/lib/stuff-server";
import { auditWeb, bad, me, opError } from "../../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Ctx = { params: Promise<{ kind: string; id: string }> };

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  const { kind, id } = await ctx.params;
  if (!isStuffKind(kind)) return bad("ไม่รู้จักชนิดข้อมูลนี้", 404);
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  const r = body.is_active === true && Object.keys(body).length === 1
    ? await runStuffOp(admin, u.id, { op: "restore", kind, id })
    : await runStuffOp(admin, u.id, { op: "update", kind, id, body });
  if (!r.ok) return opError(r);
  const audit_id = await auditWeb(admin, u, kind, r);
  return NextResponse.json({ data: r.row, audit_id, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  const { kind, id } = await ctx.params;
  if (!isStuffKind(kind)) return bad("ไม่รู้จักชนิดข้อมูลนี้", 404);
  const sp = new URL(request.url).searchParams;
  const admin = supabaseAdmin();
  if (sp.get("hard") === "1") {
    const r = await purgeStuff(admin, u.id, kind, id);
    if (!r.ok) return opError(r);
    await writeAudit(admin, { action: "delete", entityType: STUFF_TABLE[kind], entityId: id, actorId: u.id, actorName: u.name, metadata: { hard: true, name: String(r.before.name ?? ""), snapshot: r.before, via: "web" } });
    return NextResponse.json({ id, error: null });
  }
  const mt = sp.get("move_to");
  const r = await runStuffOp(admin, u.id, { op: "delete", kind, id, ...(mt == null ? {} : { move_to: mt === "none" ? null : mt }) });
  if (!r.ok) return opError(r);
  const audit_id = await auditWeb(admin, u, kind, r);
  return NextResponse.json({ data: r.row, audit_id, moved: r.moved, error: null });
}
