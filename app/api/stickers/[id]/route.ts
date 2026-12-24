/**
 * PATCH /api/stickers/<asset id> — แก้สติกเกอร์ 1 ชิ้น (สิทธิ์ assets.edit · audit)
 *   { name?, name_en?, category?, brand_id? } · { palette_add: {id?, name, name_en, map} } · { palette_remove: id }
 *   ตัวสติกเกอร์ต้นฉบับไม่เปลี่ยน — ชุดสีเป็นแค่ "แผนที่สี" ที่เลือกใช้ทับ
 */
import { NextRequest, NextResponse } from "next/server";
import { guardApi } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { STICKER_PALETTE_MAX, STICKER_TABLE, cleanPalettes, cleanStickerCategory, cleanStickerName } from "@/lib/stickers";
import { loadStickers } from "@/lib/sticker-server";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f-]{36}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function PATCH(request: NextRequest, ctx: { params: Promise<{ id: string }> }): Promise<NextResponse> {
  const denied = await guardApi(request, "assets.edit"); if (denied) return denied;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("ไม่พบสติกเกอร์", 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const admin = supabaseAdmin();
  try {
    const [cur] = await loadStickers(admin, { ids: [id] });
    if (!cur) return bad("ไม่พบสติกเกอร์", 404);
    const now = new Date().toISOString();
    const asset: Record<string, unknown> = {}, st: Record<string, unknown> = {};
    if ("name" in b) { const n = cleanStickerName(b.name); if (!n) return bad("ใส่ชื่อสติกเกอร์ก่อน"); asset.title = n; }
    if ("brand_id" in b) asset.brand_id = UUID.test(String(b.brand_id ?? "")) ? b.brand_id : null;
    if ("name_en" in b) st.name_en = cleanStickerName(b.name_en) || null;
    if ("category" in b) st.category = cleanStickerCategory(b.category);
    if (b.palette_add) {
      const add = cleanPalettes([{ ...(b.palette_add as object), id: (b.palette_add as { id?: string }).id ?? crypto.randomUUID().slice(0, 12) }])[0];
      if (!add) return bad("ชุดสีไม่ถูกต้อง — ใส่ชื่อและเปลี่ยนอย่างน้อย 1 สี");
      if (cur.palettes.length >= STICKER_PALETTE_MAX) return bad(`เก็บได้ไม่เกิน ${STICKER_PALETTE_MAX} ชุดสีต่อชิ้น — ลบชุดเก่าก่อน`);
      st.palettes = [...cur.palettes.filter((p) => p.id !== add.id), add];
    }
    if (typeof b.palette_remove === "string") st.palettes = cur.palettes.filter((p) => p.id !== b.palette_remove);
    if (Object.keys(asset).length) {
      const { error } = await admin.from("assets").update({ ...asset, updated_at: now }).eq("id", id);
      if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
    }
    if (Object.keys(st).length) {
      const { error } = await admin.from(STICKER_TABLE).update({ ...st, updated_at: now }).eq("asset_id", id);
      if (error) return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500);
    }
    const before = { title: cur.asset.title, brand_id: cur.brand_id, name_en: cur.name_en, category: cur.category, palettes: cur.palettes };
    const changes = auditDiff(before, { ...asset, ...st });
    if (changes.length) await writeAuditFor(request, admin, { action: "update", entityType: STICKER_TABLE, entityId: id, metadata: { name: cur.asset.title, changes } });
    return NextResponse.json({ data: (await loadStickers(admin, { ids: [id] }))[0] ?? null, error: null });
  } catch (e) { console.error("[stickers patch]", e); return bad("บันทึกไม่สำเร็จ กรุณาลองใหม่", 500); }
}
