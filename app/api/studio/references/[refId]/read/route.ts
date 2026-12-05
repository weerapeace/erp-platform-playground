/**
 * 🎨 Creative Studio รอบ 2 — ✨ AI อ่านรูปตัวอย่าง (สีหลัก · กล่องจัดวาง · ฟอนต์ใกล้เคียง · อารมณ์ภาพ)
 * GET  /api/studio/references/<refId>/read  → { data: { configured, quota, cached, can_see_cost, model?, est_thb? } }  (ยังไม่เรียก AI)
 * POST /api/studio/references/<refId>/read  → { force? }  อ่านรูป → บันทึก ai_result · ทับผลเดิม (ผลเดิมเก็บใน audit ย้อนได้)
 *   รูปเดียวกัน (asset เดียวกัน) เคยอ่านแล้วที่ไหนก็ตาม = ยกผลมาให้ฟรี เว้นส่ง force:true (อ่านใหม่)
 * รอบ 9: ทุกครั้งที่อ่านเก็บผลดิบใน studio_ref_reads (ไว้เทียบว่าคนแก้อะไร) · ฟอนต์ตัดให้เหลือเฉพาะในคลังเรา (snapFonts)
 *   { compare: "<model>" } = เทียบโมเดล: อ่านรูปเดิมซ้ำด้วยรุ่นอื่น → เก็บเป็นผลสำรอง (ไม่ทับผลที่ใช้อยู่) · ผู้ดูแลสตูดิโอ/ศูนย์ AI เท่านั้น
 * ศูนย์ AI key "ai.studio_read_image" (เปิด-ปิด · รุ่น · งบ · โควตาต่อคน) ผ่าน aiChat · รุ่นเริ่ม gpt-4.1-mini
 * รูปส่งไป OpenAI ครั้งเดียว ไม่ถูกเก็บที่นั่น · สิทธิ์ studio.edit · audit ai_read
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { apiCan, guardApi } from "@/lib/api-auth";
import { writeAuditFor } from "@/lib/audit";
import { imageParts, imagesToDataUrls, openAiKey } from "@/lib/ai-caption";
import { AI_MODEL_CHOICES } from "@/lib/ai-caption-models";
import { aiChat, BudgetExceededError, callTokensFor, loadServiceSettings, ServiceOffError, usageAllowance } from "@/lib/paid-services-server";
import { callCostThb } from "@/lib/paid-services";
import { STUDIO_EDIT, STUDIO_MANAGE, isUuid } from "@/lib/creative-studio";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { READ_ASK, STUDIO_COMPARE_MODELS, STUDIO_READ_DEFAULT_MODEL, STUDIO_READ_KEY, STUDIO_REFS_TABLE, normalizeResult, readSystemPrompt, snapFonts } from "@/lib/creative-studio-refs";
import { libraryFonts, loadStudioRefs, recordRead } from "@/lib/creative-studio-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 90;

type Ctx = { params: Promise<{ refId: string }> };
const bad = (error: string, status = 400) => NextResponse.json({ data: null, error }, { status });

async function modelFor(): Promise<string> {
  return (await loadServiceSettings()).get(STUDIO_READ_KEY)?.model || STUDIO_READ_DEFAULT_MODEL;
}
/** ราคาต่อครั้ง — มีประวัติ = เฉลี่ยจริง · ยังไม่เคยใช้ = ประมาณ (รูป 1 รูป high ~3,000 token + คำสั่ง ~600 · ตอบ ~900) */
async function perCallThb(model: string): Promise<number> {
  const t = await callTokensFor(STUDIO_READ_KEY);
  if (t.source === "history") return callCostThb(model, t);
  const m = AI_MODEL_CHOICES.find((x) => x.id === model) ?? AI_MODEL_CHOICES[0];
  return Math.round(((3600 * m.inPerM + 900 * m.outPerM) / 1e6) * 100) / 100;
}

async function loadRef(ctx: Ctx) {
  const { refId } = await ctx.params;
  if (!isUuid(refId)) return null;
  const admin = supabaseAdmin();
  const { data } = await admin.from(STUDIO_REFS_TABLE).select("id, project_id, asset_id, is_active, ai_result, ai_model, ai_read_at").eq("id", refId).maybeSingle();
  if (!data) return null;
  const r = data as { id: string; project_id: string; asset_id: string; is_active: boolean; ai_result: unknown; ai_model: string | null; ai_read_at: string | null };
  const { data: cached } = await admin.from(STUDIO_REFS_TABLE).select("id, ai_result, ai_model, ai_read_at")
    .eq("asset_id", r.asset_id).neq("id", r.id).not("ai_result", "is", null).not("ai_read_at", "is", null)
    .order("ai_read_at", { ascending: false }).limit(1).maybeSingle();
  return { ref: r, cached: cached as { id: string; ai_result: unknown; ai_model: string | null; ai_read_at: string } | null };
}

export async function GET(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const l = await loadRef(ctx);
  if (!l) return bad("ไม่พบรูปตัวอย่างนี้", 404);
  const [model, canSeeCost, canManage] = await Promise.all([modelFor(), apiCan(request, "admin.paid_services"), apiCan(request, STUDIO_MANAGE)]);
  const perCall = await perCallThb(model);
  const compareModels = canSeeCost || canManage
    ? await Promise.all(STUDIO_COMPARE_MODELS.map(async (id) => ({ id, ...(canSeeCost ? { est_thb: await perCallThb(id) } : {}) })))
    : [];
  const quota = await usageAllowance(STUDIO_READ_KEY, { request }, perCall);
  return NextResponse.json({ data: {
    configured: !!openAiKey(), quota, cached: !!l.cached, can_see_cost: canSeeCost,
    ...(canSeeCost ? { model, est_thb: perCall } : {}),
    compare_models: compareModels, current_model: l.ref.ai_model,
  }, error: null });
}

export async function POST(request: NextRequest, ctx: Ctx): Promise<NextResponse> {
  const denied = await guardApi(request, STUDIO_EDIT); if (denied) return denied;
  const l = await loadRef(ctx);
  if (!l) return bad("ไม่พบรูปตัวอย่างนี้", 404);
  if (!l.ref.is_active) return bad("รูปนี้อยู่ในถังขยะ — กู้คืนก่อน", 409);
  let body: { force?: unknown; compare?: unknown } = {};
  try { body = await request.json(); } catch { /* ไม่มี body = ค่าเริ่ม */ }
  const admin = supabaseAdmin();
  const now = new Date().toISOString();
  const before = { ai_result: l.ref.ai_result, ai_model: l.ref.ai_model, ai_read_at: l.ref.ai_read_at };
  let me: string | null = null;
  try { const { data: { user } } = await supabaseFromRequest(request).auth.getUser(); me = user?.id ?? null; } catch { /* */ }
  const compare = typeof body.compare === "string" ? body.compare : null;
  if (compare) {
    if (!(STUDIO_COMPARE_MODELS as readonly string[]).includes(compare)) return bad("รุ่นนี้ยังไม่เปิดให้เทียบ");
    const [mg, pa] = await Promise.all([apiCan(request, STUDIO_MANAGE), apiCan(request, "admin.paid_services")]);
    if (!mg && !pa) return bad("เทียบโมเดลได้เฉพาะผู้ดูแลสตูดิโอ", 403);
  }

  // ยกผลเดิมของรูปเดียวกันมาใช้ (ฟรี)
  if (l.cached && body.force !== true && !compare) {
    const { error } = await admin.from(STUDIO_REFS_TABLE).update({
      ai_result: l.cached.ai_result, ai_model: l.cached.ai_model, ai_read_at: l.cached.ai_read_at, ai_cost_thb: 0, ai_edited_at: null, updated_at: now,
    }).eq("id", l.ref.id);
    if (error) return bad("บันทึกผลไม่สำเร็จ กรุณาลองใหม่");
    await recordRead(admin, { ref_id: l.ref.id, model: l.cached.ai_model, result: l.cached.ai_result, cost_thb: 0, chosen: true, created_by: me });
    await writeAuditFor(request, admin, { action: "ai_read", entityType: STUDIO_REFS_TABLE, entityId: l.ref.id, metadata: { project_id: l.ref.project_id, reused_from: l.cached.id, before } });
    return NextResponse.json({ data: (await loadStudioRefs(admin, l.ref.project_id, { ids: [l.ref.id] }))[0] ?? null, reused: true, error: null });
  }

  if (!openAiKey()) return bad("ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY");
  const { data: asset } = await admin.from("assets").select("r2_key").eq("id", l.ref.asset_id).maybeSingle();
  const key = (asset as { r2_key: string } | null)?.r2_key;
  const urls = key ? await imagesToDataUrls([key]) : [];
  if (!urls.length) return bad("อ่านไฟล์รูปไม่ได้ — ลองลบแล้วเพิ่มรูปใหม่");

  const model = compare ?? await modelFor();
  try {
    const lib = await libraryFonts(admin);
    const raw = await aiChat(STUDIO_READ_KEY, readSystemPrompt(lib.names),
      [{ type: "text", text: READ_ASK }, ...imageParts(urls, "high")], 2400, model, { request });
    const result = snapFonts(normalizeResult(raw), lib.names);
    const cost = await perCallThb(model);
    if (compare) {
      const readId = await recordRead(admin, { ref_id: l.ref.id, model, result, cost_thb: cost, chosen: false, created_by: me });
      await writeAuditFor(request, admin, { action: "ai_read_compare", entityType: STUDIO_REFS_TABLE, entityId: l.ref.id, metadata: { project_id: l.ref.project_id, model, est_thb: cost, read_id: readId } });
      return NextResponse.json({ data: { id: readId, ref_id: l.ref.id, model, result, cost_thb: cost, chosen: false, created_at: now }, compare: true, error: null });
    }
    const { error } = await admin.from(STUDIO_REFS_TABLE).update({
      ai_result: result, ai_model: model, ai_read_at: now, ai_cost_thb: cost, ai_edited_at: null, updated_at: now,
    }).eq("id", l.ref.id);
    if (error) return bad("บันทึกผลไม่สำเร็จ กรุณาลองใหม่");
    await recordRead(admin, { ref_id: l.ref.id, model, result, cost_thb: cost, chosen: true, created_by: me });
    await writeAuditFor(request, admin, { action: "ai_read", entityType: STUDIO_REFS_TABLE, entityId: l.ref.id, metadata: { project_id: l.ref.project_id, model, est_thb: cost, before } });
    return NextResponse.json({ data: (await loadStudioRefs(admin, l.ref.project_id, { ids: [l.ref.id] }))[0] ?? null, reused: false, error: null });
  } catch (e) {
    if (e instanceof ServiceOffError || e instanceof BudgetExceededError) return bad(e.message, 409);
    console.error("[studio/read]", e);
    return bad("AI อ่านรูปไม่สำเร็จ กรุณาลองใหม่ หรือใส่สี/กล่องเอง", 502);
  }
}
