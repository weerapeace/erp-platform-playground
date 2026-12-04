/**
 * 🎨 Creative Studio รอบ 5 — ทะเบียนฟอนต์แบรนด์ + สิทธิ์ (ตาราง gift_card_fonts ใช้ร่วมกับการ์ดของขวัญ)
 * GET  /api/studio/fonts            → { data: BrandFont[], can: { edit, manage } }   (?trash=1 = ถังขยะ)
 * POST /api/studio/fonts  multipart: file, name?  → อัปโหลด .ttf/.otf/.woff/.woff2 (≤ 4 MB) · สิทธิ์เริ่มต้น = ยังไม่ระบุ
 * สิทธิ์ studio.view (ดู) · studio.edit (อัปโหลด) · audit
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW } from "@/lib/creative-studio";
import { BRAND_FONTS_TABLE } from "@/lib/creative-studio-type";
import { loadBrandFonts, uploadBrandFont } from "@/lib/brand-fonts-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const trash = new URL(request.url).searchParams.get("trash") === "1";
  try {
    const [data, edit, manage] = await Promise.all([loadBrandFonts(supabaseAdmin(), { trash }), apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_MANAGE)]);
    return NextResponse.json({ data, can: { edit, manage }, error: null });
  } catch (e) {
    console.error("[studio/fonts]", e);
    return bad("โหลดรายชื่อฟอนต์ไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let form: FormData;
  try { form = await request.formData(); } catch { return bad("ไฟล์ไม่ถูกต้อง"); }
  const file = form.get("file");
  if (!(file instanceof File)) return bad("ยังไม่ได้เลือกไฟล์ฟอนต์");
  const admin = supabaseAdmin();
  let byName: string | null = null;
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (user) {
      const { data: p } = await admin.from("user_profiles").select("display_name, username").eq("id", user.id).maybeSingle();
      byName = (p as { display_name: string | null; username: string | null } | null)?.display_name || (p as { username: string | null } | null)?.username || user.email || null;
    }
  } catch { /* ไม่รู้ชื่อ = เว้นว่าง */ }
  const r = await uploadBrandFont(admin, file, String(form.get("name") ?? ""), byName);
  if (!r.ok) return bad(r.error, r.status);
  await writeAuditFor(request, admin, { action: "create", entityType: BRAND_FONTS_TABLE, entityId: r.font.id, metadata: { name: r.font.name, format: r.font.format, size_bytes: r.font.size_bytes, from: "studio" } });
  return NextResponse.json({ data: r.font, error: null });
}
