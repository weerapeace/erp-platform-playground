// ============================================================
// 📲 ลง Story ฝั่งเซิร์ฟเวอร์ (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 2 · เจ้าของเลือก แบบ A + ข้อเสนอ 1,2,3,4,6 · 2026-12-07)
//  ใช้ร่วม: ป๊อป "ลง Story" ในลิ้นชัก (POST /api/social-publish/story) + ผู้ช่วย AI (MCP publish_story)
//  ตั้งค่าเก็บที่ erp_creative_content.story_settings · ลิงก์ = ลิงก์ร้านของสินค้า (ตั้งต้นตามแบรนด์) ย่อด้วยลิงก์สั้นกลาง
//  ลงจริง = คิวกลาง (enqueueJobs · platform "<fb|ig>_story") — หลายภาพ = หลายงานห่างกันนาทีละภาพ · โหมดกดเอง = เตือนแทนการโพสต์
// ============================================================
import type { SupabaseClient } from "@supabase/supabase-js";
import { writeAudit } from "@/lib/audit";
import { ensureShortLinks } from "@/lib/short-links-db";
import { appBaseUrl } from "@/lib/app-url";
import { loadDetail, loadPostImages, loadShopLinksServer, type PostImage } from "./post-build-server";
import { platformMediaUrl, type PostMedia } from "./media";
import { enqueueJobs, runDueJobs, STORY_MANUAL_FORMAT, type PublishJob } from "./queue";
import type { Actor } from "./meta";
import { overlayOf, sanitizeStorySettings, STORY_MAX_IMAGES, type StorySettings } from "./story-overlay";

type Admin = SupabaseClient;
export const STORY_PLATFORMS = ["facebook", "instagram"] as const;
/** ลำดับร้านที่ใช้เป็นลิงก์ตั้งต้น (ข้อเสนอ 2) — ร้านแรกที่สินค้ามีลิงก์ */
const LINK_ORDER = ["shopee", "website", "lazada", "tiktok", "line_shopping"];

export async function loadStorySettings(admin: Admin, contentId: string): Promise<StorySettings> {
  const { data } = await admin.from("erp_creative_content").select("story_settings").eq("id", contentId).maybeSingle();
  return sanitizeStorySettings((data as { story_settings?: unknown } | null)?.story_settings);
}

export type StoryLinkOption = { platform: string; url: string };

/** ลิงก์ร้านที่เลือกได้ของคอนเทนต์ (ตามสินค้าหลัก + แบรนด์ของโพสต์) */
export async function storyLinkOptions(admin: Admin, contentId: string): Promise<StoryLinkOption[]> {
  const d = await loadDetail(admin, contentId);
  if (!d) return [];
  const links = await loadShopLinksServer(admin, (d.parent_sku_id as string | null) ?? null, (d.brand_id as string | null) ?? null);
  const opts = links.filter((l) => l.url).map((l) => ({ platform: l.platform, url: l.url as string }));
  return opts.sort((a, b) => (LINK_ORDER.indexOf(a.platform) + 99) % 99 - (LINK_ORDER.indexOf(b.platform) + 99) % 99);
}

/** เติมค่าที่ว่าง: ลิงก์ตั้งต้น (ร้านแรกที่มี) → ย่อเป็นลิงก์สั้น · รูป = รูปแรกของโพสต์ */
export async function resolveStorySettings(admin: Admin, contentId: string, s: StorySettings, opts: { userId?: string | null } = {}): Promise<{ settings: StorySettings; images: PostImage[]; linkOptions: StoryLinkOption[] }> {
  const d = await loadDetail(admin, contentId);
  const images = d ? await loadPostImages(admin, d) : [];
  const linkOptions = await storyLinkOptions(admin, contentId);
  let url = s.link_url;
  let plat = s.link_platform;
  if (!url && plat !== "none") {
    const pick = (plat && linkOptions.find((o) => o.platform === plat)) || linkOptions[0];
    if (pick) { url = pick.url; plat = pick.platform; }
  }
  if (url && !/\/go\//.test(url)) {
    try {
      const r = await ensureShortLinks(admin, [/^https?:\/\//i.test(url) ? url : `https://${url}`], { label: "Story", sourceModule: "social_story", sourceId: contentId, userId: opts.userId ?? null });
      url = Object.values(r.map)[0] ?? url;
    } catch { /* ย่อไม่ได้ = ใช้ลิงก์เต็ม */ }
  }
  const validKeys = new Set(images.filter((i) => i.type === "image" || i.type === "video").map((i) => i.key));
  let keys = s.keys.filter((k) => validKeys.has(k)).slice(0, STORY_MAX_IMAGES);
  if (!keys.length && images[0]) keys = [images[0].key];
  return { settings: { ...s, link_url: url ?? null, link_platform: plat ?? null, keys }, images, linkOptions };
}

/** สื่อของ Story ทีละภาพ (โหมดระบบลง = แปะข้อความ + ลิงก์บนภาพ · วิดีโอไม่แปะ) */
export function storyMedia(s: StorySettings, images: PostImage[]): PostMedia[] {
  const ov = s.mode === "auto" ? overlayOf(s) : null;
  return s.keys.map((k) => {
    const img = images.find((i) => i.key === k);
    const type = img?.type === "video" ? "video" : "image";
    const key = img?.original && type === "image" ? img.original : k;
    return { key, type, ...(img?.original && type === "image" ? { fallback: k } : {}), ...(ov && type === "image" ? { overlay: ov } : {}) };
  });
}

/** ลิงก์ภาพตัวอย่าง (ขนาดเล็ก) ให้คน/AI เปิดดูก่อนยืนยัน */
export const storyPreviewUrls = (media: PostMedia[]) => media.map((m) => (m.type === "video" ? platformMediaUrl(m) : `${platformMediaUrl(m)}&w=540`));

export async function saveStorySettings(admin: Admin, contentId: string, s: StorySettings, actor: Actor): Promise<void> {
  const before = await loadStorySettings(admin, contentId);
  await admin.from("erp_creative_content").update({ story_settings: s, updated_at: new Date().toISOString() }).eq("id", contentId);
  const changed = (Object.keys(s) as (keyof StorySettings)[]).filter((k) => JSON.stringify(s[k]) !== JSON.stringify(before[k]));
  if (changed.length)
    await writeAudit(admin, { action: "update", entityType: "creative_content", entityId: contentId, actorId: actor.id, actorName: actor.name,
      metadata: { story_settings: true, changes: changed.map((k) => ({ field: `story.${k}`, old: before[k], new: s[k] })) } });
}

/** ตั้งคิว Story (ทันที = เวลาตอนนี้ แล้วเดินคิวเลย) · หลายภาพห่างกันภาพละ 1 นาที */
export async function queueStory(admin: Admin, contentId: string, input: { platforms: string[]; settings: StorySettings; images: PostImage[]; runAtIso: string | null; actor: Actor }): Promise<{ jobs: PublishJob[]; now: boolean } | { error: string }> {
  const plats = input.platforms.filter((p) => (STORY_PLATFORMS as readonly string[]).includes(p));
  if (!plats.length) return { error: "เลือก Facebook หรือ Instagram อย่างน้อย 1 ช่อง" };
  const media = storyMedia(input.settings, input.images);
  if (!media.length) return { error: "Story นี้ยังไม่มีรูปหรือวิดีโอ — ใส่ไฟล์ในโพสต์ก่อน" };
  const base = input.runAtIso ? Date.parse(input.runAtIso) : Date.now();
  if (!Number.isFinite(base)) return { error: "เวลาไม่ถูกต้อง" };
  const format = input.settings.mode === "manual" ? STORY_MANUAL_FORMAT : "story";
  const items = plats.flatMap((p) => media.map((m, i) => ({ platform: `${p}_story`, format, caption_text: "", media: [m], run_at: new Date(base + i * 60_000).toISOString() })));
  const r = await enqueueJobs(admin, contentId, items, input.actor);
  if ("error" in r) return r;
  const now = !input.runAtIso;
  if (now) { try { await runDueJobs(admin, Math.min(10, plats.length + 2)); } catch { /* คิวรอบถัดไปจะลงให้ */ } }
  return { jobs: r.jobs, now };
}

export const storyLink = (contentId: string) => `${appBaseUrl()}/tasks/content-calendar?content=${contentId}&story=1`;
