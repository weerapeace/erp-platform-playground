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
import { cancelJob, type PublishJob } from "@/lib/social-publish/queue";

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

  const q = str(args.content, 120);
  if (!q) return err("Say which content post (title, CT- number, product name or code).");

  if (name === "prepare_social_post") {
    if (!ctx.can("tasks.edit")) return err("This account can't post content (needs tasks.edit) — ask an admin.");
    const intent: PostIntent = { platforms: normalizePostPlatforms(args.platforms ?? []), at: normalizePostWhen(args.when) };
    if (str(args.when) && !intent.at) return err("That time isn't usable (format YYYY-MM-DDTHH:mm Thai time, at least 1 minute ahead, within 180 days). Ask the user again or leave it out.");
    let hits = await findPostContents(ctx.admin, q, intent, 5);
    if (UUID.test(q) && !hits.some((h) => h.id === q)) hits = [];
    if (!hits.length) return err(`No Content Calendar post matches "${q}". Try the title, CT- number or product code (list_content_calendar shows posts).`);
    return json({
      will_post: postIntentLabel(intent),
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

export { postConfirmPath };
