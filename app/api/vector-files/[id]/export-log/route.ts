/**
 * /api/vector-files/[id]/export-log — ลงประวัติ "ส่งออก" ที่ไม่ผ่านเซิร์ฟเวอร์ (ดาวน์โหลด / คัดลอก ทำในเบราว์เซอร์)
 *   POST { action:"download"|"copy"|"library", format:"png"|"jpg"|"svg"|"pdf"|"svg-text", scope:"page"|"selection", name, page?, size? } — vector.export
 *   บันทึกลง Drive "ส่งออก" ไม่ต้องเรียกตัวนี้ (upload kind=export ลงประวัติเองแล้ว)
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { isUuid } from "@/lib/vector-editor/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Params = { params: Promise<{ id: string }> };
const err = (msg: string, status = 400) => NextResponse.json({ error: msg }, { status });
const FORMATS = new Set(["png", "jpg", "svg", "pdf", "svg-text"]);

export async function POST(request: NextRequest, { params }: Params): Promise<NextResponse> {
  const denied = await guardApi(request, "vector.export"); if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return err("ไม่พบไฟล์", 404);
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = b.action === "copy" ? "copy" : b.action === "library" ? "library" : "download";
  const format = typeof b.format === "string" && FORMATS.has(b.format) ? b.format : null;
  if (!format) return err("รูปแบบไฟล์ไม่ถูกต้อง");
  const admin = supabaseAdmin();
  const { data: f } = await admin.from("erp_vector_files").select("id,name").eq("id", id).maybeSingle();
  if (!f) return err("ไม่พบไฟล์", 404);
  const actor = await requestActor(supabaseFromRequest(request));
  await writeAudit(admin, {
    action: "vector.export", entityType: "erp_vector_files", entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: {
      name: (f as { name: string }).name, via: action, format, scope: b.scope === "selection" ? "selection" : "page",
      file: typeof b.name === "string" ? b.name.slice(0, 200) : null,
      page: typeof b.page === "number" ? b.page : null, size: typeof b.size === "number" ? b.size : null,
    },
  });
  return NextResponse.json({ ok: true, error: null });
}
