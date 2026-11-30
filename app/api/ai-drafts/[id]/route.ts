/**
 * 📝 การกระทำกับร่างจาก AI — POST /api/ai-drafts/<id>
 *   { action: "apply", fields?: string[], edits?: {ช่อง: ข้อความที่แก้} } → ใช้ร่าง (บันทึกลงสินค้าตามทางกลาง) · products.edit
 *   { action: "return", note }   → ส่งกลับให้แก้ (แจ้งคนร่าง) · products.edit
 *   { action: "discard" }        → ทิ้ง (กู้คืนได้ 30 วัน) · products.edit หรือคนร่างเอง
 *   { action: "restore" }        → กู้ร่างที่ทิ้งกลับมารอตรวจ · products.edit หรือคนร่างเอง
 * ทุกการกระทำลง audit (lib/ai-drafts-server) · docs/ai-connect.md
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { browserPerson } from "@/lib/ai-connect-server";
import { applyDraft, discardDraft, getDraft, restoreDraft, returnDraft } from "@/lib/ai-drafts-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
  const me = await browserPerson(request);
  if (!me) return NextResponse.json({ error: "ต้องเข้าสู่ระบบ" }, { status: 401 });
  let body: { action?: string; fields?: unknown; edits?: unknown; note?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const admin = supabaseAdmin();
  const canEdit = await apiCan(request, "products.edit");

  let res;
  switch (body.action) {
    case "apply":
      if (!canEdit) return NextResponse.json({ error: "ต้องมีสิทธิ์แก้สินค้าถึงจะใช้ร่างได้" }, { status: 403 });
      res = await applyDraft(admin, id, me, {
        fields: Array.isArray(body.fields) ? body.fields.map(String) : undefined,
        edits: body.edits && typeof body.edits === "object" ? (body.edits as Record<string, unknown>) : undefined,
      });
      break;
    case "return":
      if (!canEdit) return NextResponse.json({ error: "ต้องมีสิทธิ์แก้สินค้าถึงจะส่งกลับได้" }, { status: 403 });
      res = await returnDraft(admin, id, me, String(body.note ?? ""));
      break;
    case "discard":
    case "restore": {
      if (!canEdit) {
        const d = await getDraft(admin, id);
        if (!d || d.created_by !== me.id) return NextResponse.json({ error: "ทำได้เฉพาะคนร่างหรือคนที่แก้สินค้าได้" }, { status: 403 });
      }
      res = body.action === "discard" ? await discardDraft(admin, id, me) : await restoreDraft(admin, id, me);
      break;
    }
    default:
      return NextResponse.json({ error: "action ไม่ถูกต้อง" }, { status: 400 });
  }
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });
  return NextResponse.json({ data: res.draft, saved: res.saved ?? null, round: res.round ?? null, error: null });
}
