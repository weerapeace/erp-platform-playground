/**
 * 🎨 Creative Studio รอบ 12 — แก้/ลบ ชุดสี
 * PATCH  /api/studio/palettes/<id> { name?, colors?, sort_order?, restore? } → { data: PaletteRow }  (restore = กู้จากถังขยะ)
 * DELETE /api/studio/palettes/<id> → ถังขยะ (deleted_at) · กู้ได้
 * ชุดของแบรนด์ = studio.edit · ชุดสำเร็จรูป = studio.manage · audit studio_palette_update / studio_palette_delete (changes จาก → เป็น)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor, auditDiff } from "@/lib/audit";
import { STUDIO_EDIT, STUDIO_MANAGE, isUuid } from "@/lib/creative-studio";
import { PALETTES_TABLE, cleanPaletteColors, cleanPaletteName } from "@/lib/creative-studio-palette";
import { loadPalettes } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
type Ctx = { params: Promise<{ paletteId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function load(request: NextRequest, ctx: Ctx) {
  const t = reqT(request);
  const { paletteId } = await ctx.params;
  if (!isUuid(paletteId)) return { err: bad(t("ไม่พบชุดสีนี้", "Palette not found"), 404) };
  const admin = supabaseAdmin();
  const { data } = await admin.from(PALETTES_TABLE).select("id, kind, name, colors, sort_order, deleted_at").eq("id", paletteId).maybeSingle();
  const row = data as { id: string; kind: string; name: string; colors: unknown; sort_order: number; deleted_at: string | null } | null;
  if (!row) return { err: bad(t("ไม่พบชุดสีนี้", "Palette not found"), 404) };
  if (row.kind === "preset" && !(await apiCan(request, STUDIO_MANAGE))) return { err: bad(t("ชุดสำเร็จรูปแก้ได้เฉพาะผู้ดูแลสตูดิโอ", "Only Studio admins can edit presets"), 403) };
  return { admin, row };
}

export async function PATCH(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const r = await load(request, ctx);
  if ("err" in r) return r.err!;
  const { admin, row } = r;
  const patch: Record<string, unknown> = {};
  if (b.name !== undefined) { const n = cleanPaletteName(b.name); if (!n) return bad(t("ตั้งชื่อชุดสีก่อน", "Name the palette first")); patch.name = n; }
  if (b.colors !== undefined) { const c = cleanPaletteColors(b.colors); if (!c) return bad(t("ชุดสีต้องมีอย่างน้อย 2 สี", "A palette needs at least 2 colours")); patch.colors = c; }
  if (b.sort_order !== undefined && row.kind === "preset") patch.sort_order = Math.max(0, Math.round(Number(b.sort_order) || 0));
  if (b.restore === true) patch.deleted_at = null;
  if (!Object.keys(patch).length) return bad(t("ไม่มีอะไรเปลี่ยน", "Nothing has changed"));
  if (row.deleted_at && b.restore !== true) return bad(t("ชุดนี้อยู่ในถังขยะ — กู้คืนก่อน", "This set is in the trash — restore it first"), 409);
  const { error } = await admin.from(PALETTES_TABLE).update({ ...patch, updated_at: new Date().toISOString() }).eq("id", row.id);
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"), 500);
  const before = { name: row.name, colors: row.colors, sort_order: row.sort_order, deleted_at: row.deleted_at };
  await writeAuditFor(request, admin, { action: "studio_palette_update", entityType: PALETTES_TABLE, entityId: row.id, metadata: { kind: row.kind, changes: auditDiff(before, { ...before, ...patch }) } });
  return NextResponse.json({ data: (await loadPalettes(admin, { ids: [row.id] }))[0] ?? null, error: null });
}

export async function DELETE(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const r = await load(request, ctx);
  if ("err" in r) return r.err!;
  const { admin, row } = r;
  if (row.deleted_at) return NextResponse.json({ data: { id: row.id }, error: null });
  const now = new Date().toISOString();
  const { error } = await admin.from(PALETTES_TABLE).update({ deleted_at: now, updated_at: now }).eq("id", row.id);
  if (error) return bad(t("ลบไม่สำเร็จ กรุณาลองใหม่", "Could not delete. Please try again"), 500);
  await writeAuditFor(request, admin, { action: "studio_palette_delete", entityType: PALETTES_TABLE, entityId: row.id, metadata: { kind: row.kind, name: row.name, changes: auditDiff({ deleted_at: null }, { deleted_at: now }) } });
  return NextResponse.json({ data: { id: row.id }, error: null });
}
