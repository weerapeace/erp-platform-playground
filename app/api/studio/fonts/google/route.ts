/**
 * 🎨 Creative Studio รอบ 8 — เพิ่มฟอนต์ฟรีจากคลัง Google Fonts ภาษาไทย เข้าทะเบียนฟอนต์แบรนด์
 * POST /api/studio/fonts/google  { items: [{ dir, weight }] }  (≤ 12 ต่อครั้ง)
 *   → ดึงไฟล์จาก github.com/google/fonts (ที่อยู่สร้างจากคลังในโค้ดเท่านั้น) · สิทธิ์ = ใช้ขายได้ (OFL) · ชื่อ Photoshop ตั้งให้เอง
 *   → ชื่อที่มีในทะเบียนแล้วข้าม (ไม่เพิ่มซ้ำ) · คืน { added, skipped, failed }
 * สิทธิ์ studio.edit · audit ทีละตัว
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT } from "@/lib/creative-studio";
import { BRAND_FONTS_TABLE, type BrandFont } from "@/lib/creative-studio-type";
import { loadBrandFonts, saveBrandFontBytes } from "@/lib/brand-fonts-server";
import { cleanGooglePicks, findGoogleFont, GOOGLE_FONT_LICENSE_NOTE, googleFontName, googleFontUrl, googlePsName } from "@/lib/brand-fonts-catalog";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function fetchFont(url: string): Promise<Uint8Array | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(20000), cache: "no-store" });
    if (!r.ok) { await r.arrayBuffer().catch(() => null); return null; }
    return new Uint8Array(await r.arrayBuffer());
  } catch { return null; }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const picks = cleanGooglePicks(body.items);
  if (!picks.length) return bad("ยังไม่ได้เลือกฟอนต์");
  const admin = supabaseAdmin();
  let byName: string | null = null;
  try {
    const { data: { user } } = await supabaseFromRequest(request).auth.getUser();
    if (user) {
      const { data: p } = await admin.from("user_profiles").select("display_name, username").eq("id", user.id).maybeSingle();
      const pr = p as { display_name: string | null; username: string | null } | null;
      byName = pr?.display_name || pr?.username || user.email || null;
    }
  } catch { /* ไม่รู้ชื่อ = เว้นว่าง */ }

  let existing: Set<string>;
  try { existing = new Set((await loadBrandFonts(admin)).map((f) => f.name.trim().toLowerCase())); }
  catch { return bad("โหลดทะเบียนฟอนต์ไม่สำเร็จ กรุณาลองใหม่", 500); }

  const added: BrandFont[] = []; const skipped: string[] = []; const failed: string[] = [];
  // ทีละ 3 ไฟล์พร้อมกัน
  for (let i = 0; i < picks.length; i += 3) {
    await Promise.all(picks.slice(i, i + 3).map(async (p) => {
      const f = findGoogleFont(p.dir)!; const name = googleFontName(f, p.weight);
      if (existing.has(name.toLowerCase())) { skipped.push(name); return; }
      const buf = await fetchFont(googleFontUrl(f, p.weight)!);
      if (!buf) { failed.push(name); return; }
      const r = await saveBrandFontBytes(admin, buf, name, byName, { license: "commercial", license_note: GOOGLE_FONT_LICENSE_NOTE, ps_name: googlePsName(f, p.weight) });
      if (!r.ok) { failed.push(name); return; }
      existing.add(name.toLowerCase()); added.push(r.font);
      await writeAuditFor(request, admin, { action: "create", entityType: BRAND_FONTS_TABLE, entityId: r.font.id, metadata: { name, from: "google_fonts", dir: f.dir, weight: p.weight } });
    }));
  }
  return NextResponse.json({ data: { added, skipped, failed }, error: added.length || skipped.length ? null : "ดึงฟอนต์ไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: added.length || skipped.length ? 200 : 502 });
}
