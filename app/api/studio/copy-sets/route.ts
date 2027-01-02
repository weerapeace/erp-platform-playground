/**
 * 🎨 Creative Studio รอบ 10 — คลังข้อความแบนเนอร์ (ชุดที่กดเก็บ/กดดาว · ใช้ซ้ำข้ามโปรเจกต์ของแบรนด์เดียวกัน)
 * GET  /api/studio/copy-sets?brand=<id>|project=<id>[&trash=1] → { data: CopyLibItem[] }  (ดาวก่อน · ใหม่ก่อน)
 * POST /api/studio/copy-sets { brand_id?, project_id?, lang, tone, values, starred? } → { data: CopyLibItem }
 * สิทธิ์ ดู = studio.view · เก็บ = studio.edit · audit studio_copy_save
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { COPY_SETS_TABLE, cleanLang, cleanLibValues, cleanTone } from "@/lib/creative-studio-copy";
import { loadCopyLib } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const brand = sp.get("brand"), project = sp.get("project");
  const list = await loadCopyLib(supabaseAdmin(), {
    brandId: brand && isUuid(brand) ? brand : null, projectId: project && isUuid(project) ? project : null, trash: sp.get("trash") === "1",
  });
  return NextResponse.json({ data: list, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const values = cleanLibValues(b.values);
  if (!values) return bad(t("ชุดนี้ไม่มีข้อความให้เก็บ", "This set has no text to save"));
  const brand_id = isUuid(b.brand_id) ? (b.brand_id as string) : null;
  const project_id = isUuid(b.project_id) ? (b.project_id as string) : null;
  let me: string | null = null;
  try { me = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const admin = supabaseAdmin();
  const row = { brand_id, project_id, lang: cleanLang(b.lang), tone: cleanTone(b.tone), values, starred: b.starred === true, note: String(b.note ?? "").slice(0, 200), created_by: me };
  const { data, error } = await admin.from(COPY_SETS_TABLE).insert(row).select("id").maybeSingle();
  if (error || !data) return bad(t("เก็บไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const id = (data as { id: string }).id;
  await writeAuditFor(request, admin, { action: "studio_copy_save", entityType: COPY_SETS_TABLE, entityId: id, metadata: { brand_id, project_id, values } });
  return NextResponse.json({ data: (await loadCopyLib(admin, { ids: [id] }))[0] ?? null, error: null });
}
