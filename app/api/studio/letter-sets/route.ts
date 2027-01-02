/**
 * 🔤 Creative Studio รอบ 20 — คลังชุดตัวอักษรจากรูป (ใช้ซ้ำข้ามโปรเจกต์)
 * GET  /api/studio/letter-sets[?trash=1] → { data: LetterSetRow[], can: { edit } }
 * POST /api/studio/letter-sets { name, brand_id?, data: LetterSet } → { data: LetterSetRow }
 * สิทธิ์ ดู = studio.view · เก็บ = studio.edit · audit studio_letters_create
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { LETTER_SETS_TABLE, cleanLetterSet } from "@/lib/letter-set";
import { cleanSetName, loadLetterSets } from "@/lib/letter-set-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  try {
    const [data, edit] = await Promise.all([loadLetterSets(supabaseAdmin(), { trash: new URL(request.url).searchParams.get("trash") === "1" }), apiCan(request, STUDIO_EDIT)]);
    return NextResponse.json({ data, can: { edit }, error: null });
  } catch { return bad(t("เปิดคลังชุดตัวอักษรไม่ได้ กรุณาลองใหม่", "Could not open the letter set library. Please try again"), 500); }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const name = cleanSetName(b.name), set = cleanLetterSet(b.data);
  if (!name) return bad(t("ตั้งชื่อชุดตัวอักษรก่อน", "Name the letter set first"));
  if (!set) return bad(t("ชุดนี้ไม่มีตัวอักษรให้เก็บ", "This set has no letters to save"));
  let me: string | null = null;
  try { me = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const admin = supabaseAdmin(), brand_id = isUuid(b.brand_id) ? (b.brand_id as string) : null;
  const { data, error } = await admin.from(LETTER_SETS_TABLE).insert({ name, brand_id, data: set, created_by: me }).select("id").maybeSingle();
  if (error || !data) return bad(t("เก็บไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const id = (data as { id: string }).id;
  await writeAuditFor(request, admin, { action: "studio_letters_create", entityType: LETTER_SETS_TABLE, entityId: id, metadata: { name, brand_id, letters: set.g.length } });
  return NextResponse.json({ data: (await loadLetterSets(admin, { ids: [id] }))[0] ?? null, error: null });
}
