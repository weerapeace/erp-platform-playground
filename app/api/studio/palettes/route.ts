/**
 * 🎨 Creative Studio รอบ 12 — คลังชุดสี (ข้อ 5 ชุดที่บันทึกของแบรนด์ · ข้อ 7 ชุดสำเร็จรูป)
 * GET  /api/studio/palettes?brand=<id>[&trash=1] → { data: PaletteRow[], can: { edit, manage } }  (ชุดสำเร็จรูป + ชุดของแบรนด์นี้)
 * POST /api/studio/palettes { kind?: "saved"|"preset", brand_id?, name, colors, source? } → { data: PaletteRow }
 *   saved = studio.edit (ไม่เกิน SAVED_MAX_PER_BRAND ต่อแบรนด์) · preset = studio.manage · audit studio_palette_create
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_MANAGE, STUDIO_VIEW, isUuid } from "@/lib/creative-studio";
import { PALETTES_TABLE, SAVED_MAX_PER_BRAND, cleanPaletteColors, cleanPaletteName } from "@/lib/creative-studio-palette";
import { loadPalettes } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_VIEW); if (denied) return denied;
  const sp = new URL(request.url).searchParams;
  const brand = sp.get("brand");
  const [data, edit, manage] = await Promise.all([
    loadPalettes(supabaseAdmin(), { brandId: brand && isUuid(brand) ? brand : null, trash: sp.get("trash") === "1" }),
    apiCan(request, STUDIO_EDIT), apiCan(request, STUDIO_MANAGE),
  ]);
  // ไม่ระบุแบรนด์ = ชุดสำเร็จรูป + ชุดที่ไม่มีแบรนด์
  const list = brand && isUuid(brand) ? data : data.filter((p) => p.kind === "preset" || !p.brand_id);
  return NextResponse.json({ data: list, can: { edit, manage }, error: null });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const kind = b.kind === "preset" ? "preset" : "saved";
  if (kind === "preset" && !(await apiCan(request, STUDIO_MANAGE))) return bad(t("เพิ่มชุดสำเร็จรูปได้เฉพาะผู้ดูแลสตูดิโอ", "Only Studio admins can add preset palettes"), 403);
  const colors = cleanPaletteColors(b.colors);
  if (!colors) return bad(t("ชุดสีต้องมีอย่างน้อย 2 สี (รหัสสีแบบ #RRGGBB)", "A palette needs at least 2 colours (codes like #RRGGBB)"));
  const name = cleanPaletteName(b.name);
  if (!name) return bad(t("ตั้งชื่อชุดสีก่อน", "Name the palette first"));
  const brand_id = kind === "saved" && isUuid(b.brand_id) ? (b.brand_id as string) : null;
  const admin = supabaseAdmin();
  if (kind === "saved") {
    let cq = admin.from(PALETTES_TABLE).select("id", { count: "exact", head: true }).eq("kind", "saved").is("deleted_at", null);
    cq = brand_id ? cq.eq("brand_id", brand_id) : cq.is("brand_id", null);
    const { count } = await cq;
    if ((count ?? 0) >= SAVED_MAX_PER_BRAND) return bad(t(`แบรนด์นี้มีชุดสีครบ ${SAVED_MAX_PER_BRAND} ชุดแล้ว — ลบชุดที่ไม่ใช้ก่อน`, `This brand already has ${SAVED_MAX_PER_BRAND} palettes — delete one you do not use first`));
  }
  let me: string | null = null;
  try { me = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const sort_order = kind === "preset" ? Math.max(0, Math.round(Number(b.sort_order) || 99)) : 0;
  const row = { kind, brand_id, name, colors, sort_order, source: String(b.source ?? "").slice(0, 30), created_by: me };
  const { data, error } = await admin.from(PALETTES_TABLE).insert(row).select("id").maybeSingle();
  if (error || !data) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const id = (data as { id: string }).id;
  await writeAuditFor(request, admin, { action: "studio_palette_create", entityType: PALETTES_TABLE, entityId: id, metadata: { kind, brand_id, name, colors } });
  return NextResponse.json({ data: (await loadPalettes(admin, { ids: [id] }))[0] ?? null, error: null });
}
