/** GET /api/studio/psd-templates/<id>/preview?size=3x4[&page=cover] → PreviewDoc (ชิ้นส่วนให้หน้าเว็บประกอบภาพตัวอย่าง) · สิทธิ์ studio.view */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { r2GetObject } from "@/lib/r2";
import { STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { loadPsdTemplates } from "@/lib/studio-psd-templates-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const { id } = await ctx.params;
  const tpl = isUuid(id) ? (await loadPsdTemplates(supabaseAdmin(), { ids: [id] }).catch(() => []))[0] : null;
  const q = new URL(request.url).searchParams, size = tpl?.sizes.find((s) => s.key === q.get("size"));
  const key = (q.get("page") ? size?.pages?.find((p) => p.key === q.get("page")) : size)?.preview_key;
  if (!key) return NextResponse.json({ data: null, error: t("เทมเพลตนี้ไม่มีภาพตัวอย่าง", "This template has no preview image") }, { status: 404 });
  try {
    const o = await r2GetObject(key);
    if (!o) throw new Error("missing");
    return new NextResponse(await new Response(o.body as BodyInit).arrayBuffer(), { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=86400" } });
  } catch { return NextResponse.json({ data: null, error: t("โหลดภาพตัวอย่างไม่ได้ ลองใหม่อีกครั้ง", "Could not load the preview. Please try again") }, { status: 502 }); }
}
