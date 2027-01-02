/**
 * 🎭 ตัวเปิดฉากของเทมเพลตภาพขยับ ที่ทีมเก็บไว้ใช้กับงานอื่น
 * GET  /api/studio/scene-openers[?trash=1] → { data: OpenerRow[], can: { edit } }
 * POST /api/studio/scene-openers { name, name_en?, data: Opener } → { data: OpenerRow }
 * สิทธิ์ ดู = studio.view · เก็บ = studio.edit · audit studio_opener_create
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_VIEW } from "@/lib/creative-studio";
import { OPENERS_TABLE, cleanOpener } from "@/lib/studio-opener";
import { cleanOpenerName, loadOpeners } from "@/lib/studio-opener-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  try {
    const [data, edit] = await Promise.all([loadOpeners(supabaseAdmin(), { trash: new URL(request.url).searchParams.get("trash") === "1" }), apiCan(request, STUDIO_EDIT)]);
    return NextResponse.json({ data, can: { edit }, error: null });
  } catch { return bad(t("เปิดรายการตัวเปิดฉากไม่ได้ กรุณาลองใหม่", "Could not open the saved openers. Please try again"), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const name = cleanOpenerName(b.name), name_en = cleanOpenerName(b.name_en);
  if (!name) return bad(t("ตั้งชื่อตัวเปิดฉากก่อน", "Name the opener first"));
  if (!b.data || typeof b.data !== "object") return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid"));
  const set = cleanOpener(b.data); let me: string | null = null;
  try { me = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const admin = supabaseAdmin(), { data, error } = await admin.from(OPENERS_TABLE).insert({ name, name_en, data: set, created_by: me }).select("id").maybeSingle();
  if (error || !data) return bad(t("เก็บไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const id = (data as { id: string }).id;
  await writeAuditFor(request, admin, { action: "studio_opener_create", entityType: OPENERS_TABLE, entityId: id, metadata: { name, set: set.set, pieces: set.art.length } });
  return NextResponse.json({ data: (await loadOpeners(admin, { ids: [id] }))[0] ?? null, error: null });
}
