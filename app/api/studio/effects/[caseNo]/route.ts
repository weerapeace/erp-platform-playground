/**
 * 🎨 Creative Studio รอบ 11 — รูปตัวอย่างประจำข้อ (1–50)
 * PUT /api/studio/effects/<n>  → { asset_id: uuid | null, note? }  ใส่/เปลี่ยน/เอารูปออก (null) · หน้าเว็บย้อนได้ด้วยการส่งค่าเดิมกลับ
 *   รูปมาจากคลังกลาง (/api/assets อัปก่อน = ไม่เก็บซ้ำ) · ผลอ่านของรูปเก่าเก็บไว้ (ไม่นับในตารางคะแนนเมื่อรูปเปลี่ยน)
 * สิทธิ์ studio.edit · audit studio_effect_case (changes: auditDiff)
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { guardApi } from "@/lib/api-auth";
import { auditDiff, writeAuditFor } from "@/lib/audit";
import { STUDIO_EDIT, isUuid } from "@/lib/creative-studio";
import { EFFECT_CASES_TABLE, effectCase } from "@/lib/creative-studio-effects";
import { loadEffects } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

export async function PUT(request: NextRequest, ctx: { params: Promise<{ caseNo: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const n = Number((await ctx.params).caseNo);
  const c = effectCase(n);
  if (!c) return bad(t("ไม่พบข้อนี้", "Test case not found"), 404);
  let b: Record<string, unknown>;
  try { b = await request.json(); } catch { return bad(t("ข้อมูลไม่ถูกต้อง", "The data is not valid")); }
  const assetId = b.asset_id == null || b.asset_id === "" ? null : String(b.asset_id);
  if (assetId && !isUuid(assetId)) return bad(t("ต้องเลือกรูป", "Pick an image"));
  const admin = supabaseAdmin();
  if (assetId) {
    const { data: a } = await admin.from("assets").select("id, asset_type").eq("id", assetId).maybeSingle();
    if (!a) return bad(t("ไม่พบรูปนี้ในคลัง", "Image not found in the library"), 404);
    if ((a as { asset_type: string }).asset_type !== "image") return bad(t("ใช้ได้เฉพาะไฟล์รูป", "Image files only"));
  }
  const { data: prev } = await admin.from(EFFECT_CASES_TABLE).select("asset_id, note").eq("case_no", n).maybeSingle();
  const before = (prev as { asset_id: string | null; note: string | null } | null) ?? { asset_id: null, note: null };
  const after = { asset_id: assetId, note: "note" in b ? (String(b.note ?? "").trim().slice(0, 300) || null) : before.note };
  let uid: string | null = null;
  try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
  const { error } = await admin.from(EFFECT_CASES_TABLE).upsert({ case_no: n, ...after, updated_by: uid, updated_at: new Date().toISOString() });
  if (error) return bad(t("บันทึกไม่สำเร็จ กรุณาลองใหม่", "Could not save. Please try again"));
  await writeAuditFor(request, admin, { action: "studio_effect_case", entityType: EFFECT_CASES_TABLE, entityId: String(n), metadata: { case: c.th, changes: auditDiff(before, after) } });
  const { cases } = await loadEffects(admin);
  return NextResponse.json({ data: cases.find((x) => x.n === n) ?? { n, ...after, r2_key: null, updated_at: null }, before, error: null });
}
