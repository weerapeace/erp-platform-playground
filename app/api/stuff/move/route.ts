/**
 * 📦 ของของฉัน — ย้ายของ (ทั้งรายการ หรือบางส่วน)
 * POST /api/stuff/move { id, qty, box_id (null = ไม่ระบุที่เก็บ) } → { data, created, audit_id }
 *   qty < จำนวนที่มี = แยกเป็นรายการใหม่ในกล่องปลายทาง (lib/stuff-server runStuffSplitMove) · ย้อนได้ด้วย /api/stuff/undo
 * สิทธิ์ stuff.use · audit update (ขั้นย้อนกลับ) + create ของรายการใหม่ (split_from)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { STUFF_TABLE, isUuid } from "@/lib/stuff";
import { runStuffSplitMove } from "@/lib/stuff-server";
import { auditWeb, bad, me, opError } from "../_shared";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const u = await me(request); if (u instanceof NextResponse) return u;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง"); }
  const id = String(body.id ?? "");
  const boxId = body.box_id == null || body.box_id === "" ? null : String(body.box_id);
  if (!isUuid(id) || (boxId !== null && !isUuid(boxId))) return bad("ข้อมูลที่ส่งมาไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const r = await runStuffSplitMove(admin, u.id, id, Number(body.qty), boxId);
  if (!r.ok) return opError(r);
  const audit_id = await auditWeb(admin, u, "items", r);
  if (r.created) await writeAudit(admin, { action: "create", entityType: STUFF_TABLE.items, entityId: String(r.created.id), actorId: u.id, actorName: u.name, metadata: { name: String(r.created.name ?? ""), split_from: id, qty: r.moved, via: "web" } });
  return NextResponse.json({ data: r.row, created: r.created, audit_id, error: null });
}
