/**
 * /api/ai/caption-draft — ✨ "ให้ AI ร่าง" แคปชั่นทุกแพลตฟอร์มที่ติ๊ก "ลงที่:" (เจ้าของสั่ง 2026-12-14)
 *
 * GET  ?content_id=&platforms=a,b
 *   → { data: { settings: { brand, post, brand_saved }, issue, allowed, can_apply, quota, configured, est_thb?, model? } }
 *     est_thb/model = เฉพาะผู้มี admin.paid_services (พนักงานเห็นแค่ "ใช้ได้อีก N ครั้ง")
 * POST { op: "draft", content_id, platforms[], settings?, extra?, apply? }
 *   → { data: { results: DraftResult[], template, images, before?, quota } }
 *   apply = true → เขียนลง erp_creative_content_captions เลย (สั่งหลายโพสต์จากปฏิทิน · ต้องมี tasks.edit) + คืน before ไว้ย้อนกลับ
 *   apply ไม่ส่ง = คืนผลให้ลิ้นชักใส่ช่อง (ผู้ใช้กดบันทึกเอง)
 * POST { op: "hashtags", content_id, platform, caption?, settings? } → { data: { hashtags } }
 * POST { op: "shorten", content_id, platform, text, max } → { data: { caption } }
 * POST { op: "restore", content_id, before: [{ platform, caption, hashtags }] } → ย้อนกลับผลของ apply (tasks.edit)
 *
 * สิทธิ์: ใช้ AI = ai.caption (+ศูนย์ AI) · เขียนลงโพสต์ = tasks.edit (เหมือนปุ่มบันทึกแคปชั่น) · audit ai_caption_draft / ai_caption_draft.restore
 * ของกลาง: lib/caption-draft (pure) · lib/caption-draft-server (AI + ข้อมูล) · aiChat ai.caption place "draft"
 */
import { NextRequest, NextResponse } from "next/server";
import { apiCan } from "@/lib/api-auth";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { auditDiff, writeAudit } from "@/lib/audit";
import { CAPTION_MODEL, openAiKey } from "@/lib/ai-caption";
import { AI_MODEL_CHOICES, reasoningExtraOut } from "@/lib/ai-caption-models";
import { effectiveModel, featureAccess, usageAllowance } from "@/lib/paid-services-server";
import { normalizeDraftSettings, type DraftSettings } from "@/lib/caption-draft";
import { DRAFT_AI_KEY, DRAFT_PLACE, draftCaptions, generateHashtags, loadContents, loadDraftSettings, loadIssueData, shortenCaption } from "@/lib/caption-draft-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 120;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const noAccess = () => NextResponse.json({ error: "คุณยังไม่ได้รับสิทธิ์ใช้ AI เขียนแคปชั่น — ขอสิทธิ์จากผู้ดูแล (ศูนย์ AI → ใครใช้ได้)" }, { status: 401 });
const canUse = async (request: NextRequest) => featureAccess(DRAFT_AI_KEY, { request }, await apiCan(request, "ai.caption"));
const cleanPlatforms = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : String(v ?? "").split(",")).map((x) => String(x).trim()).filter((x) => /^[a-z0-9_]{2,30}$/.test(x)))].slice(0, 10);
const model = async () => (await effectiveModel(DRAFT_AI_KEY, CAPTION_MODEL, DRAFT_PLACE)) ?? CAPTION_MODEL;
/** ค่าใช้จ่ายประมาณต่อ 1 โพสต์ (บาท): รูปละ ~2,800 token + ข้อความ ~2,500 · ตอบ ~450/แพลตฟอร์ม */
function estThb(modelId: string, images: number, platforms: number): number {
  const m = AI_MODEL_CHOICES.find((x) => x.id === modelId) ?? AI_MODEL_CHOICES[0];
  const tin = 2800 * images + 2500, tout = 450 * Math.max(1, platforms) + reasoningExtraOut(m.id);
  return Math.round(((tin * m.inPerM + tout * m.outPerM) / 1e6) * 100) / 100;
}
async function actor(request: NextRequest) {
  const { data: u } = await supabaseFromRequest(request).auth.getUser();
  return { id: u?.user?.id ?? null, name: u?.user?.email ?? null };
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  if (!(await apiCan(request, "tasks.view"))) return NextResponse.json({ error: "ไม่มีสิทธิ์ดูคอนเทนต์" }, { status: 401 });
  const sp = new URL(request.url).searchParams;
  const contentId = (sp.get("content_id") ?? "").trim();
  if (!UUID_RE.test(contentId)) return NextResponse.json({ error: "ต้องระบุ content_id" }, { status: 400 });
  const admin = supabaseAdmin();
  const [c] = await loadContents(admin, [contentId]);
  if (!c) return NextResponse.json({ error: "ไม่พบคอนเทนต์" }, { status: 404 });
  const platforms = cleanPlatforms(sp.get("platforms") || (c.platforms ?? []).join(","));
  const [settings, [issue], allowed, canApply, canSeeCost, m] = await Promise.all([
    loadDraftSettings(admin, c.brand_id, c.id), loadIssueData(admin, [c]), canUse(request), apiCan(request, "tasks.edit"), apiCan(request, "admin.paid_services"), model(),
  ]);
  const per = estThb(m, 3, platforms.length);   // ประมาณจากรูป 3 ใบ (ค่าจริงคืนหลังร่างเสร็จ)
  const quota = await usageAllowance(DRAFT_AI_KEY, { request, place: DRAFT_PLACE }, per);
  return NextResponse.json({ data: {
    settings: { brand: settings.brand, post: settings.post, brand_saved: settings.brandSaved }, issue, allowed, can_apply: canApply, quota, configured: !!openAiKey(),
    ...(canSeeCost ? { est_thb: per, model: m } : {}),
  }, error: null });
}

type Body = { op?: string; content_id?: string; platforms?: unknown; platform?: string; settings?: unknown; extra?: string; apply?: boolean; caption?: string; text?: string; max?: number; before?: unknown };

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: Body;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "invalid JSON" }, { status: 400 }); }
  const op = body.op ?? "draft";
  const contentId = String(body.content_id ?? "").trim();
  if (!UUID_RE.test(contentId)) return NextResponse.json({ error: "ต้องระบุ content_id" }, { status: 400 });
  const admin = supabaseAdmin();
  const [c] = await loadContents(admin, [contentId]);
  if (!c) return NextResponse.json({ error: "ไม่พบคอนเทนต์" }, { status: 404 });
  const who = await actor(request);

  // ── ย้อนกลับผลของ apply (ไม่เรียก AI) ──
  if (op === "restore") {
    if (!(await apiCan(request, "tasks.edit"))) return NextResponse.json({ error: "ไม่มีสิทธิ์แก้คอนเทนต์" }, { status: 401 });
    const before = (Array.isArray(body.before) ? body.before : []) as { platform?: string; caption?: string | null; hashtags?: string | null }[];
    const { data: cur } = await admin.from("erp_creative_content_captions").select("platform, caption, hashtags").eq("content_id", contentId);
    const curMap = new Map(((cur ?? []) as { platform: string; caption: string | null; hashtags: string | null }[]).map((r) => [r.platform, r]));
    let n = 0;
    for (const b of before) {
      const p = String(b.platform ?? ""); if (!curMap.has(p)) continue;
      const { error } = await admin.from("erp_creative_content_captions").update({ caption: b.caption ?? "", hashtags: b.hashtags ?? "", updated_at: new Date().toISOString() }).eq("content_id", contentId).eq("platform", p);
      if (!error) n++;
    }
    await writeAudit(admin, { action: "ai_caption_draft.restore", entityType: "creative_content", entityId: contentId, actorId: who.id, actorName: who.name, metadata: { restored: n } }).catch(() => false);
    return NextResponse.json({ data: { restored: n }, error: null });
  }

  if (!(await canUse(request))) return noAccess();
  if (!openAiKey()) return NextResponse.json({ error: "ยังไม่ได้ตั้งค่า AI — ผู้ดูแลต้องใส่ค่า OPENAI_API_KEY แล้ว redeploy" }, { status: 400 });
  const canPick = await apiCan(request, "admin.paid_services");
  const ctx = { request, forceModel: null as string | null };
  const saved = await loadDraftSettings(admin, c.brand_id, c.id);
  const settings: DraftSettings = body.settings ? normalizeDraftSettings(body.settings) : (saved.post ?? saved.brand);

  try {
    if (op === "hashtags") {
      const platform = cleanPlatforms([body.platform])[0];
      if (!platform) return NextResponse.json({ error: "ต้องระบุแพลตฟอร์ม" }, { status: 400 });
      const hashtags = await generateHashtags(admin, c, platform, settings, String(body.caption ?? "").slice(0, 4000), ctx);
      await writeAudit(admin, { action: "ai_caption_hashtags", entityType: "creative_content", entityId: contentId, actorId: who.id, actorName: who.name, metadata: { platform, count: hashtags.length } }).catch(() => false);
      return NextResponse.json({ data: { hashtags }, error: null });
    }
    if (op === "shorten") {
      const platform = cleanPlatforms([body.platform])[0];
      const text = String(body.text ?? "").slice(0, 70000); const max = Math.max(20, Math.min(70000, Number(body.max) || 0));
      if (!platform || !text.trim() || !Number(body.max)) return NextResponse.json({ error: "ต้องระบุแพลตฟอร์ม ข้อความ และลิมิต" }, { status: 400 });
      const caption = await shortenCaption(platform, text, max, ctx);
      await writeAudit(admin, { action: "ai_caption_shorten", entityType: "creative_content", entityId: contentId, actorId: who.id, actorName: who.name, metadata: { platform, from: Array.from(text).length, to: Array.from(caption).length, max } }).catch(() => false);
      return NextResponse.json({ data: { caption }, error: null });
    }

    // ── op "draft" ──
    const platforms = cleanPlatforms(body.platforms ?? c.platforms ?? []);
    if (!platforms.length) return NextResponse.json({ error: "ยังไม่ได้ติ๊กว่าจะลงที่ไหน" }, { status: 400 });
    const apply = body.apply === true;
    if (apply && !(await apiCan(request, "tasks.edit"))) return NextResponse.json({ error: "ไม่มีสิทธิ์แก้คอนเทนต์ (บันทึกแคปชั่น)" }, { status: 401 });
    const { data: capRows } = await admin.from("erp_creative_content_captions").select("platform, caption, hashtags, caption_type").eq("content_id", contentId);
    const rows = (capRows ?? []) as { platform: string; caption: string | null; hashtags: string | null; caption_type: string | null }[];
    const existing = new Map(rows.map((r) => [r.platform, r.caption ?? ""]));
    const r = await draftCaptions(admin, c, platforms, settings, existing, ctx, String(body.extra ?? "").trim().slice(0, 1200));
    const m = canPick ? await model() : null;

    let before: { platform: string; caption: string; hashtags: string }[] | undefined;
    let changes: ReturnType<typeof auditDiff> = [];
    if (apply) {
      before = [];
      for (const res of r.results) {
        if (res.skipped || res.alternative || !res.caption) continue;
        const old = rows.find((x) => x.platform === res.platform);
        const row: Record<string, unknown> = { caption: res.caption, hashtags: res.hashtags.join(" "), updated_at: new Date().toISOString(), ...(r.template ? { caption_type: r.template } : {}) };
        const { error } = old
          ? await admin.from("erp_creative_content_captions").update(row).eq("content_id", contentId).eq("platform", res.platform)
          : await admin.from("erp_creative_content_captions").insert({ content_id: contentId, platform: res.platform, ...row });
        if (error) continue;
        before.push({ platform: res.platform, caption: old?.caption ?? "", hashtags: old?.hashtags ?? "" });
        changes = changes.concat(auditDiff({ [`${res.platform}.caption`]: old?.caption ?? "" }, { [`${res.platform}.caption`]: res.caption }));
      }
    }
    await writeAudit(admin, { action: "ai_caption_draft", entityType: "creative_content", entityId: contentId, actorId: who.id, actorName: who.name,
      metadata: { platforms, apply, images: r.images, styles: platforms.map((p) => `${p}:${settings.styles[p] ?? "default"}`), lang: settings.lang, existing: settings.existing, sources: settings.sources, written: before?.length ?? 0, changes } }).catch(() => false);
    const quota = await usageAllowance(DRAFT_AI_KEY, { request, place: DRAFT_PLACE }, estThb(m ?? CAPTION_MODEL, r.images, platforms.length));
    return NextResponse.json({ data: { results: r.results, template: r.template, images: r.images, before, quota, ...(m ? { est_thb: estThb(m, r.images, platforms.length) } : {}) }, error: null });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message || "AI ร่างไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 502 });
  }
}
