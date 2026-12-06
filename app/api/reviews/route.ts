/**
 * หน้ารีวิวสินค้า (ทุกร้าน) — /api/reviews · คู่มือ docs/review-center.md · กติกา lib/review-center(.ts|-server.ts)
 *   GET                         รีวิว 180 วัน + ร้านไหนอ่าน/ตอบได้ + แม่แบบ (ข้อความสำเร็จรูปของแชต) + ค่าตั้งกฎ · reviews.view
 *   GET ?view=issues            ลูกค้าบ่นอะไร ต่อรุ่น (จากป้ายที่ AI อ่าน) + จดแล้วหรือยัง · reviews.view
 *   POST { action, … }
 *     reply     { items:[{id,text,source}] }   ส่งคำตอบขึ้นร้านจริง ⚠️ ลูกค้าเห็นทันที แก้/ลบไม่ได้ · reviews.reply · ≤ 50 ต่อครั้ง
 *     draft     { id, text|null }              เก็บ/ลบร่าง (ยังไม่ส่ง) · reviews.reply
 *     ai_draft  { id, hint }                   AI ร่างคำตอบ (ไม่บันทึก) · reviews.reply + ศูนย์ AI
 *     ai_tags   {}                             AI อ่านปัญหาจากรีวิวที่ยังไม่อ่าน (รอบละ ≤ 40) · reviews.reply + ศูนย์ AI
 *     issue     { parent_id, text, review_ids } จดเป็นปัญหาของสินค้า (parent_sku_issues เดิม) · reviews.reply
 *     unissue   { issue_id, review_ids }       ย้อน/ถอนเลขรีวิวออกจากปัญหา · reviews.reply
 *     sync      {}                             ดึงรีวิวตอนนี้ (อ่านจากร้าน) + กฎตอบอัตโนมัติ · reviews.view
 *     settings  { settings }                   บันทึกกฎ/โหมด · reviews.settings · audit changes
 *     lazada_probe { brand_id }                ลองดึงรีวิว Lazada (อ่านอย่างเดียว) · reviews.settings
 */
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { supabaseFromRequest } from "@/lib/supabase-auth-server";
import { apiCan, guardApi } from "@/lib/api-auth";
import { requestActor } from "@/lib/request-actor";
import { writeAudit } from "@/lib/audit";
import { featureAccess } from "@/lib/paid-services-server";
import { loadChatSettings, saveChatSettings } from "@/lib/chat/settings";
import { CONTENT_SYNC_KEY, syncMarketingContent } from "@/lib/marketing-content-server";
import {
  AUTO_MODE_TEXT, BULK_REPLY_MAX, cleanReviewSettings, groupIssues, isReplySource, needsAiTag, REVIEW_PLATFORMS, REVIEW_STARTER_TEMPLATES,
  type ReviewSettings,
} from "@/lib/review-center";
import {
  AI_KEY_DRAFT, AI_KEY_TAGS, aiDraftReply, aiTagReviews, brandNames, loadLazadaProbes, loadRecordedIssues, loadReviewRows, loadReviewSettings,
  probeLazadaReviews, recordReviewIssue, runReviewAutoRules, saveReviewSettings, sendReviewReplies, unlinkReviewIssue,
} from "@/lib/review-center-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

type Rec = Record<string, unknown>;
const UUID = /^[0-9a-f-]{36}$/i;
const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const aiFail = (e: unknown) => {
  const msg = e instanceof Error ? e.message : "AI ตอบกลับไม่สำเร็จ";
  const code = (e as { code?: string } | null)?.code;
  return NextResponse.json({ error: msg, code: code ?? null }, { status: code === "budget_exceeded" ? 429 : code === "service_off" || code === "access_denied" ? 403 : 502 });
};

/** ร้านที่เชื่อมไว้ (ไม่มีรหัสลับ) → การ์ดสถานะบนหัวหน้า */
async function shopStatus(admin: ReturnType<typeof supabaseAdmin>) {
  const { data: pf } = await admin.from("erp_platforms").select("id, code").in("code", REVIEW_PLATFORMS.map((p) => p.key));
  const codeOf = new Map(((pf ?? []) as { id: string; code: string }[]).map((p) => [p.id, p.code]));
  const { data } = codeOf.size ? await admin.from("platform_credentials").select("platform_id, brand_id, meta").in("platform_id", [...codeOf.keys()]) : { data: [] };
  return ((data ?? []) as { platform_id: string; brand_id: string; meta: { stage?: string } | null }[])
    .map((c) => ({ platform: codeOf.get(c.platform_id) ?? "", brand_id: c.brand_id, connected: c.meta?.stage === "connected" }));
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const denied = await guardApi(request, "reviews.view"); if (denied) return denied;
  const admin = supabaseAdmin();
  const sp = new URL(request.url).searchParams;
  try {
    if (sp.get("view") === "issues") {
      const rows = await loadReviewRows(admin, { days: 365 });
      const parentIds = [...new Set(rows.map((r) => r.parent_id).filter((x): x is string => !!x))];
      const recorded = await loadRecordedIssues(admin, parentIds);
      const groups = groupIssues(rows, recorded);
      return NextResponse.json({
        groups, untagged: rows.filter((r) => needsAiTag(r)).length,
        unmatched: rows.filter((r) => !r.parent_id && (r.ai_tags?.length ?? 0) > 0).length, error: null,
      });
    }
    const [rows, settings, chat, brands, shops, probes, canReply, canSettings, { data: sync }] = await Promise.all([
      loadReviewRows(admin), loadReviewSettings(admin), loadChatSettings(admin), brandNames(admin), shopStatus(admin), loadLazadaProbes(admin),
      apiCan(request, "reviews.reply"), apiCan(request, "reviews.settings"),
      admin.from("ui_config").select("value").eq("key", CONTENT_SYNC_KEY).maybeSingle(),
    ]);
    const ctx = { request };
    const [aiDraft, aiTags] = canReply ? await Promise.all([featureAccess(AI_KEY_DRAFT, ctx, true), featureAccess(AI_KEY_TAGS, ctx, true)]) : [false, false];
    return NextResponse.json({
      rows,
      brands: Object.fromEntries(brands),
      shops, lazada_probes: canSettings ? probes : {},
      templates: chat.quick_replies,
      settings: canSettings ? settings : { ...settings, rules: [] },
      mode_label: AUTO_MODE_TEXT[settings.mode].label,
      sync: (sync as { value?: unknown } | null)?.value ?? null,
      can: { reply: canReply, settings: canSettings, ai_draft: aiDraft, ai_tags: aiTags, templates: await apiCan(request, "chat.settings") },
      error: null,
    });
  } catch (e) {
    console.error("[api/reviews GET]", e);
    return bad("โหลดรีวิวไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  let body: Rec;
  try { body = await request.json(); } catch { return bad("invalid JSON"); }
  const action = String(body.action ?? "");
  const need = action === "sync" ? "reviews.view" : action === "settings" || action === "lazada_probe" ? "reviews.settings"
    : action === "seed_templates" || action === "unseed_templates" ? "chat.settings" : "reviews.reply";
  const denied = await guardApi(request, need); if (denied) return denied;
  const admin = supabaseAdmin();
  const actor = await requestActor(supabaseFromRequest(request));
  const who = { id: actor.id, name: actor.name };

  try {
    switch (action) {
      case "reply": {
        const raw = Array.isArray(body.items) ? (body.items as Rec[]) : [];
        if (!raw.length) return bad("เลือกรีวิวที่จะตอบก่อน");
        if (raw.length > BULK_REPLY_MAX) return bad(`ตอบได้ครั้งละไม่เกิน ${BULK_REPLY_MAX} รีวิว`);
        const items = raw.map((x) => ({ id: String(x.id ?? ""), text: String(x.text ?? ""), source: isReplySource(x.source) && x.source !== "auto" ? x.source : "manual" as const }))
          .filter((x) => UUID.test(x.id));
        const results = await sendReviewReplies(admin, items, who);
        const ok = results.filter((r) => r.ok).length;
        return NextResponse.json({ results, ok, failed: results.length - ok, error: ok ? null : results[0]?.error ?? "ส่งไม่สำเร็จ" }, { status: ok || !results.length ? 200 : 502 });
      }
      case "draft": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) return bad("ไม่พบรีวิว");
        const text = body.text == null ? null : String(body.text).slice(0, 1000);
        const { data: cur } = await admin.from("marketing_reviews").select("draft_reply, reply").eq("id", id).maybeSingle();
        const c = cur as { draft_reply: string | null; reply: string | null } | null;
        if (!c) return bad("ไม่พบรีวิว", 404);
        if (c.reply) return bad("รีวิวนี้ตอบไปแล้ว");
        const next = text && text.trim() ? text : null;
        await admin.from("marketing_reviews").update({ draft_reply: next, draft_rule: null, draft_at: next ? new Date().toISOString() : null }).eq("id", id);
        await writeAudit(admin, { action: next ? "review.draft" : "review.draft_delete", entityType: "marketing_review", entityId: id, actorId: actor.id, actorName: actor.name,
          metadata: { changes: [{ field: "draft_reply", old: c.draft_reply, new: next, label: "ร่างคำตอบ" }] } });
        return NextResponse.json({ ok: true, previous: c.draft_reply, error: null });
      }
      case "ai_draft": {
        const id = String(body.id ?? "");
        if (!UUID.test(id)) return bad("ไม่พบรีวิว");
        if (!(await featureAccess(AI_KEY_DRAFT, { request }, true))) return bad("ผู้ดูแลยังไม่เปิดให้คุณใช้ AI ร่างคำตอบ (ศูนย์ AI)", 403);
        try { return NextResponse.json({ text: await aiDraftReply(admin, id, String(body.hint ?? ""), { request }), error: null }); }
        catch (e) { return aiFail(e); }
      }
      case "ai_tags": {
        if (!(await featureAccess(AI_KEY_TAGS, { request }, true))) return bad("ผู้ดูแลยังไม่เปิดให้คุณใช้ AI สรุปปัญหา (ศูนย์ AI)", 403);
        try {
          const r = await aiTagReviews(admin, { request });
          await writeAudit(admin, { action: "review.ai_tags", entityType: "marketing_review", entityId: "batch", actorId: actor.id, actorName: actor.name, metadata: r });
          return NextResponse.json({ ...r, error: null });
        } catch (e) { return aiFail(e); }
      }
      case "issue": {
        const parentId = String(body.parent_id ?? "");
        const reviewIds = (Array.isArray(body.review_ids) ? body.review_ids : []).map(String).filter((x) => UUID.test(x)).slice(0, 500);
        if (!UUID.test(parentId)) return bad("รีวิวนี้ยังไม่ได้จับคู่กับรุ่นสินค้า (Parent SKU) — จับคู่ที่หน้า จับคู่สินค้า ก่อน");
        const r = await recordReviewIssue(admin, parentId, String(body.text ?? ""), reviewIds, who);
        return NextResponse.json({ ...r, error: null });
      }
      case "unissue": {
        const issueId = String(body.issue_id ?? "");
        const reviewIds = (Array.isArray(body.review_ids) ? body.review_ids : []).map(String).filter((x) => UUID.test(x));
        if (!UUID.test(issueId)) return bad("ไม่พบรายการปัญหา");
        const ok = await unlinkReviewIssue(admin, issueId, reviewIds, who);
        return ok ? NextResponse.json({ ok, error: null }) : bad("ไม่พบรายการปัญหา", 404);
      }
      case "seed_templates":
      case "unseed_templates": {
        // แม่แบบคำตอบเริ่มต้น (ข้อเสนอ 3) → ข้อความสำเร็จรูปของแชต · ย้อน = เอาเฉพาะตัวที่เพิ่งเพิ่มออก
        const chat = await loadChatSettings(admin);
        const starterIds = new Set(REVIEW_STARTER_TEMPLATES.map((t) => t.id));
        const before = chat.quick_replies;
        let after = before;
        if (action === "seed_templates") {
          const have = new Set(before.map((q) => q.id));
          after = [...before, ...REVIEW_STARTER_TEMPLATES.filter((t) => !have.has(t.id))];
        } else {
          const ids = new Set((Array.isArray(body.ids) ? body.ids : []).map(String).filter((x) => starterIds.has(x)));
          after = before.filter((q) => !ids.has(q.id));
        }
        const added = after.filter((q) => !before.some((b) => b.id === q.id)).map((q) => q.id);
        const removed = before.filter((q) => !after.some((a) => a.id === q.id)).map((q) => q.id);
        if (!added.length && !removed.length) return NextResponse.json({ ok: true, added, removed, templates: before, error: null });
        const err = await saveChatSettings(admin, { ...chat, quick_replies: after });
        if (err) return bad(err, 500);
        const names = (l: { label: string }[]) => l.map((q) => q.label).join(" · ") || "—";
        await writeAudit(admin, { action: action === "seed_templates" ? "chat.quick_replies.seed_review" : "chat.quick_replies.unseed_review", entityType: "chat_settings", entityId: "chat_settings",
          actorId: actor.id, actorName: actor.name, metadata: { changes: [{ field: "quick_replies", old: names(before), new: names(after), label: "ข้อความสำเร็จรูป" }], added, removed } });
        return NextResponse.json({ ok: true, added, removed, templates: (await loadChatSettings(admin)).quick_replies, error: null });
      }
      case "sync": {
        const s = await syncMarketingContent(admin, { deadline: Date.now() + 40_000 });
        const auto = await runReviewAutoRules(admin);
        return NextResponse.json({ reviews: s.reviews, auto, error: s.reviews.ok ? null : s.reviews.error ?? null });
      }
      case "settings": {
        const cur = await loadReviewSettings(admin);
        const next: ReviewSettings = cleanReviewSettings(body.settings);
        const err = await saveReviewSettings(admin, next);
        if (err) return bad("บันทึกค่าตั้งไม่สำเร็จ", 500);
        const ruleText = (s: ReviewSettings) => s.rules.map((r) => `${r.enabled ? "" : "(ปิด) "}${r.label || `${r.min}–${r.max}★`}`).join(" · ") || "—";
        await writeAudit(admin, { action: "review.settings", entityType: "review_settings", entityId: "review_settings", actorId: actor.id, actorName: actor.name,
          metadata: { changes: [
            ...(cur.mode !== next.mode ? [{ field: "mode", old: AUTO_MODE_TEXT[cur.mode].label, new: AUTO_MODE_TEXT[next.mode].label, label: "ตอบอัตโนมัติ" }] : []),
            ...(JSON.stringify(cur.rules) !== JSON.stringify(next.rules) ? [{ field: "rules", old: ruleText(cur), new: ruleText(next), label: "กฎ" }] : []),
            ...(cur.max_age_days !== next.max_age_days ? [{ field: "max_age_days", old: cur.max_age_days, new: next.max_age_days, label: "ตอบรีวิวไม่เก่ากว่า (วัน)" }] : []),
          ], previous: cur } });
        return NextResponse.json({ settings: next, previous: cur, error: null });
      }
      case "lazada_probe": {
        const brandId = String(body.brand_id ?? "");
        if (!UUID.test(brandId)) return bad("เลือกแบรนด์ก่อน");
        return NextResponse.json({ probe: await probeLazadaReviews(admin, brandId, who), error: null });
      }
      default: return bad("ไม่รู้จักคำสั่งนี้");
    }
  } catch (e) {
    console.error(`[api/reviews POST ${action}]`, e);
    return bad(e instanceof Error && /[ก-๙]/.test(e.message) ? e.message : "ทำรายการไม่สำเร็จ กรุณาลองใหม่", 500);
  }
}
