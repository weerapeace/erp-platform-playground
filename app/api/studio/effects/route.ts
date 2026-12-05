/**
 * 🎨 Creative Studio รอบ 11 — ชุดทดสอบ "AI อ่านเอฟเฟกต์" 50 แบบ
 * GET /api/studio/effects  → { data: { cases, reads, can, read_model, est_thb?, compare_models } }  (?trash=1 = ผลอ่านในถังขยะ)
 *   ราคาต่อครั้ง/รุ่นที่ใช้ โชว์เฉพาะคนมีสิทธิ์ศูนย์ AI (admin.paid_services) · เทียบรุ่น = ผู้ดูแลสตูดิโอ/ศูนย์ AI
 * สิทธิ์ studio.view (ดู) · เขียน = studio.edit (ที่ route ย่อย)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW } from "@/lib/creative-studio";
import { STUDIO_COMPARE_MODELS } from "@/lib/creative-studio-refs";
import { loadEffects, studioReadModel, studioReadPerCallThb } from "@/lib/creative-studio-server";
import { openAiKey } from "@/lib/ai-caption";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  const [data, edit, manage, cost, model] = await Promise.all([
    loadEffects(supabaseAdmin(), { trash }),
    apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_MANAGE), apiCan(request, "admin.paid_services"), studioReadModel(),
  ]);
  const compare = manage || cost
    ? await Promise.all(STUDIO_COMPARE_MODELS.map(async (id) => ({ id, ...(cost ? { est_thb: await studioReadPerCallThb(id) } : {}) })))
    : [];
  if (!cost) for (const r of data.reads) r.cost_thb = null;
  return NextResponse.json({ data: {
    ...data, can: { edit, manage, cost }, configured: !!openAiKey(),
    read_model: cost ? model : null, ...(cost ? { est_thb: await studioReadPerCallThb(model) } : {}), compare_models: compare,
  }, error: null });
}
