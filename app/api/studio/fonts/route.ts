/**
 * 🎨 Creative Studio รอบ 5 — ทะเบียนฟอนต์แบรนด์ + สิทธิ์ (ตาราง gift_card_fonts ใช้ร่วมกับการ์ดของขวัญ)
 * GET  /api/studio/fonts            → { data: BrandFont[], can: { edit, manage } }   (?trash=1 = ถังขยะ)
 *   ?meta=1 = เพิ่ม favorites (ฟอนต์โปรดของฉัน · กุญแจตระกูล) + usage ({ fontId: ใช้ในกี่ไฟล์ Vector }) — คลังฟอนต์แบบใหม่ (Vector R-D)
 * POST /api/studio/fonts  multipart: file, name?, uses? ("engrave,print"), from?  → อัปโหลด .ttf/.otf/.woff/.woff2 (≤ 4 MB) · สิทธิ์เริ่มต้น = ยังไม่ระบุ
 *   คลังฟอนต์แบบใหม่ส่งเพิ่มได้: family? (ตรงตระกูลเดิม = เพิ่มน้ำหนัก) · weight? · italic? ("1"/"0") · font_type? · license? · license_note?
 *   ฝั่งเบราว์เซอร์เรียกผ่าน uploadFontToLibrary() ใน lib/font-library-client.ts
 * สิทธิ์ studio.view หรือ vector.view (ดู) · studio.edit หรือ vector.edit (อัปโหลด) · audit — คลังกลางใช้ร่วม Vector Editor
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_MANAGE } from "@/lib/creative-studio";
import { BRAND_FONTS_TABLE, isFontLicense } from "@/lib/creative-studio-type";
import { fontUsageCounts, guardFontAccess, loadBrandFonts, loadFontFavorites, uploadBrandFont } from "@/lib/brand-fonts-server";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardFontAccess(request, "view"); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const trash = sp.get("trash") === "1";
  try {
    const admin = supabaseAdmin();
    const [data, edit, manage, vEdit] = await Promise.all([loadBrandFonts(admin, { trash }), apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_MANAGE), apiCan(request, "vector.edit")]);
    const can = { edit: edit || vEdit, manage };
    if (sp.get("meta") !== "1") return NextResponse.json({ data, can, error: null });
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    const [favorites, usage] = await Promise.all([user ? loadFontFavorites(admin, user.id) : Promise.resolve([] as string[]), fontUsageCounts(admin)]);
    return NextResponse.json({ data, can, favorites, usage, error: null });
  } catch (e) {
    console.error("[studio/fonts]", e);
    return bad(t("โหลดรายชื่อฟอนต์ไม่สำเร็จ กรุณาลองใหม่", "Could not load the fonts. Please try again"), 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardFontAccess(request, "edit"); if (denied) return denied;
  let form: FormData;
  try { form = await request.formData(); } catch { return bad(t("ไฟล์ไม่ถูกต้อง", "The file is not valid")); }
  const file = form.get("file");
  if (!(file instanceof File)) return bad(t("ยังไม่ได้เลือกไฟล์ฟอนต์", "No font file selected yet"));
  const admin = supabaseAdmin();
  let byName: string | null = null;
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (user) {
      const { data: p } = await admin.from("user_profiles").select("display_name, username").eq("id", user.id).maybeSingle();
      byName = (p as { display_name: string | null; username: string | null } | null)?.display_name || (p as { username: string | null } | null)?.username || user.email || null;
    }
  } catch { /* ไม่รู้ชื่อ = เว้นว่าง */ }
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" && v.trim() ? v.trim() : null; };
  const lic = str("license");
  const r = await uploadBrandFont(admin, file, String(form.get("name") ?? ""), byName, {
    uses: String(form.get("uses") ?? "").split(",").filter(Boolean),
    family: str("family"),
    weight: str("weight") ? Number(str("weight")) : null,
    italic: str("italic") == null ? null : str("italic") === "1",
    font_type: str("font_type") ?? undefined,
    license: isFontLicense(lic) ? lic : undefined,
    license_note: str("license_note"),
  }, t);
  if (!r.ok) return bad(r.error, r.status);
  await writeAuditFor(request, admin, { action: "create", entityType: BRAND_FONTS_TABLE, entityId: r.font.id, metadata: {
    name: r.font.name, format: r.font.format, size_bytes: r.font.size_bytes, uses: r.font.uses, thai_no_gpos: r.font.thai_no_gpos,
    family: r.font.family, weight: r.font.weight, italic: r.font.italic, font_type: r.font.font_type, license: r.font.license,
    from: String(form.get("from") ?? "studio").slice(0, 20),
  } });
  return NextResponse.json({ data: r.font, error: null });
}
