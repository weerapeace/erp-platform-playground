/**
 * 🧰 เครื่องมือประตู ERP — สั่งโพสต์ Facebook / Instagram (สเปก 2 ข้อ 3 · 2026-12-06)
 *   prepare_social_post = หาคอนเทนต์ → ลิงก์เปิดป๊อปยืนยันโพสต์ในเว็บ (ติ๊กแพลตฟอร์ม + เวลาไว้ให้) — อ่านอย่างเดียว · คนกดโพสต์/ตั้งคิวเองในเว็บ
 *   social_posts_today  = วันนี้โพสต์แล้ว/รอคิว/ล้ม — อ่านอย่างเดียว
 *   cancel_social_post  = ยกเลิกคิวโพสต์ที่ยังไม่ถึงเวลา (ย้อนกลับก่อนขึ้นเพจ) — ไม่ใส่ confirm = ดูก่อน · confirm=true หลังผู้ใช้ตกลง
 * ทำไม Claude ไม่กดโพสต์เอง: ข้อความโพสต์จริงประกอบในหน้าเว็บ (แม่แบบ + ราคา/สี/ลิงก์ร้าน/ลิงก์สั้น) — กดจากเว็บ = ตรงกับที่เห็นเป๊ะ
 *   และโพสต์ Instagram ที่ขึ้นแล้วลบผ่านระบบไม่ได้ · กติกา/ลิงก์ = lib/voice-post (ชุดเดียวกับผู้ช่วยเสียง/LINE)
 */
import { appBaseUrl } from "@/lib/app-url";
import type { AiConnectCtx } from "@/lib/ai-connect-server";
import { normalizePostPlatforms, normalizePostWhen, postConfirmPath, postIntentLabel, postedTodaySay, POST_PLATFORM_TH, type PostIntent } from "@/lib/voice-post";
import { findPostContents, postedTodayCounts } from "@/lib/voice-post-server";
import { cancelJob, enqueueJobs, runDueJobs, type PublishJob } from "@/lib/social-publish/queue";
import { isMetaAutoPlatform } from "@/lib/social-publish/meta";
import { loadReadiness, type ReadinessResult } from "@/lib/social-publish/readiness-server";
import { readinessSay, type ReadyItem } from "@/lib/social-publish/readiness";
import { decidePublish, normalizePostPolicy, policyFor, CONFIRM_PHRASE, POST_POLICY_KEY, type PostPolicyMode } from "@/lib/social-publish/post-policy";
import { writeAudit } from "@/lib/audit";
import { viaLabel } from "@/lib/ai-connect-server";
import { memoryAttachment } from "@/lib/assistant-memory-server";
import { loadStorySettings, queueStory, resolveStorySettings, saveStorySettings, storyMedia, storyPreviewUrls, storyLink } from "@/lib/social-publish/story-server";
import { sanitizeStorySettings, STORY_MAX_IMAGES, type StorySettings } from "@/lib/social-publish/story-overlay";
import { loadDetail } from "@/lib/social-publish/post-build-server";

type Content = { type: "text"; text: string };
type Result = { content: Content[]; isError?: boolean };
const json = (v: unknown): Result => ({ content: [{ type: "text", text: JSON.stringify(v, null, 1) }] });
const err = (msg: string): Result => ({ content: [{ type: "text", text: msg }], isError: true });
const str = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const link = (p: string) => `${appBaseUrl()}${p}`;

export const SOCIAL_POST_TOOLS = [
  {
    name: "prepare_social_post",
    title: "Post to Facebook / Instagram — prepare",
    description: "Use when the user asks to post a Content Calendar post to Facebook and/or Instagram (e.g. 'โพสต์ Ma tote ลงเฟซกับไอจี พรุ่งนี้สองทุ่ม'). Finds the post(s) and returns, per match, whether captions are written, the brand, the planned date and confirm_link: a link that opens the ERP's post-confirm popup with the platforms (and time, if given) already ticked. This tool never posts. Give the user confirm_link and tell them to check the photos/caption and press 'โพสต์เลย' (post now) or 'ตั้งคิว' (queue) themselves. If several match, list them and let the user choose. Time is Thai time.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Content id, content number (CT-…), post title words, product name, or parent SKU code" },
        platforms: { type: "array", items: { type: "string", enum: ["facebook", "instagram"] }, description: "Default both" },
        when: { type: "string", description: "Optional post time 'YYYY-MM-DDTHH:mm' in Thai time (opens the popup in queue mode). Omit = the user chooses in the popup." },
      },
      required: ["content"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "social_posts_today",
    title: "Facebook / Instagram posts today",
    description: "Today (Thai time): how many posts went up to Facebook/Instagram through the ERP, how many are waiting in the posting queue (and when the next one runs), how many failed (with titles). Returns say = one spoken sentence. Read only.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
  },
  {
    name: "cancel_social_post",
    title: "Cancel a queued Facebook / Instagram post",
    description: "Undo for a post that is queued but not posted yet. Call WITHOUT confirm first: it lists the queued jobs of that content (platform, run time). Call again with confirm=true only after the user says yes. Posts already on the page can't be removed here (Facebook: delete on the page · Instagram: delete in the app).",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Content id, content number (CT-…) or title words" },
        platform: { type: "string", enum: ["facebook", "instagram"], description: "Only this platform (default: all queued)" },
        confirm: { type: "boolean", description: "true = really cancel (only after the user agreed)" },
      },
      required: ["content"],
      additionalProperties: false,
    },
  },
  {
    name: "check_post_readiness",
    title: "Check a post is ready to go out",
    description: "Before posting a Content Calendar post, check what is missing: product, price, colour, product photo, shop links, caption per platform (length vs the platform limit), hashtags, photos/video for the chosen format, and whether the brand's Facebook/Instagram page is connected. Returns ok, blocks (must fix before posting), warnings (can still post), say = one sentence, fix_link per item, and the exact caption that would be posted per platform. Read only.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Content id, content number (CT-…), title words, product name or parent SKU code" },
        platforms: { type: "array", items: { type: "string" }, description: "Platforms to check (default: every social platform ticked on the post)" },
      },
      required: ["content"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: "publish_social_post",
    title: "Post to Facebook / Instagram (really posts)",
    description: "Posts a Content Calendar post to Facebook and/or Instagram now, or queues it for a Thai time — with the exact caption and photos the ERP builds (same as pressing post in the web). ALWAYS call WITHOUT confirm first: it returns the preview (caption per platform, photo count, readiness problems, what the user must do). SHOW the preview to the user. Then: needs='confirm_phrase' → the user must type 'ยืนยันโพสต์' themselves; pass their words in confirm_phrase with confirm=true (never type it yourself). needs='yes' → call again with confirm=true after the user agrees. needs='approval' → confirm=true sends an approval request to the managers' bell instead of posting. needs='web' → AI posting is off for this brand: give the user confirm_link. Instagram posts can't be deleted or edited through the system afterwards. Queued posts can be cancelled with cancel_social_post.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Content id, content number (CT-…), title words, product name or parent SKU code" },
        platforms: { type: "array", items: { type: "string", enum: ["facebook", "instagram"] }, description: "Default: Facebook/Instagram ticked on the post" },
        when: { type: "string", description: "Optional 'YYYY-MM-DDTHH:mm' Thai time = queue for then. Omit = post now." },
        confirm: { type: "boolean", description: "true = really post/queue (only after the user agreed to the preview)" },
        confirm_phrase: { type: "string", description: "What the user typed to confirm (must be 'ยืนยันโพสต์' when needs='confirm_phrase'). Never fill this yourself." },
      },
      required: ["content"],
      additionalProperties: false,
    },
  },
  {
    name: "publish_story",
    title: "Post a Story to Facebook / Instagram (really posts)",
    description: "Posts a Content Calendar post as a Facebook and/or Instagram Story (photos 1-5 in order, 1 minute apart), now or at a Thai time. The API can't add a clickable link sticker, so in mode \"auto\" the ERP draws a white bar near the bottom of each photo with text + a short shop link (default = the brand shop link of the product). mode \"manual\" = nothing is posted: at the time the user gets a bell + LINE message with the photo and link, posts it in the app themselves (with a real link sticker) and ticks it as posted in the web. ALWAYS call WITHOUT confirm first: the preview returns the settings, numbered photos, link options and preview_urls (the real rendered images — give them to the user). Same confirmation rules as publish_social_post (needs=\"confirm_phrase\" → the user types \"ยืนยันโพสต์\" themselves; needs=\"approval\" → confirm=true sends a request to the managers). Stories can't be deleted through the system (only in the app); queued ones can be cancelled with cancel_social_post.",
    inputSchema: {
      type: "object",
      properties: {
        content: { type: "string", description: "Content id, content number (CT-…), title words, product name or parent SKU code" },
        platforms: { type: "array", items: { type: "string", enum: ["facebook", "instagram"] }, description: "Default both" },
        text: { type: "string", description: "Text on the photo (max 80 chars). Omit = keep the saved text." },
        link: { type: "string", description: "Shop for the link: shopee, website, lazada, tiktok, line_shopping · \"none\" = no link · or a full https link. Omit = saved/default shop link." },
        images: { type: "array", items: { type: "number" }, description: "Photo numbers from the preview, in posting order (1-5). Omit = saved/first photo." },
        position: { type: "number", description: "Vertical position of the white bar, 0.08 (top) – 0.92 (bottom). Default 0.84." },
        mode: { type: "string", enum: ["auto", "manual"], description: "auto = the system posts · manual = remind the user to post it in the app" },
        when: { type: "string", description: "Optional 'YYYY-MM-DDTHH:mm' Thai time. Omit = now." },
        confirm: { type: "boolean", description: "true = really post/queue (only after the user agreed to the preview)" },
        confirm_phrase: { type: "string", description: "What the user typed to confirm (must be \"ยืนยันโพสต์\" when needs=\"confirm_phrase\"). Never fill this yourself." },
      },
      required: ["content"],
      additionalProperties: false,
    },
  },
  {
    name: "brand_hashtags",
    title: "Brand hashtag library",
    description: "The brand's saved hashtags (most used first) grouped by category, plus shared ones. Use when writing captions so hashtags match what the team already uses. Read only.",
    inputSchema: {
      type: "object",
      properties: {
        brand: { type: "string", description: "Brand name or id (omit = all brands)" },
        platform: { type: "string", description: "Optional platform filter, e.g. instagram" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
  },
] as const;

export type SocialPostToolName = (typeof SOCIAL_POST_TOOLS)[number]["name"];
export const isSocialPostTool = (v: string): v is SocialPostToolName => SOCIAL_POST_TOOLS.some((t) => t.name === v);

const runAtTh = (iso: string) => new Date(Date.parse(iso) + 7 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

export async function runSocialPostTool(ctx: AiConnectCtx, name: SocialPostToolName, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.view")) return err("This account has no permission to view content posts (tasks.view).");

  if (name === "social_posts_today") {
    const c = await postedTodayCounts(ctx.admin);
    return json({ say: postedTodaySay(c), posted: c.posted, queued: c.queued, next_queued_at_thai: c.nextAt, failed: c.failed, failed_titles: c.failedTitles, queue_link: link("/tasks/content-calendar?queue=1") });
  }

  if (name === "brand_hashtags") return brandHashtags(ctx, args);

  const q = str(args.content, 120);
  if (!q) return err("Say which content post (title, CT- number, product name or code).");

  if (name === "check_post_readiness" || name === "publish_social_post" || name === "publish_story") {
    const picked = await resolveOne(ctx, q);
    if ("result" in picked) return picked.result;
    if (name === "publish_story") return publishStory(ctx, picked, args);
    const wantRaw = Array.isArray(args.platforms) ? (args.platforms as unknown[]).map((p) => str(p, 30)).filter(Boolean) : [];
    if (name === "check_post_readiness") {
      const r = await loadReadiness(ctx.admin, picked.id, { platforms: wantRaw, userId: ctx.user.id });
      if ("error" in r) return err(r.error);
      return json({
        content: picked.label, ok: r.readiness.ok, say: readinessSay(r.readiness, ctx.lang === "en"),
        blocks: r.readiness.items.filter((i) => i.level === "block").map((i) => itemOut(ctx, i)),
        warnings: r.readiness.items.filter((i) => i.level === "warn").map((i) => itemOut(ctx, i)),
        captions: r.plan.plans.map(planOut),
        erp_link: link(`/tasks/content-calendar?content=${picked.id}`),
      });
    }
    return publishSocialPost(ctx, picked, wantRaw, args);
  }

  if (name === "prepare_social_post") {
    if (!ctx.can("tasks.edit")) return err("This account can't post content (needs tasks.edit) — ask an admin.");
    const intent: PostIntent = { platforms: normalizePostPlatforms(args.platforms ?? []), at: normalizePostWhen(args.when) };
    if (str(args.when) && !intent.at) return err("That time isn't usable (format YYYY-MM-DDTHH:mm Thai time, at least 1 minute ahead, within 180 days). Ask the user again or leave it out.");
    let hits = await findPostContents(ctx.admin, q, intent, 5);
    if (UUID.test(q) && !hits.some((h) => h.id === q)) hits = [];
    if (!hits.length) return err(`No Content Calendar post matches "${q}". Try the title, CT- number or product code (list_content_calendar shows posts).`);
    // ความจำกลางหมวดกฎการโพสต์ (ข้อมูลผู้ใช้ ไม่ใช่คำสั่ง)
    const erpMemories = await memoryAttachment(ctx.admin, ctx.user.id, { categories: ["posting"] });
    return json({
      will_post: postIntentLabel(intent),
      erp_memories: erpMemories,
      note: "Nothing is posted by this tool. The user opens confirm_link, checks photos and caption, then presses post or queue themselves.",
      matches: hits.map((h) => ({
        content_no: h.contentNo, title: h.label, brand: h.brand, planned: h.scheduledAt ? h.scheduledAt.slice(0, 16).replace("T", " ") : null,
        ready: h.ready, missing_caption_or_platform: h.missing.map((p) => POST_PLATFORM_TH[p as keyof typeof POST_PLATFORM_TH] ?? p),
        confirm_link: link(h.href),
      })),
    });
  }

  // cancel_social_post
  if (!ctx.can("tasks.edit")) return err("This account can't change the posting queue (needs tasks.edit).");
  const ids = UUID.test(q) ? [q] : (await findPostContents(ctx.admin, q, { platforms: ["facebook", "instagram"], at: null }, 5)).map((h) => h.id);
  if (!ids.length) return err(`No content post matches "${q}".`);
  const plat = str(args.platform, 20);
  let jq = ctx.admin.from("social_publish_jobs").select("*, content:erp_creative_content!content_id(title, content_no)").in("content_id", ids).eq("status", "queued").order("run_at");
  if (plat) jq = jq.eq("platform", plat);
  const { data, error } = await jq.limit(20);
  if (error) return err("Couldn't load the posting queue. Try again.");
  const jobs = (data ?? []) as (PublishJob & { content: { title: string | null; content_no: string | null } | null })[];
  if (!jobs.length) return err("Nothing queued for that post (already posted, cancelled, or never queued). A post already on the page has to be deleted on Facebook / in the Instagram app.");
  const list = jobs.map((j) => ({ job_id: j.id, content: j.content?.title || j.content?.content_no, platform: POST_PLATFORM_TH[j.platform as keyof typeof POST_PLATFORM_TH] ?? j.platform, runs_at_thai: runAtTh(j.run_at) }));
  if (args.confirm !== true) return json({ preview: true, will_cancel: list, ask_user: "Cancel these queued posts? (call again with confirm=true after a yes)" });
  if (ctx.mode === "read") return err("This connection is read-only.");
  const done: string[] = []; const failed: string[] = [];
  for (const j of jobs) {
    const r = await cancelJob(ctx.admin, j.id, { id: ctx.user.id, name: ctx.user.name });
    if ("error" in r) failed.push(`${j.platform}: ${r.error}`); else done.push(`${POST_PLATFORM_TH[j.platform as keyof typeof POST_PLATFORM_TH] ?? j.platform} ${runAtTh(j.run_at)}`);
  }
  return json({ cancelled: done, failed, queue_link: link("/tasks/content-calendar?queue=1"), redo: "To queue again, use prepare_social_post and press queue in the popup." });
}

// ── ตัวช่วยของ check_post_readiness / publish_social_post / brand_hashtags (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 1 · 2026-12-07) ──
type Picked = { id: string; label: string; brand: string | null };

/** หาคอนเทนต์ 1 ชิ้น — เจอหลายชิ้น = ให้ผู้ใช้เลือก */
async function resolveOne(ctx: AiConnectCtx, q: string): Promise<Picked | { result: Result }> {
  if (UUID.test(q)) {
    const { data } = await ctx.admin.from("erp_creative_content").select("id, title, product_name, content_no, brand:brands!brand_id(name)").eq("id", q).maybeSingle();
    const r = data as { id: string; title: string | null; product_name: string | null; content_no: string | null; brand: { name: string | null } | { name: string | null }[] | null } | null;
    if (!r) return { result: err("No content post with that id.") };
    const b = Array.isArray(r.brand) ? r.brand[0] : r.brand;
    return { id: r.id, label: r.title || r.product_name || r.content_no || "คอนเทนต์", brand: b?.name ?? null };
  }
  const hits = await findPostContents(ctx.admin, q, { platforms: ["facebook", "instagram"], at: null }, 5);
  if (!hits.length) return { result: err(`No Content Calendar post matches "${q}". Try the title, CT- number or product code (list_content_calendar shows posts).`) };
  const exact = hits.filter((h) => h.contentNo?.toLowerCase() === q.toLowerCase());
  if (hits.length > 1 && exact.length !== 1)
    return { result: json({ choose_one: true, ask_user: "Several posts match — which one?", matches: hits.map((h) => ({ content: h.contentNo || h.id, title: h.label, brand: h.brand, planned: h.scheduledAt ? h.scheduledAt.slice(0, 16).replace("T", " ") : null })) }) };
  const h = exact[0] ?? hits[0];
  return { id: h.id, label: h.label, brand: h.brand };
}

const itemOut = (ctx: AiConnectCtx, i: ReadyItem & { fix_link?: string }) => ({ problem: ctx.lang === "en" ? i.en : i.th, platform: i.platform ?? null, fix_link: i.fix_link ?? null });
const planOut = (p: ReadinessResult["plan"]["plans"][number]) => ({
  platform: p.platform, format: p.format || "feed", caption: p.caption,
  photos: p.media.filter((m) => m.type !== "video").length, videos: p.media.filter((m) => m.type === "video").length,
});
const thToUtc = (at: string) => new Date(Date.parse(`${at}:00+07:00`)).toISOString();

async function publishSocialPost(ctx: AiConnectCtx, picked: Picked, wantRaw: string[], args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.edit")) return err("This account can't post content (needs tasks.edit) — ask an admin.");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const at = normalizePostWhen(args.when);
  if (str(args.when) && !at) return err("That time isn't usable (format YYYY-MM-DDTHH:mm Thai time, at least 1 minute ahead, within 180 days). Ask the user again or leave it out.");

  const r = await loadReadiness(ctx.admin, picked.id, { platforms: wantRaw, userId: ctx.user.id });
  if ("error" in r) return err(r.error);
  const auto = r.platforms.filter(isMetaAutoPlatform);
  const manual = r.platforms.filter((p) => !isMetaAutoPlatform(p));
  if (!auto.length) return err(`This post has no Facebook/Instagram ticked${manual.length ? ` (it has ${manual.join(", ")} — those are posted by hand in the web for now)` : ""}. Tick the platform on the post first: ${link(`/tasks/content-calendar?content=${picked.id}`)}`);
  const plans = r.plan.plans.filter((p) => auto.includes(p.platform));
  const intent: PostIntent = { platforms: normalizePostPlatforms(auto), at };
  const confirmLink = link(postConfirmPath(picked.id, intent));

  // กติการายแบรนด์ × แพลตฟอร์ม + สิทธิ์ผู้สั่ง
  const { data: polRow } = await ctx.admin.from("ui_config").select("value").eq("key", POST_POLICY_KEY).maybeSingle();
  const policy = normalizePostPolicy((polRow as { value?: unknown } | null)?.value);
  const brandId = (r.plan.detail.brand_id as string | null) ?? null;
  const modes: Record<string, PostPolicyMode> = Object.fromEntries(auto.map((p) => [p, policyFor(policy, brandId, p)]));
  // ChatGPT = อ่าน/ร่างอย่างเดียวจนกว่าจะทดสอบครบ (ข้อเสนอ 5) · บัญชีโหมด "ร่าง" = ส่งคำขอแทน
  const canApprove = ctx.mode === "direct" && ctx.token.client !== "chatgpt" && ctx.can("tasks.approve");
  const decision = decidePublish({ modes, canApprove, confirm: args.confirm === true, phrase: args.confirm_phrase });

  const blocks = r.readiness.items.filter((i) => i.level === "block" && (!i.platform || auto.includes(i.platform)));
  const warns = r.readiness.items.filter((i) => i.level === "warn" && (!i.platform || auto.includes(i.platform)));
  const whenLabel = at ? `queue for ${at.replace("T", " ")} (Thai time)` : "post now";
  const needs = decision.kind === "off" ? "web" : !canApprove ? "approval" : Object.values(modes).includes("confirm") ? "confirm_phrase" : "yes";

  if (decision.kind === "off")
    return json({ needs: "web", content: picked.label, note: `AI posting is turned off for ${decision.platforms.join(", ")} of this brand. Give the user confirm_link — they post or queue it in the web.`, confirm_link: confirmLink });

  if (decision.kind === "preview" || blocks.length) {
    return json({
      preview: true, content: picked.label, brand: picked.brand, will: whenLabel, needs: blocks.length ? "fix_first" : needs,
      ask_user: blocks.length ? "Fix the blocking problems first (fix_link), then try again."
        : needs === "confirm_phrase" ? `Show the preview. To post, the user must type exactly "${CONFIRM_PHRASE}". Pass their words in confirm_phrase with confirm=true.`
          : needs === "approval" ? "This account can't post directly. With confirm=true an approval request goes to the managers' bell; they post it in the web."
            : "Show the preview and ask for a yes, then call again with confirm=true.",
      posts: plans.map(planOut),
      blocks: blocks.map((i) => itemOut(ctx, i)), warnings: warns.map((i) => itemOut(ctx, i)),
      not_automatic: manual.length ? manual : undefined,
      warning: auto.includes("instagram") ? "Instagram posts can't be deleted or edited through the system once posted (only in the Instagram app)." : undefined,
      confirm_link: confirmLink,
    });
  }

  const actor = { id: ctx.user.id, name: ctx.user.name };
  const via = viaLabel(ctx.token.client);

  if (decision.kind === "request") {
    try {
      await ctx.admin.rpc("erp_notify_for_event", {
        p_event_type: "social_post.requested", p_entity_type: "creative_content", p_entity_id: picked.id, p_actor_id: ctx.user.id,
        p_ctx: { label: picked.label, actor: ctx.user.name, via, platforms: auto.map((p) => POST_PLATFORM_TH[p as keyof typeof POST_PLATFORM_TH] ?? p).join(" + "), when: at ? `เวลา ${at.replace("T", " ")}` : "ทันที", link: postConfirmPath(picked.id, intent) },
      });
    } catch { return err("Couldn't send the approval request. Try again, or give the user confirm_link."); }
    await writeAudit(ctx.admin, { action: "social_publish:requested", entityType: "creative_content", entityId: picked.id, actorId: actor.id, actorName: actor.name, metadata: { platforms: auto, at, via: viaLabel(ctx.token.client) } });
    return json({ requested: true, say: "Sent to the managers' bell for approval — they check the photos/caption and post it in the web.", confirm_link: confirmLink });
  }

  if (decision.kind === "need_phrase")
    return json({ needs: "confirm_phrase", posted: false, ask_user: `Not posted. The user has to type exactly "${CONFIRM_PHRASE}" themselves — pass it in confirm_phrase.` });

  // โพสต์จริง: ทุกทางผ่านคิวกลาง (ตัวเดียวกับปุ่ม "ตั้งคิว" ในเว็บ) — โพสต์ตอนนี้ = ตั้งคิวเวลาปัจจุบันแล้วเดินคิวทันที
  const runAt = at ? thToUtc(at) : new Date().toISOString();
  const q = await enqueueJobs(ctx.admin, picked.id, plans.map((p) => ({ platform: p.platform, format: p.format || null, caption_text: p.caption, media: p.media, run_at: runAt })), actor);
  if ("error" in q) return err(`Not posted: ${q.error}`);
  await writeAudit(ctx.admin, { action: "social_publish:ai", entityType: "creative_content", entityId: picked.id, actorId: actor.id, actorName: actor.name, metadata: { platforms: auto, at, via: viaLabel(ctx.token.client), job_ids: q.jobs.map((j) => j.id), modes } });
  if (at) return json({ queued: true, say: `Queued ${auto.join(" + ")} for ${at.replace("T", " ")} (Thai time).`, jobs: q.jobs.map((j) => ({ job_id: j.id, platform: j.platform })), undo: "cancel_social_post cancels it before it runs.", queue_link: link("/tasks/content-calendar?queue=1") });

  try { await runDueJobs(ctx.admin, Math.min(5, q.jobs.length + 2)); } catch { /* คิวรอบถัดไป (≤5 นาที) จะโพสต์ให้ */ }
  const { data: after } = await ctx.admin.from("social_publish_jobs").select("id, platform, status, result_url, last_error").in("id", q.jobs.map((j) => j.id));
  const rows = (after ?? []) as { id: string; platform: string; status: string; result_url: string | null; last_error: string | null }[];
  return json({
    results: rows.map((j) => ({
      platform: POST_PLATFORM_TH[j.platform as keyof typeof POST_PLATFORM_TH] ?? j.platform,
      status: j.status === "posted" ? "posted" : j.status === "failed" ? "failed" : j.status === "processing" ? "Instagram is processing the video — it goes up in a few minutes" : "queued — the queue posts it within 5 minutes",
      url: j.result_url, reason: j.last_error,
    })),
    erp_link: link(`/tasks/content-calendar?content=${picked.id}`),
  });
}

/** publish_story — ตัวทำงานเดียวกับป๊อป "ลง Story" ในเว็บ (lib/social-publish/story-server) · สเปกโพสต์ทุกแพลตฟอร์ม รอบ 2 */
async function publishStory(ctx: AiConnectCtx, picked: Picked, args: Record<string, unknown>): Promise<Result> {
  if (!ctx.can("tasks.edit")) return err("This account can't post content (needs tasks.edit) — ask an admin.");
  if (ctx.mode === "read") return err("This connection is read-only.");
  const at = normalizePostWhen(args.when);
  if (str(args.when) && !at) return err("That time isn't usable (format YYYY-MM-DDTHH:mm Thai time, at least 1 minute ahead, within 180 days). Ask the user again or leave it out.");
  const plats = normalizePostPlatforms(args.platforms ?? []).filter((p) => p === "facebook" || p === "instagram");
  if (!plats.length) return err("Stories go to Facebook and/or Instagram only.");

  // ค่าที่บันทึกไว้ + สิ่งที่ผู้ใช้สั่งเปลี่ยน
  const saved = await loadStorySettings(ctx.admin, picked.id);
  const first = await resolveStorySettings(ctx.admin, picked.id, saved, { userId: ctx.user.id });
  const images = first.images.filter((i) => i.type === "image" || i.type === "video");
  const next: Record<string, unknown> = { ...first.settings };
  if (typeof args.text === "string") next.text = args.text;
  if (typeof args.position === "number") next.y = args.position;
  if (args.mode === "auto" || args.mode === "manual") next.mode = args.mode;
  const lk = str(args.link, 200);
  if (lk) {
    if (/^https?:\/\//i.test(lk)) { next.link_url = lk; next.link_platform = null; }
    else { next.link_platform = lk === "none" ? "none" : lk.toLowerCase(); next.link_url = null; }
  }
  if (Array.isArray(args.images) && args.images.length) {
    const nums = (args.images as unknown[]).map((n) => Math.round(Number(n))).filter((n) => n >= 1 && n <= images.length);
    if (!nums.length) return err(`Photo numbers must be 1-${images.length} (see the preview list).`);
    next.keys = [...new Set(nums)].slice(0, STORY_MAX_IMAGES).map((n) => images[n - 1].key);
  }
  const r = await resolveStorySettings(ctx.admin, picked.id, sanitizeStorySettings(next), { userId: ctx.user.id });
  const st: StorySettings = r.settings;
  if (!st.keys.length) return err(`This post has no photo or video yet — add one first: ${link(`/tasks/content-calendar?content=${picked.id}`)}`);
  const manual = st.mode === "manual";
  const webLink = storyLink(picked.id);

  const { data: polRow } = await ctx.admin.from("ui_config").select("value").eq("key", POST_POLICY_KEY).maybeSingle();
  const policy = normalizePostPolicy((polRow as { value?: unknown } | null)?.value);
  const detail = await loadDetail(ctx.admin, picked.id);
  const brandId = ((detail as Record<string, unknown> | null)?.brand_id as string | null) ?? null;
  // โหมดกดเอง = แค่เตือนตัวเอง ไม่มีอะไรขึ้นเพจ → ตกลงครั้งเดียวพอ
  const modes: Record<string, PostPolicyMode> = Object.fromEntries(plats.map((p) => [p, manual ? "auto" : policyFor(policy, brandId, p)]));
  const canApprove = manual || (ctx.mode === "direct" && ctx.token.client !== "chatgpt" && ctx.can("tasks.approve"));
  const decision = decidePublish({ modes, canApprove, confirm: args.confirm === true, phrase: args.confirm_phrase });
  const needs = decision.kind === "off" ? "web" : !canApprove ? "approval" : Object.values(modes).includes("confirm") ? "confirm_phrase" : "yes";
  const whenLabel = at ? `${manual ? "remind" : "queue"} for ${at.replace("T", " ")} (Thai time)` : manual ? "remind now" : "post now";

  if (decision.kind === "off")
    return json({ needs: "web", content: picked.label, note: `AI posting is turned off for ${decision.platforms.join(", ")} of this brand. Give the user web_link — they post the Story in the web.`, web_link: webLink });

  if (decision.kind === "preview") {
    return json({
      preview: true, content: picked.label, brand: picked.brand, will: whenLabel, mode: st.mode, needs,
      ask_user: needs === "confirm_phrase" ? `Show the preview images. To post, the user must type exactly "${CONFIRM_PHRASE}". Pass their words in confirm_phrase with confirm=true.`
        : needs === "approval" ? "This account can't post directly. With confirm=true an approval request goes to the managers' bell."
          : "Show the preview images and ask for a yes, then call again with confirm=true.",
      platforms: plats, text: st.text, link: st.link_url, link_shop: st.link_platform, position: st.y,
      photos_in_order: st.keys.map((k) => images.findIndex((i) => i.key === k) + 1),
      all_photos: images.map((i, n) => ({ number: n + 1, type: i.type, label: i.label ?? null })),
      link_options: r.linkOptions.map((o) => o.platform).concat("none"),
      preview_urls: storyPreviewUrls(storyMedia(st, r.images)),
      note: manual ? "Manual mode: nothing is posted — the user gets a bell + LINE reminder with the photo and link." : "The link on the photo can't be tapped (API limit) — viewers type it.",
      warning: manual ? undefined : "Stories can't be deleted through the system once posted (only in the app).",
      web_link: webLink,
    });
  }

  const actor = { id: ctx.user.id, name: ctx.user.name };
  if (decision.kind === "request") {
    try {
      await ctx.admin.rpc("erp_notify_for_event", {
        p_event_type: "social_post.requested", p_entity_type: "creative_content", p_entity_id: picked.id, p_actor_id: ctx.user.id,
        p_ctx: { label: `Story: ${picked.label}`, actor: ctx.user.name, via: viaLabel(ctx.token.client), platforms: plats.map((p) => `${POST_PLATFORM_TH[p as keyof typeof POST_PLATFORM_TH] ?? p} Story`).join(" + "), when: at ? `เวลา ${at.replace("T", " ")}` : "ทันที", link: `/tasks/content-calendar?content=${picked.id}&story=1` },
      });
    } catch { return err("Couldn't send the approval request. Try again, or give the user web_link."); }
    await saveStorySettings(ctx.admin, picked.id, st, actor);
    await writeAudit(ctx.admin, { action: "social_publish:requested", entityType: "creative_content", entityId: picked.id, actorId: actor.id, actorName: actor.name, metadata: { story: true, platforms: plats, at, via: viaLabel(ctx.token.client) } });
    return json({ requested: true, say: "Sent to the managers' bell — they check the Story and post it in the web.", web_link: webLink });
  }
  if (decision.kind === "need_phrase")
    return json({ needs: "confirm_phrase", posted: false, ask_user: `Not posted. The user has to type exactly "${CONFIRM_PHRASE}" themselves — pass it in confirm_phrase.` });

  await saveStorySettings(ctx.admin, picked.id, st, actor);
  const qr = await queueStory(ctx.admin, picked.id, { platforms: plats, settings: st, images: r.images, runAtIso: at ? thToUtc(at) : null, actor });
  if ("error" in qr) return err(`Not posted: ${qr.error}`);
  await writeAudit(ctx.admin, { action: "social_publish:ai", entityType: "creative_content", entityId: picked.id, actorId: actor.id, actorName: actor.name, metadata: { story: true, mode: st.mode, platforms: plats, at, via: viaLabel(ctx.token.client), job_ids: qr.jobs.map((j) => j.id) } });
  const { data: after } = await ctx.admin.from("social_publish_jobs").select("id, platform, status, result_url, last_error, run_at").in("id", qr.jobs.map((j) => j.id));
  const rows = (after ?? []) as { id: string; platform: string; status: string; result_url: string | null; last_error: string | null; run_at: string }[];
  return json({
    say: manual ? (at ? `Reminder set for ${at.replace("T", " ")} — bell + LINE with the photo and link.` : "Sent the photo + link to the user's bell/LINE — post it in the app, then tick it as posted.")
      : at ? `Story queued for ${at.replace("T", " ")} (Thai time).` : "Story sent.",
    results: rows.map((j) => ({ job_id: j.id, platform: j.platform, status: j.status, runs_at_thai: runAtTh(j.run_at), url: j.result_url, reason: j.last_error })),
    undo: at ? "cancel_social_post cancels it before it runs." : undefined,
    web_link: webLink,
  });
}

async function brandHashtags(ctx: AiConnectCtx, args: Record<string, unknown>): Promise<Result> {
  const b = str(args.brand, 60);
  let brandId: string | null = null; let brandName: string | null = null;
  if (b) {
    const { data } = await ctx.admin.from("brands").select("id, name").or(UUID.test(b) ? `id.eq.${b}` : `name.ilike.%${b.replace(/[%,()]/g, "")}%`).limit(1).maybeSingle();
    const row = data as { id: string; name: string } | null;
    if (!row) return err(`No brand matches "${b}".`);
    brandId = row.id; brandName = row.name;
  }
  let hq = ctx.admin.from("erp_creative_hashtags").select("text, brand_id, category, platform, usage_count").eq("status", "active").order("usage_count", { ascending: false }).limit(200);
  if (brandId) hq = hq.or(`brand_id.eq.${brandId},brand_id.is.null`);
  const plat = str(args.platform, 30);
  if (plat) hq = hq.or(`platform.eq.${plat},platform.is.null`);
  const { data, error } = await hq;
  if (error) return err("Couldn't load hashtags. Try again.");
  const groups: Record<string, string[]> = {};
  for (const h of (data ?? []) as { text: string; brand_id: string | null; category: string | null }[]) {
    const k = `${h.brand_id ? (brandId ? brandName : "brand") : "shared"} · ${h.category || "general"}`;
    (groups[k] ??= []).push(h.text);
  }
  return json({ brand: brandName, groups, manage_link: link("/tasks/content-calendar") });
}

export { postConfirmPath };
