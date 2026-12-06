/**
 * สมองผู้ช่วยสั่งงาน (ของกลาง · server เท่านั้น) — "ข้อความ → จะทำอะไร" ตัวเดียวสำหรับทุกช่องทาง
 *   - ปุ่มไมค์บนเว็บ: POST /api/voice-assistant/command (can = สิทธิ์จากการล็อกอิน)
 *   - แชต LINE บอทบริษัท: lib/voice-line-server (can = สิทธิ์ตาม id ผู้ใช้ที่ผูก LINE · ค่าตั้งผ่าน voiceSettingsForLine)
 * ห้ามทำตัวเข้าใจคำสั่งตัวที่ 2 — คำสั่งใหม่เพิ่มที่ lib/voice-assistant ที่เดียว (คู่มือ docs/voice-assistant.md)
 *
 * - ผ่านด่านกลาง paid-services key "ai.voice_assistant" (ค่าเริ่ม gpt-6-luna คิดน้อย · ล้ม = รุ่นสำรอง gpt-4o-mini)
 * - หน้า = เฉพาะที่คนนี้เห็นได้ (lib/menu-pages-server) · คำตอบ AI ผ่าน normalizeVoiceReply ทุกครั้ง
 * - หาหน้าไม่เจอแต่ประโยคเป็น "เปิดหน้า…" → รอบสองเทียบเสียงอ่าน (ห้ามจับตัวอักษรในโค้ด — เคยชนมั่ว)
 * - ลง audit action voice_command ทุกครั้ง (channel = web | line)
 */
import { aiChat, AccessDeniedError, BudgetExceededError, ServiceOffError } from "@/lib/paid-services-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { listVisiblePages, type CanFn } from "@/lib/menu-pages-server";
import { writeAudit } from "@/lib/audit";
import { memoriesForAi } from "@/lib/assistant-memory-server";
import { memoryPromptLines } from "@/lib/assistant-memory";
import { POST_PLATFORMS, postIntentLabel, postedTodaySay } from "@/lib/voice-post";
import { findPostContents, postedTodayCounts } from "@/lib/voice-post-server";
import {
  buildPageGuessPrompt, buildVoiceSystemPrompt, buildVoiceUserPayload, looksLikeOpenPage, normalizePageGuess, normalizeVoiceReply,
  spokenPageName, voiceSettingsForLine, type VoiceChoice, type VoiceCommandKey, type VoiceReply, type VoiceSettings, type VoiceTurn,
} from "@/lib/voice-assistant";

export const VOICE_DEFAULT_MODEL = "gpt-6-luna";
/** รุ่นสำรองเมื่อรุ่นหลักเรียกไม่สำเร็จ (ถูก · รองรับตอบ JSON แน่นอน) */
export const VOICE_FALLBACK_MODEL = "gpt-4o-mini";

export type VoiceChannel = "web" | "line";

/** ด่านกลางปิด/เกินงบ/ไม่มีสิทธิ์ — ผู้เรียกแสดงข้อความภาษาคนของ error นั้นตรง ๆ */
export const isVoiceGateError = (e: unknown) => e instanceof ServiceOffError || e instanceof BudgetExceededError || e instanceof AccessDeniedError;

export type RunVoiceInput = {
  userId: string;
  actorName: string | null;
  can: CanFn;
  settings: VoiceSettings;
  text: string;
  history?: VoiceTurn[];
  choices?: VoiceChoice[];
  path?: string;
  pageCaps?: VoiceCommandKey[];
  dry?: boolean;
  channel: VoiceChannel;
  request?: Request | null;
  /** ข้อมูลเพิ่มใน audit (เช่น line_user_id · heard = ถอดจากเสียง) */
  auditExtra?: Record<string, unknown>;
};

export async function runVoiceCommand(input: RunVoiceInput): Promise<VoiceReply> {
  const { userId, can, text, channel } = input;
  const history = input.history ?? [];
  const choices = input.choices ?? [];
  const path = input.path ?? "";
  const pageCaps = channel === "line" ? [] : (input.pageCaps ?? []);
  const settings = channel === "line" ? voiceSettingsForLine(input.settings) : input.settings;

  // ความจำผู้ช่วย (ทีม + ของคนนี้ถ้าเปิด "ให้ผู้ช่วยจำ") — ชุดเดียวกับ Claude · lib/assistant-memory-server
  const [pages, mem] = await Promise.all([listVisiblePages(can), memoriesForAi(supabaseAdmin(), userId).catch(() => null)]);
  const perms = { canAddSku: can("products.create"), canEditProducts: can("products.edit"), canPlatforms: can("products.platforms.view"), canTasks: can("tasks.view"), canPostSocial: can("tasks.edit") };
  const system = buildVoiceSystemPrompt(pages, perms, settings, true, mem ? memoryPromptLines(mem.list) : []);
  const content = [{ type: "text", text: buildVoiceUserPayload({ text, history, choices, path, pageCaps }) }];
  const ctx = { request: input.request ?? null, userId, effort: "low" as const };
  let raw: Record<string, unknown>;
  try {
    raw = await aiChat("ai.voice_assistant", system, content, 400, VOICE_DEFAULT_MODEL, ctx);
  } catch (e) {
    // ด่านกลางปิด/เกินงบ/ไม่มีสิทธิ์ = ส่งต่อ · อย่างอื่น (เช่น รุ่นใหม่ไม่รับพารามิเตอร์) = ลองรุ่นสำรองที่เสถียรอีกครั้งเดียว
    if (isVoiceGateError(e)) throw e;
    console.error("[voice-assistant] รุ่นหลักตอบไม่ได้ ลองรุ่นสำรอง:", e instanceof Error ? e.message : e);
    raw = await aiChat("ai.voice_assistant", system, content, 400, VOICE_FALLBACK_MODEL, ctx);
  }
  let reply = normalizeVoiceReply(raw, { pages, choices, ...perms, settings, pageCaps, text });
  if (reply.action === "remember" && mem && !mem.prefs.remember) reply = { say: "ตอนนี้ปิดการจำไว้ครับ เปิดได้ที่หน้า ผู้ช่วยของฉัน แท็บตั้งค่า", action: "none" };
  // รอบสอง: รอบแรกหาหน้าไม่เจอ แต่ประโยคเป็น "เปิดหน้า…" → ให้ AI เทียบตามเสียงอ่านอย่างเดียว (ถอดเสียงมักสะกดเพี้ยน)
  // เสียค่า AI เพิ่มเฉพาะตอนหาไม่เจอ · ผลต้องเป็นหน้าในรายการที่คนนี้เห็นได้เท่านั้น
  if (reply.action === "none" && !reply.pageChoices && settings.commands.open_page.enabled && looksLikeOpenPage(text)) {
    try {
      const guess = await aiChat("ai.voice_assistant", buildPageGuessPrompt(pages),
        [{ type: "text", text: JSON.stringify({ heard: spokenPageName(text) || text }) }], 200, VOICE_DEFAULT_MODEL, { ...ctx, effort: "medium" });
      reply = normalizePageGuess(guess, pages) ?? reply;
    } catch (e) {
      if (isVoiceGateError(e)) throw e;
      console.error("[voice-assistant] เดาหน้าตามเสียงไม่สำเร็จ:", e instanceof Error ? e.message : e);
    }
  }

  // สั่งโพสต์ FB/IG: หาคอนเทนต์ → ลิงก์ป๊อปยืนยัน (ไม่โพสต์เอง) · ถามโพสต์วันนี้: นับจริงแล้วพูดตัวเลข — lib/voice-post-server
  if (reply.action === "post_social" && reply.query) {
    try {
      const posts = await findPostContents(supabaseAdmin(), reply.query, { platforms: reply.platforms ?? [...POST_PLATFORMS], at: reply.when ?? null });
      const intentTxt = postIntentLabel({ platforms: reply.platforms ?? [...POST_PLATFORMS], at: reply.when ?? null });
      if (!posts.length) reply = { say: `ไม่เจอคอนเทนต์ "${reply.query}" ในปฏิทินครับ ลองพูดชื่อคอนเทนต์หรือรหัสสินค้าอีกครั้ง`, action: "none" };
      else reply = { ...reply, posts, say: posts.length === 1 ? `เปิดหน้ายืนยันโพสต์ ${posts[0].label} ให้แล้ว (${intentTxt}) ตรวจแล้วกดโพสต์เองครับ` : `เจอ ${posts.length} คอนเทนต์ เลือกอันที่จะโพสต์ครับ` };
    } catch (e) {
      console.error("[voice-assistant] หาคอนเทนต์ไม่สำเร็จ:", e instanceof Error ? e.message : e);
      reply = { say: "ค้นคอนเทนต์ไม่สำเร็จ ลองใหม่อีกครั้งครับ", action: "none" };
    }
  }
  if (reply.action === "posted_today") {
    try { reply = { ...reply, say: postedTodaySay(await postedTodayCounts(supabaseAdmin())) }; }
    catch { reply = { say: "นับโพสต์ของวันนี้ไม่สำเร็จ ลองใหม่อีกครั้งครับ", action: "none" }; }
  }

  await writeAudit(supabaseAdmin(), {
    action: "voice_command", entityType: "voice_assistant", actorId: userId, actorName: input.actorName,
    metadata: {
      said: text, path, action: reply.action, page: reply.page?.href ?? null, sku: reply.sku ?? null, query: reply.query ?? null, values: reply.values ?? null,
      target: reply.target ?? null, choice: reply.choiceId ?? null, ...(reply.posts ? { posts: reply.posts.map((p) => p.id), platforms: reply.platforms, when: reply.when ?? null } : {}), page_choices: reply.pageChoices?.map((p) => p.href) ?? null, reply: reply.say,
      ...(channel !== "web" ? { channel } : {}), ...(input.dry ? { dry: true } : {}), ...(input.auditExtra ?? {}),
    },
  });
  return reply;
}
