/**
 * 🎨 Creative Studio รอบ 11 — AI อ่านรูปตัวอย่างประจำข้อ แล้วให้คะแนนอัตโนมัติ
 * POST /api/studio/effects/<n>/read  → { model?, force? }
 *   ใช้คำสั่งอ่านรูปเดียวกับรูปตัวอย่างในโปรเจกต์ (readSystemPrompt) → เทียบกับ "สิ่งที่ AI ต้องจับได้" (autoScore) → เก็บใน studio_effect_reads
 *   รูปเดิม + รุ่นเดิม เคยอ่านแล้ว = คืนผลเดิม (ไม่เสียเงินซ้ำ) เว้น force:true
 *   model ≠ รุ่นที่ตั้งในศูนย์ AI = เทียบรุ่น → ผู้ดูแลสตูดิโอ/ศูนย์ AI เท่านั้น (รุ่นใน STUDIO_COMPARE_MODELS · GPT เท่านั้น)
 * ศูนย์ AI "ai.studio_read_image" (ปิด/งบหมด = 409) · รูปส่งไป OpenAI ครั้งเดียว · สิทธิ์ studio.edit · audit ai_effect_read
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { imageParts, imagesToDataUrls, openAiKey } from "@/lib/ai-caption";
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { STUDIO_EDIT, STUDIO_MANAGE } from "@/lib/creative-studio";
import { READ_ASK, STUDIO_COMPARE_MODELS, STUDIO_READ_KEY, normalizeResult, readSystemPrompt, snapFonts } from "@/lib/creative-studio-refs";
import { EFFECT_CASES_TABLE, EFFECT_READS_TABLE, autoScore, effectCase } from "@/lib/creative-studio-effects";
import { libraryFonts, loadEffects, studioReadModel, studioReadPerCallThb } from "@/lib/creative-studio-server";
import { reqT } from "@/lib/lang-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 90;

const bad = (error: string, status = 400, extra: Record<string, unknown> = {}) => NextResponse.json({ data: null, error, ...extra }, { status });

export async function POST(request: NextRequest, ctx: { params: Promise<{ caseNo: string }> }): Promise<NextResponse> {
  const t = reqT(request);
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const n = Number((await ctx.params).caseNo);
  const c = effectCase(n);
  if (!c) return bad(t("ไม่พบข้อนี้", "Test case not found"), 404);
  let b: { model?: unknown; force?: unknown } = {};
  try { b = await request.json(); } catch { /* ค่าเริ่ม */ }
  const admin = supabaseAdmin();
  const { data: row } = await admin.from(EFFECT_CASES_TABLE).select("asset_id").eq("case_no", n).maybeSingle();
  const assetId = (row as { asset_id: string | null } | null)?.asset_id;
  if (!assetId) return bad(t("ข้อนี้ยังไม่มีรูปตัวอย่าง — ใส่รูปก่อน", "This case has no sample image yet — add one first"));

  const def = await studioReadModel();
  const model = typeof b.model === "string" && b.model ? b.model : def;
  const canSeeCost = await apiCan(request, "admin.paid_services");
  if (model !== def) {
    if (!(STUDIO_COMPARE_MODELS as readonly string[]).includes(model)) return bad(t("รุ่นนี้ยังไม่เปิดให้เทียบ", "This model is not open for comparison yet"));
    if (!canSeeCost && !(await apiCan(request, STUDIO_MANAGE))) return bad(t("เทียบรุ่นได้เฉพาะผู้ดูแลสตูดิโอ", "Only Studio admins can compare models"), 403);
  }
  const hide = <T extends { cost_thb: number | null }>(r: T): T => (canSeeCost ? r : { ...r, cost_thb: null });

  if (b.force !== true) {
    const { data: prev } = await admin.from(EFFECT_READS_TABLE).select("id").eq("case_no", n).eq("asset_id", assetId).eq("model", model)
      .is("deleted_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (prev) {
      const r = (await loadEffects(admin, { readIds: [(prev as { id: string }).id] })).reads[0];
      if (r) return NextResponse.json({ data: hide(r), reused: true, error: null });
    }
  }

  if (!openAiKey()) return bad(t("ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY", "AI is not set up — an admin must add OPENAI_API_KEY"));
  const { data: asset } = await admin.from("assets").select("r2_key").eq("id", assetId).maybeSingle();
  const key = (asset as { r2_key: string } | null)?.r2_key;
  const urls = key ? await imagesToDataUrls([key]) : [];
  if (!urls.length) return bad(t("อ่านไฟล์รูปไม่ได้ — ลองเปลี่ยนรูปใหม่", "Could not read the image file — try another image"));
  try {
    const lib = await libraryFonts(admin);
    const raw = await aiChat(STUDIO_READ_KEY, readSystemPrompt(lib.names), [{ type: "text", text: READ_ASK }, ...imageParts(urls, "high")], 2400, model, { request });
    const result = snapFonts(normalizeResult(raw), lib.names);
    const score = autoScore(c, result);
    const cost = await studioReadPerCallThb(model);
    let uid: string | null = null;
    try { uid = (await supabaseFromRequest(request).auth.getUser()).data.user?.id ?? null; } catch { /* */ }
    const { data: ins, error } = await admin.from(EFFECT_READS_TABLE).insert({
      case_no: n, asset_id: assetId, model, result, cost_thb: cost, auto_pass: score.pass, hits: score.hits, created_by: uid,
    }).select("id").single();
    if (error || !ins) return bad(t("บันทึกผลไม่สำเร็จ กรุณาลองใหม่", "Could not save the result. Please try again"));
    const id = (ins as { id: string }).id;
    await writeAuditFor(request, admin, { action: "ai_effect_read", entityType: EFFECT_READS_TABLE, entityId: id, metadata: { case_no: n, model, est_thb: cost, auto_pass: score.pass, hits: score.hits } });
    const r = (await loadEffects(admin, { readIds: [id] })).reads[0];
    return NextResponse.json({ data: r ? hide(r) : null, reused: false, error: null });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError) return bad(e.message, 409, { prompt_mode: true });
    console.error("[studio/effects/read]", e);
    return bad(t("AI อ่านรูปไม่สำเร็จ กรุณาลองใหม่", "The AI could not read the image. Please try again"), 502);
  }
}
