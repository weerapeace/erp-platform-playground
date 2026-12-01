/**
 * หน้ารีวิวสินค้า (ทุกร้าน) — ฝั่ง server เท่านั้น (กติกาล้วน = lib/review-center.ts · คู่มือ docs/review-center.md)
 *   - loadReviewRows       รีวิวทุกร้าน + ชื่อสินค้า/รุ่น (Parent SKU) จากตาราง marketing_reviews เดิม
 *   - sendReviewReplies    ส่งคำตอบขึ้นร้าน (ตอนนี้ Shopee) — ⚠️ ลูกค้าเห็นทันที · Shopee ตอบได้ครั้งเดียว แก้/ลบไม่ได้
 *   - runReviewAutoRules   กฎตอบอัตโนมัติหลังดึงรีวิวรอบใหม่ (ปิด = ไม่ทำอะไร · ทดลอง = ร่างไว้ · ตอบจริง = ส่ง)
 *   - aiTagReviews / aiDraftReply   AI อ่านปัญหาจากรีวิว (ข้อ 3) · AI ร่างคำตอบ — ผ่านด่านกลาง aiChat (ศูนย์ AI)
 *   - recordReviewIssue / unlinkReviewIssue   จดเป็น "ปัญหาของสินค้า" ตัวเดิม (parent_sku_issues · review_ids นับครั้ง)
 *   - probeLazadaReviews   ลองดึงรีวิว Lazada (อ่านอย่างเดียว) — เก็บตัวอย่างคำตอบไว้ดูว่าแอปมีสิทธิ์ไหม
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { writeAudit } from "@/lib/audit";
import { fetchAllPages } from "@/lib/fetch-all";
import { shopeeErrorText, shopeeFetch } from "@/lib/shopee";
import { lazErrorText, lazApiGet } from "@/lib/lazada";
import { getPlatformId, shopeeTokenOrReason } from "@/app/api/shopee/shared";
import { lazTokenOrReason } from "@/app/api/lazada/shared";
import { loadChatSettings } from "@/lib/chat/settings";
import { aiChat, type UseCtx } from "@/lib/paid-services-server";
import { brandProfileBlock } from "@/lib/marketing/brand-profile-server";
import {
  AI_TAG_BATCH, autoReplyPlan, cleanReviewSettings, cleanTag, cleanTags, needsAiTag, renderReviewReply, replyProblem,
  reviewPlatformInfo, type ReviewListRow, type ReviewReplySource, type ReviewSettings,
} from "@/lib/review-center";

type Admin = ReturnType<typeof supabaseAdmin>;
type Rec = Record<string, unknown>;
export type Actor = { id: string | null; name: string | null };

export const REVIEW_SETTINGS_KEY = "review_settings";
export const LAZADA_PROBE_KEY = "review_lazada_probe";
export const AI_KEY_DRAFT = "ai.review_reply";
export const AI_KEY_TAGS = "ai.review_issues";
const ENTITY = "marketing_review";
const str = (v: unknown) => String(v ?? "").trim();

// ── ค่าตั้ง ─────────────────────────────────────────────

export async function loadReviewSettings(admin: Admin): Promise<ReviewSettings> {
  const { data } = await admin.from("ui_config").select("value").eq("key", REVIEW_SETTINGS_KEY).maybeSingle();
  return cleanReviewSettings((data as { value?: unknown } | null)?.value ?? null);
}
export async function saveReviewSettings(admin: Admin, next: ReviewSettings): Promise<string | null> {
  const { error } = await admin.from("ui_config").upsert({ key: REVIEW_SETTINGS_KEY, value: next, updated_at: new Date().toISOString() }, { onConflict: "key" });
  return error ? error.message : null;
}

// ── โหลดรายการ ─────────────────────────────────────────────

const ROW_COLS = "id, platform, brand_id, comment_id, item_id, order_sn, rating, comment, images, hidden, created_at_shop, reply, replied_at, reply_source, replied_by_name, reply_error, draft_reply, draft_rule, draft_at, ai_tags, ai_tagged_at";
export type ReviewDbRow = {
  id: string; platform: string; brand_id: string | null; comment_id: string; item_id: string | null; order_sn: string | null;
  rating: number | null; comment: string | null; images: unknown; hidden: boolean; created_at_shop: string | null;
  reply: string | null; replied_at: string | null; reply_source: string | null; replied_by_name: string | null; reply_error: string | null;
  draft_reply: string | null; draft_rule: string | null; draft_at: string | null; ai_tags: unknown; ai_tagged_at: string | null;
};
export type ReviewRowOut = ReviewListRow & {
  replied_at: string | null; replied_by_name: string | null; reply_error: string | null; draft_rule: string | null; draft_at: string | null; ai_tagged_at: string | null;
};

/** รายการสินค้าบนร้าน → ชื่อ + รุ่น (Parent SKU) · คีย์ = "<platform>:<item_id>" */
async function loadItemInfo(admin: Admin, rows: readonly ReviewDbRow[]): Promise<Map<string, { title: string; parentId: string | null }>> {
  const out = new Map<string, { title: string; parentId: string | null }>();
  const byPlatform = new Map<string, Set<string>>();
  for (const r of rows) if (r.item_id) { const s = byPlatform.get(r.platform) ?? new Set<string>(); s.add(r.item_id); byPlatform.set(r.platform, s); }
  for (const [platform, ids] of byPlatform) {
    const pid = await getPlatformId(admin, platform);
    if (!pid) continue;
    const list = [...ids];
    for (let i = 0; i < list.length; i += 200) {
      const { data } = await admin.from("platform_catalog_listings").select("external_product_id, title, matched_parent_sku_id")
        .eq("platform_id", pid).in("external_product_id", list.slice(i, i + 200));
      for (const x of (data ?? []) as { external_product_id: string; title: string | null; matched_parent_sku_id: string | null }[]) {
        out.set(`${platform}:${x.external_product_id}`, { title: x.title ?? "", parentId: x.matched_parent_sku_id });
      }
    }
  }
  return out;
}

const imagesOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter((u) => /^https?:\/\//.test(u)).slice(0, 9) : []);
const tagsOf = (v: unknown): string[] | null => (Array.isArray(v) ? cleanTags(v) : null);

/** รีวิวย้อนหลัง N วัน (ค่าเริ่ม 180) + ชื่อสินค้า/รุ่น · ใหม่ก่อน */
export async function loadReviewRows(admin: Admin, opts: { days?: number; ids?: string[] } = {}): Promise<ReviewRowOut[]> {
  const since = new Date(Date.now() - (opts.days ?? 180) * 86_400_000).toISOString();
  const raw = opts.ids
    ? ((await admin.from("marketing_reviews").select(ROW_COLS).in("id", opts.ids)).data ?? []) as ReviewDbRow[]
    : await fetchAllPages<ReviewDbRow>((a, b) => admin.from("marketing_reviews").select(ROW_COLS).gte("created_at_shop", since)
      .order("created_at_shop", { ascending: false }).range(a, b));
  const info = await loadItemInfo(admin, raw);
  const parentIds = [...new Set([...info.values()].map((x) => x.parentId).filter((x): x is string => !!x))];
  const codes = new Map<string, string>();
  for (let i = 0; i < parentIds.length; i += 200) {
    const { data } = await admin.from("parent_skus_v2").select("id, code").in("id", parentIds.slice(i, i + 200));
    for (const p of (data ?? []) as { id: string; code: string | null }[]) codes.set(p.id, p.code ?? "");
  }
  return raw.map((r) => {
    const it = r.item_id ? info.get(`${r.platform}:${r.item_id}`) : undefined;
    const parentId = it?.parentId ?? null;
    return {
      id: r.id, platform: r.platform, brand_id: r.brand_id, rating: r.rating, comment: r.comment, reply: r.reply, hidden: r.hidden,
      draft_reply: r.draft_reply, created_at_shop: r.created_at_shop, item_id: r.item_id, order_sn: r.order_sn, images: imagesOf(r.images),
      reply_source: r.reply_source, parent_id: parentId, parent_code: parentId ? codes.get(parentId) ?? null : null, product: it?.title || null,
      ai_tags: tagsOf(r.ai_tags), replied_at: r.replied_at, replied_by_name: r.replied_by_name, reply_error: r.reply_error,
      draft_rule: r.draft_rule, draft_at: r.draft_at, ai_tagged_at: r.ai_tagged_at,
    };
  });
}

// ── ส่งคำตอบขึ้นร้าน ─────────────────────────────────────────────

export type ReplyItem = { id: string; text: string; source: ReviewReplySource };
export type ReplyResult = { id: string; ok: boolean; error: string | null };

/**
 * ส่งคำตอบขึ้นร้านจริง (ลูกค้าเห็นทันที) — แยกตามร้าน+แบรนด์ · Shopee ส่งเป็นชุดละ ≤ 50
 * สำเร็จ = จด reply/ใครตอบ/ตอบด้วยอะไร + ล้างร่าง · ไม่สำเร็จ = จด reply_error (ร่างยังอยู่ แก้แล้วส่งใหม่ได้)
 * audit "review.reply" ทุกอัน (ส่งไม่ผ่านก็จด)
 */
export async function sendReviewReplies(admin: Admin, items: readonly ReplyItem[], actor: Actor): Promise<ReplyResult[]> {
  if (!items.length) return [];
  const { data } = await admin.from("marketing_reviews").select("id, platform, brand_id, comment_id, reply, hidden, comment, rating").in("id", items.map((i) => i.id));
  const rows = new Map(((data ?? []) as { id: string; platform: string; brand_id: string | null; comment_id: string; reply: string | null; hidden: boolean; comment: string | null; rating: number | null }[]).map((r) => [r.id, r]));
  const results: ReplyResult[] = [];
  const groups = new Map<string, { platform: string; brandId: string; list: { item: ReplyItem; commentId: string; text: string }[] }>();
  for (const it of items) {
    const r = rows.get(it.id);
    const text = (it.text ?? "").trim();
    if (!r) { results.push({ id: it.id, ok: false, error: "ไม่พบรีวิวนี้" }); continue; }
    if (r.reply) { results.push({ id: it.id, ok: false, error: "รีวิวนี้ตอบไปแล้ว (ร้านให้ตอบได้ครั้งเดียว)" }); continue; }
    const bad = replyProblem(text, r.platform);
    if (bad) { results.push({ id: it.id, ok: false, error: bad }); continue; }
    if (!r.brand_id) { results.push({ id: it.id, ok: false, error: "รีวิวนี้ไม่รู้ว่าเป็นร้านของแบรนด์ไหน" }); continue; }
    const k = `${r.platform}:${r.brand_id}`;
    const g = groups.get(k) ?? { platform: r.platform, brandId: r.brand_id, list: [] };
    g.list.push({ item: it, commentId: r.comment_id, text });
    groups.set(k, g);
  }

  for (const g of groups.values()) {
    if (g.platform !== "shopee") { for (const x of g.list) results.push({ id: x.item.id, ok: false, error: `${reviewPlatformInfo(g.platform)?.label ?? g.platform} ยังตอบจากระบบไม่ได้` }); continue; }
    const pid = await getPlatformId(admin, "shopee");
    const tok = pid ? await shopeeTokenOrReason(admin, g.brandId, pid, actor.id) : { ok: false as const, reason: "ไม่พบแพลตฟอร์ม Shopee" };
    if (!tok.ok) { for (const x of g.list) results.push({ id: x.item.id, ok: false, error: tok.reason }); continue; }
    for (let i = 0; i < g.list.length; i += 50) {
      const chunk = g.list.slice(i, i + 50);
      const bad = new Map<string, string>();
      try {
        const j = await shopeeFetch("/api/v2/product/reply_comment", {
          accessToken: tok.accessToken, shopId: tok.shopId,
          body: { comment_list: chunk.map((x) => ({ comment_id: Number(x.commentId), comment: x.text })) },
        });
        const list = ((j.response as Rec | undefined)?.result_list ?? []) as Rec[];
        for (const res of Array.isArray(list) ? list : []) {
          const err = str(res.fail_error) || str(res.fail_message);
          if (err) bad.set(str(res.comment_id), str(res.fail_message) || err);
        }
      } catch (e) {
        const msg = shopeeErrorText(e);
        for (const x of chunk) bad.set(x.commentId, msg);
      }
      const now = new Date().toISOString();
      for (const x of chunk) {
        const err = bad.get(x.commentId) ?? null;
        const already = !!err && /already|replied|exist/i.test(err);
        const msg = err ? (already ? "รีวิวนี้มีคำตอบอยู่แล้วบนร้าน (อาจตอบจากแอป/BigSeller) — กดดึงรีวิวใหม่เพื่อดูคำตอบจริง" : `Shopee ไม่รับ: ${err}`) : null;
        await admin.from("marketing_reviews").update(err
          ? { reply_error: msg, draft_reply: x.text, draft_at: now }
          : { reply: x.text, replied_at: now, reply_source: x.item.source, replied_by: actor.id, replied_by_name: actor.name, reply_error: null, draft_reply: null, draft_rule: null, draft_at: null },
        ).eq("id", x.item.id);
        const r = rows.get(x.item.id);
        await writeAudit(admin, {
          action: "review.reply", entityType: ENTITY, entityId: x.item.id, actorId: actor.id, actorName: actor.name,
          metadata: {
            platform: g.platform, ok: !err, error: msg, source: x.item.source, rating: r?.rating ?? null,
            review: (r?.comment ?? "").slice(0, 120) || null,
            changes: err ? [] : [{ field: "reply", old: null, new: x.text.slice(0, 300), label: "คำตอบบนร้าน" }],
          },
        });
        results.push({ id: x.item.id, ok: !err, error: msg });
      }
    }
  }
  return results;
}

// ── แม่แบบ (ข้อเสนอ 1 = ข้อความสำเร็จรูปของแชตรวม) ─────────────────────────

/** ชื่อแบรนด์ทุกตัว (ใส่ {brand}) */
export async function brandNames(admin: Admin): Promise<Map<string, string>> {
  const { data } = await admin.from("brands").select("id, name");
  return new Map(((data ?? []) as { id: string; name: string | null }[]).map((b) => [b.id, b.name ?? ""]));
}

// ── กฎตอบอัตโนมัติ ─────────────────────────────────────────────

export type AutoRunResult = { mode: ReviewSettings["mode"]; drafted: number; sent: number; failed: number };

/**
 * เรียกหลังดึงรีวิวรอบใหม่ (cron 2 รอบ/วัน + กด "ดึงรีวิวตอนนี้")
 *   ปิด = ไม่ทำอะไร · ทดลอง = ใส่ร่าง (draft_rule = id กฎ) ไม่ส่ง · ตอบจริง = ส่งขึ้นร้าน (reply_source auto)
 * ไม่แตะรีวิวที่มีร่างอยู่แล้ว (คนอาจแก้ไว้) · เฉพาะรีวิวไม่เก่ากว่า max_age_days
 */
export async function runReviewAutoRules(admin: Admin): Promise<AutoRunResult> {
  const s = await loadReviewSettings(admin);
  if (s.mode === "off") return { mode: s.mode, drafted: 0, sent: 0, failed: 0 };
  const since = new Date(Date.now() - s.max_age_days * 86_400_000).toISOString();
  const { data } = await admin.from("marketing_reviews").select("id, platform, brand_id, rating, comment, reply, hidden, draft_reply, created_at_shop, item_id")
    .is("reply", null).gte("created_at_shop", since).limit(1000);
  const rows = (data ?? []) as (Rec & { id: string; platform: string; brand_id: string | null; rating: number | null; comment: string | null; reply: string | null; hidden: boolean; draft_reply: string | null; created_at_shop: string | null; item_id: string | null })[];
  const plan = autoReplyPlan(s, rows, Date.now());
  if (!plan.length) return { mode: s.mode, drafted: 0, sent: 0, failed: 0 };

  const [chat, brands] = await Promise.all([loadChatSettings(admin), brandNames(admin)]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const now = new Date().toISOString();
  const texts = plan.map((p) => {
    const r = byId.get(p.id)!;
    const tpl = p.template_id ? chat.quick_replies.find((q) => q.id === p.template_id)?.body : null;
    return { ...p, text: renderReviewReply(tpl || p.body, { brand: r.brand_id ? brands.get(r.brand_id) : null }, reviewPlatformInfo(r.platform)?.maxReply ?? 500) };
  }).filter((x) => x.text);

  if (s.mode === "trial") {
    for (const x of texts) await admin.from("marketing_reviews").update({ draft_reply: x.text, draft_rule: x.rule_id, draft_at: now }).eq("id", x.id).is("reply", null);
    if (texts.length) await writeAudit(admin, { action: "review.auto_draft", entityType: ENTITY, entityId: "auto", actorId: null, actorName: "ตอบอัตโนมัติ (ทดลอง)", metadata: { count: texts.length } });
    return { mode: s.mode, drafted: texts.length, sent: 0, failed: 0 };
  }
  const res = await sendReviewReplies(admin, texts.map((x) => ({ id: x.id, text: x.text, source: "auto" as const })), { id: null, name: "ตอบอัตโนมัติ" });
  return { mode: s.mode, drafted: 0, sent: res.filter((r) => r.ok).length, failed: res.filter((r) => !r.ok).length };
}

// ── AI ─────────────────────────────────────────────

/** AI ร่างคำตอบ 1 รีวิว (การ์ดแบรนด์ + น้ำเสียงร้าน) — ไม่บันทึก ไม่ส่ง */
export async function aiDraftReply(admin: Admin, reviewId: string, hint: string, ctx: UseCtx): Promise<string> {
  const [row] = await loadReviewRows(admin, { ids: [reviewId] });
  if (!row) throw new Error("ไม่พบรีวิวนี้");
  const max = reviewPlatformInfo(row.platform)?.maxReply ?? 500;
  const [brand, brands] = await Promise.all([brandProfileBlock(admin, row.brand_id), brandNames(admin)]);
  const system = [
    "คุณคือแอดมินร้านค้าออนไลน์ เขียนคำตอบรีวิวสินค้าภาษาไทย สุภาพ อบอุ่น กระชับ (2–4 ประโยค) ลงท้ายด้วย ค่ะ",
    `ความยาวไม่เกิน ${Math.min(max, 400)} ตัวอักษร · ห้ามใส่ชื่อบัญชีลูกค้า · ห้ามสัญญาว่าจะคืนเงิน/ส่งของใหม่/ให้ส่วนลด ถ้าผู้ใช้ไม่ได้บอก`,
    "ถ้าลูกค้าบ่น: ขอโทษ + รับเรื่อง + ชวนทักแชตร้านพร้อมเลขออเดอร์ · ถ้าชม: ขอบคุณ + ชวนกลับมาอีก",
    "ห้ามโทษลูกค้า ห้ามเถียง ห้ามใส่ลิงก์/เบอร์โทร",
    brand ? `ข้อมูลแบรนด์ (ใช้น้ำเสียงนี้):\n${brand}` : `ชื่อแบรนด์: ${row.brand_id ? brands.get(row.brand_id) ?? "" : ""}`,
    'ตอบเป็น JSON เท่านั้น: {"reply":"..."}',
  ].join("\n");
  const facts = [
    `ดาว: ${row.rating ?? "-"} / 5`,
    `สินค้า: ${row.product ?? row.parent_code ?? "-"}`,
    `ข้อความลูกค้า: ${(row.comment ?? "").trim() || "(ไม่มีข้อความ ให้แค่ดาว)"}`,
    hint.trim() ? `สิ่งที่แอดมินอยากให้ใส่: ${hint.trim().slice(0, 300)}` : "",
  ].filter(Boolean).join("\n");
  const out = await aiChat(AI_KEY_DRAFT, system, [{ type: "text", text: facts }], 600, undefined, ctx);
  const text = str(out.reply).slice(0, max);
  if (!text) throw new Error("AI ไม่ได้ร่างคำตอบมา ลองใหม่อีกครั้ง");
  return text;
}

/**
 * AI อ่านปัญหาจากรีวิว (ข้อ 3) — รีวิวที่มีข้อความ ≤ 4 ดาว ยังไม่เคยอ่าน · รอบละ ≤ 40
 * ส่งป้ายเดิมของรุ่นเดียวกันไปด้วย → AI ใช้คำเดิมซ้ำ (จัดกลุ่มได้) · ได้ [] = อ่านแล้วไม่มีปัญหาสินค้า
 */
export async function aiTagReviews(admin: Admin, ctx: UseCtx): Promise<{ tagged: number; left: number }> {
  const rows = await loadReviewRows(admin, { days: 365 });
  const todo = rows.filter((r) => needsAiTag(r));
  const batch = todo.slice(0, AI_TAG_BATCH);
  if (!batch.length) return { tagged: 0, left: 0 };
  const known = new Map<string, Set<string>>();
  for (const r of rows) if (r.parent_id && r.ai_tags?.length) { const s = known.get(r.parent_id) ?? new Set<string>(); r.ai_tags.forEach((t) => s.add(t)); known.set(r.parent_id, s); }
  const system = [
    "อ่านรีวิวสินค้า (ร้านขายเข็มขัด/กระเป๋า/เครื่องหนัง/เสื้อผ้า) แล้วสรุป \"ปัญหาของสินค้าหรือการส่ง\" ที่ลูกค้าบ่น เป็นวลีสั้นภาษาไทย ≤ 6 คำ ต่อปัญหา",
    "เช่น \"รูเข็มขัดใหญ่เกิน\" \"หัวเข็มขัดสีลอก\" \"ส่งผิดแบบ\" \"ไซซ์เล็กกว่าที่ระบุ\" \"กลิ่นหนังแรง\" · ไม่เกิน 3 ปัญหาต่อรีวิว",
    "ถ้ารีวิวชม/เฉย ๆ ไม่มีปัญหาจริง → []",
    "ถ้ารุ่นนั้นมีป้ายเดิมที่ความหมายเดียวกัน ให้ใช้คำเดิมเป๊ะ (เพื่อจัดกลุ่มได้)",
    "ห้ามแต่งปัญหาที่ลูกค้าไม่ได้พูด",
    'ตอบ JSON เท่านั้น: {"items":[{"i":1,"tags":["..."]}]}',
  ].join("\n");
  const lines = batch.map((r, i) => {
    const prev = r.parent_id ? [...(known.get(r.parent_id) ?? [])].slice(0, 12) : [];
    return `#${i + 1} | รุ่น ${r.parent_code || r.product || "-"} | ${r.rating}★ | ${(r.comment ?? "").replace(/\s+/g, " ").slice(0, 400)}${prev.length ? ` | ป้ายเดิมของรุ่นนี้: ${prev.join(" / ")}` : ""}`;
  });
  const out = await aiChat(AI_KEY_TAGS, system, [{ type: "text", text: lines.join("\n") }], 2500, undefined, ctx);
  const got = new Map<number, string[]>();
  for (const it of Array.isArray(out.items) ? (out.items as Rec[]) : []) {
    const i = Math.round(Number(it.i));
    if (Number.isInteger(i) && i >= 1 && i <= batch.length) got.set(i, cleanTags(it.tags));
  }
  const now = new Date().toISOString();
  let tagged = 0;
  for (const [i, r] of batch.entries()) {
    if (!got.has(i + 1)) continue;   // AI ข้ามอันนี้ → รอบหน้าลองใหม่
    await admin.from("marketing_reviews").update({ ai_tags: got.get(i + 1), ai_tagged_at: now }).eq("id", r.id);
    tagged++;
  }
  return { tagged, left: Math.max(0, todo.length - tagged) };
}

// ── จดเป็นปัญหาของสินค้า (parent_sku_issues ตัวเดิม) ─────────────────────────

export const REVIEW_ISSUE_SOURCE = "review";
const ISSUE_ENTITY = "parent_sku_issue";
const ids = (v: unknown): string[] => (Array.isArray(v) ? v.map(String).filter(Boolean) : []);
const likeExact = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * จดข้อความนี้เป็นปัญหาของรุ่น · มีแถวข้อความเดียวกัน (ทุกสี) อยู่แล้ว = ผูกเลขรีวิวเพิ่ม (นับ "จากรีวิว ×n") ไม่เพิ่มแถว
 * คืน id แถว + เดิมมีอยู่ไหม (ย้อนกลับ = unlinkReviewIssue ด้วยเลขรีวิวชุดเดิม)
 */
export async function recordReviewIssue(admin: Admin, parentId: string, text: string, reviewIds: string[], actor: Actor): Promise<{ id: string; existed: boolean; added: string[] }> {
  const t = cleanTag(text).slice(0, 200);
  if (!t) throw new Error("ข้อความปัญหาว่าง");
  const { data: dup } = await admin.from("parent_sku_issues").select("id, review_ids").eq("parent_sku_id", parentId).eq("is_active", true)
    .is("sku", null).ilike("problem_text", likeExact(t)).limit(1).maybeSingle();
  if (dup) {
    const d = dup as Rec;
    const prev = ids(d.review_ids);
    const added = reviewIds.filter((x) => !prev.includes(x));
    const next = [...prev, ...added];
    await admin.from("parent_sku_issues").update({ review_ids: next }).eq("id", str(d.id));
    await writeAudit(admin, { action: "link_review", entityType: ISSUE_ENTITY, entityId: str(d.id), actorId: actor.id, actorName: actor.name,
      metadata: { parent_sku_id: parentId, problem_text: t, changes: [{ field: "review_ids", old: prev.length, new: next.length, label: "จากรีวิว (ครั้ง)" }] } });
    return { id: str(d.id), existed: true, added };
  }
  const { data: ins, error } = await admin.from("parent_sku_issues").insert({
    parent_sku_id: parentId, problem_text: t, source: REVIEW_ISSUE_SOURCE, sku: null, review_ids: reviewIds,
    created_by: actor.id, created_by_name: actor.name,
  }).select("id").single();
  if (error) throw new Error("จดปัญหาไม่สำเร็จ");
  const id = str((ins as Rec).id);
  await writeAudit(admin, { action: "create", entityType: ISSUE_ENTITY, entityId: id, actorId: actor.id, actorName: actor.name,
    metadata: { parent_sku_id: parentId, problem_text: t, source: REVIEW_ISSUE_SOURCE, changes: [{ field: "problem_text", old: null, new: t, label: "ปัญหาของสินค้า" }, { field: "review_ids", old: 0, new: reviewIds.length, label: "จากรีวิว (ครั้ง)" }] } });
  return { id, existed: false, added: reviewIds };
}

/** ย้อน/ถอน: เอาเลขรีวิวออกจากแถว · แถวที่จดจากรีวิวล้วน ไม่เหลือรีวิว/เรื่องลูกค้า = ปิดแถว (is_active false · กู้ได้ที่หน้าสินค้า) */
export async function unlinkReviewIssue(admin: Admin, issueId: string, reviewIds: string[], actor: Actor): Promise<boolean> {
  const { data } = await admin.from("parent_sku_issues").select("id, source, review_ids, case_ids, is_active, problem_text").eq("id", issueId).maybeSingle();
  const d = data as Rec | null;
  if (!d) return false;
  const prev = ids(d.review_ids);
  const next = prev.filter((x) => !reviewIds.includes(x));
  const close = d.source === REVIEW_ISSUE_SOURCE && !next.length && !ids(d.case_ids).length;
  await admin.from("parent_sku_issues").update(close ? { review_ids: next, is_active: false } : { review_ids: next }).eq("id", issueId);
  await writeAudit(admin, { action: close ? "delete" : "unlink_review", entityType: ISSUE_ENTITY, entityId: issueId, actorId: actor.id, actorName: actor.name,
    metadata: { problem_text: d.problem_text, changes: [{ field: "review_ids", old: prev.length, new: next.length, label: "จากรีวิว (ครั้ง)" }, ...(close ? [{ field: "is_active", old: true, new: false, label: "ใช้งาน" }] : [])] } });
  return true;
}

/** ปัญหาที่จดไว้แล้วของรุ่นเหล่านี้ (ทุกที่มา) → เทียบป้าย AI ว่าจดแล้วหรือยัง */
export async function loadRecordedIssues(admin: Admin, parentIds: string[]): Promise<Map<string, { id: string; text: string }[]>> {
  const out = new Map<string, { id: string; text: string }[]>();
  for (let i = 0; i < parentIds.length; i += 200) {
    const { data } = await admin.from("parent_sku_issues").select("id, parent_sku_id, problem_text").eq("is_active", true).is("sku", null).in("parent_sku_id", parentIds.slice(i, i + 200));
    for (const r of (data ?? []) as { id: string; parent_sku_id: string; problem_text: string }[]) {
      const l = out.get(r.parent_sku_id) ?? []; l.push({ id: r.id, text: r.problem_text }); out.set(r.parent_sku_id, l);
    }
  }
  return out;
}

// ── Lazada: ลองดึง (อ่านอย่างเดียว) ─────────────────────────────────────

export type LazadaProbe = { at: string; brand_id: string; ok: boolean; error: string | null; sample: string | null; by: string | null };

/**
 * ลองถาม Lazada ว่ามีรีวิว 7 วันล่าสุดไหม (GetHistoryReviewIdList — อ่านอย่างเดียว ไม่ส่งอะไรขึ้นร้าน)
 * เก็บผล + ตัวอย่างคำตอบ (ตัดเหลือ 3,000 ตัวอักษร) ไว้ที่ ui_config → ใช้เขียนตัวแปลงจริงรอบถัดไป
 */
export async function probeLazadaReviews(admin: Admin, brandId: string, actor: Actor): Promise<LazadaProbe> {
  const at = new Date().toISOString();
  const pid = await getPlatformId(admin, "lazada");
  let probe: LazadaProbe;
  const tok = pid ? await lazTokenOrReason(admin, brandId, pid, actor.id) : { ok: false as const, reason: "ไม่พบแพลตฟอร์ม Lazada" };
  if (!tok.ok) probe = { at, brand_id: brandId, ok: false, error: tok.reason, sample: null, by: actor.name };
  else {
    try {
      const end = Date.now();
      const j = await lazApiGet(tok.gateway, "/review/seller/history/list", tok.accessToken, { start_time: String(end - 7 * 86_400_000), end_time: String(end), current: "1" });
      probe = { at, brand_id: brandId, ok: true, error: null, sample: JSON.stringify(j).slice(0, 3000), by: actor.name };
    } catch (e) {
      probe = { at, brand_id: brandId, ok: false, error: lazErrorText(e), sample: null, by: actor.name };
    }
  }
  const { data } = await admin.from("ui_config").select("value").eq("key", LAZADA_PROBE_KEY).maybeSingle();
  const prev = ((data as { value?: Record<string, LazadaProbe> } | null)?.value ?? {}) as Record<string, LazadaProbe>;
  await admin.from("ui_config").upsert({ key: LAZADA_PROBE_KEY, value: { ...prev, [brandId]: probe }, updated_at: at }, { onConflict: "key" });
  await writeAudit(admin, { action: "review.lazada_probe", entityType: ENTITY, entityId: brandId, actorId: actor.id, actorName: actor.name, metadata: { ok: probe.ok, error: probe.error } });
  return probe;
}
export async function loadLazadaProbes(admin: Admin): Promise<Record<string, LazadaProbe>> {
  const { data } = await admin.from("ui_config").select("value").eq("key", LAZADA_PROBE_KEY).maybeSingle();
  return ((data as { value?: Record<string, LazadaProbe> } | null)?.value ?? {}) as Record<string, LazadaProbe>;
}
