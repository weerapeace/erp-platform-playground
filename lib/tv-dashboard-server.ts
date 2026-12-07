/**
 * 📺 ทีวีโรงงาน — ฝั่งเซิร์ฟเวอร์ (โทเคนทีวี · ค่าตั้ง · layout · ประกอบข้อมูลจอ · จับทีวีหลุดแจ้ง Discord)
 *   ข้อมูลจอ = buildDeptSummary (lib/dept-status-server) ตัวเดียวกับ /status/<แผนก> และ Claude → ตัวเลขตรงกัน
 *   โทเคนทีวี = อ่านอย่างเดียว: ใช้ได้กับ GET /api/tv/feed เท่านั้น · เห็นเฉพาะสิทธิ์ "ดู" ที่ไม่อ่อนไหว (tvCan)
 *   คู่มือ docs/tv-kiosk.md
 */
import { createHash, randomBytes } from "crypto";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { buildDeptSummary } from "@/lib/dept-status-server";
import { deptByKey, type DeptKey, type DeptSummary } from "@/lib/dept-status";
import { isQuietAt } from "@/lib/discord-events";
import { enqueueDiscordEvent, loadDiscordEventSettings } from "@/lib/discord-events-server";
import { absoluteUrl } from "@/lib/app-url";
import { listSoundSlots } from "@/lib/sound-slot-server";
import type { SoundSlotMeta } from "@/lib/sound-slot";
import { attachItemImages } from "@/lib/order-ops-server";
import { cleanLayout, cleanTvSettings, offlineCheckPaused, templateFor, TV_SETTINGS_KEY, type TvLayout, type TvSettings } from "@/lib/tv-dashboard";

type Admin = ReturnType<typeof supabaseAdmin>;

// ── โทเคน ──────────────────────────────────────────────────
export const hashTvToken = (t: string) => createHash("sha256").update(`tv|${t}`).digest("hex");
export const newTvToken = () => randomBytes(24).toString("base64url");

export type TvDevice = {
  id: string; name: string; token_hint: string | null; last_seen_at: string | null; last_agent: string | null;
  offline_alerted_at: string | null; revoked_at: string | null; deleted_at: string | null; created_at: string;
};
export const TV_DEVICE_COLS = "id, name, token_hint, last_seen_at, last_agent, offline_alerted_at, revoked_at, deleted_at, created_at";

/** หาเครื่องจากโทเคน — ยกเลิก/ลบแล้ว = คืนสถานะบอก (หน้าทีวีขึ้นข้อความแทน) */
export async function deviceByToken(admin: Admin, token: string): Promise<{ device: TvDevice | null; state: "ok" | "revoked" | "unknown" }> {
  if (!token || token.length < 20 || token.length > 100) return { device: null, state: "unknown" };
  const { data } = await admin.from("erp_tv_devices").select(TV_DEVICE_COLS).eq("token_hash", hashTvToken(token)).maybeSingle();
  const d = data as TvDevice | null;
  if (!d) return { device: null, state: "unknown" };
  if (d.revoked_at || d.deleted_at) return { device: d, state: "revoked" };
  return { device: d, state: "ok" };
}

/** สัญญาณ "ยังทำงานอยู่" — จดเวลาเห็นล่าสุด (ไม่ใช่ข้อมูลธุรกิจ) · กลับมาหลังหลุด = เคลียร์ป้ายแจ้งแล้ว */
export async function touchDevice(admin: Admin, d: TvDevice, ip: string, agent: string | null) {
  await admin.from("erp_tv_devices").update({
    last_seen_at: new Date().toISOString(), last_ip: ip.slice(0, 64) || null, last_agent: agent?.slice(0, 300) ?? null,
    ...(d.offline_alerted_at ? { offline_alerted_at: null } : {}),
  }).eq("id", d.id);
}

// ── ค่าตั้ง ─────────────────────────────────────────────────
export async function loadTvSettings(admin: Admin): Promise<TvSettings & { updated_at?: string | null; updated_by?: string | null }> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", TV_SETTINGS_KEY).maybeSingle();
  const raw = (data as { sval?: Record<string, unknown> } | null)?.sval ?? null;
  return { ...cleanTvSettings(raw), updated_at: (raw?.updated_at as string) ?? null, updated_by: (raw?.updated_by as string) ?? null };
}
export async function saveTvSettings(admin: Admin, s: TvSettings, by: string | null) {
  const { error } = await admin.from("china_app_settings").upsert(
    { skey: TV_SETTINGS_KEY, sval: { ...s, updated_at: new Date().toISOString(), updated_by: by }, updated_at: new Date().toISOString() },
    { onConflict: "skey" });
  if (error) throw new Error("บันทึกค่าตั้งทีวีไม่สำเร็จ กรุณาลองใหม่");
}

// ── layout ─────────────────────────────────────────────────
export type TvLayoutRow = { dept_key: string; draft: TvLayout; published: TvLayout | null; version: number; published_at: string | null; published_by: string | null; updated_at: string; updated_by: string | null };
export async function loadLayoutRows(admin: Admin): Promise<Map<string, TvLayoutRow>> {
  const { data } = await admin.from("erp_tv_layouts").select("dept_key, draft, published, version, published_at, published_by, updated_at, updated_by");
  return new Map(((data ?? []) as TvLayoutRow[]).map((r) => [r.dept_key, { ...r, draft: cleanLayout(r.draft), published: r.published ? cleanLayout(r.published) : null }]));
}

// ── ข้อมูลจอ ───────────────────────────────────────────────
/** สิทธิ์ของทีวี: เห็นเฉพาะ "ดู" ที่ไม่อ่อนไหว (ไม่มีต้นทุน/ราคา/เงินเดือน/แอดมิน) · ห้ามเขียนอะไรทั้งนั้น */
const SENSITIVE = /(cost|price|salary|payroll|wage|admin|audit|finance|cash|loan|china_pay|settings)/;
export const tvCan = (key: string | null | undefined): boolean => {
  if (!key) return true;
  if (SENSITIVE.test(key)) return false;
  return key.startsWith("app.") || key.endsWith(".view") || key === "website.access";
};

export type TvScreenData = { dept: DeptKey; label: string; icon: string; layout: TvLayout; summary: DeptSummary | null; workIds: string[]; error?: string | null };
/** sounds = ช่องเสียงที่ตั้งไว้ (ไม่มีตัวไฟล์ — ทีวีโหลดไฟล์ทีละช่องจาก /api/tv/sounds?key= แล้วเก็บแคชตาม updated_at) */
export type TvFeed = { settings: TvSettings; screens: TvScreenData[]; quiet: boolean; serverTime: string; sounds: SoundSlotMeta[] };
export const TV_SOUND_TABLE = "erp_tv_sounds";

const ROWS_PER_CARD = 40;
let feedCache: { at: number; key: string; feed: TvFeed } | null = null;
const FEED_TTL = 25_000;   // ทีวีหลายเครื่อง/รีโหลดถี่ = ใช้ก้อนเดียวกัน (ทีวีดึงทุก ~60 วิ)

/** ประกอบข้อมูลทุกจอใน playlist — draft = ใช้ร่าง (หน้าดูตัวอย่างใน ERP) · onlyDept = ดูจอเดียว */
export async function buildTvFeed(admin: Admin, opts: { draft?: boolean; onlyDept?: DeptKey | null; noCache?: boolean } = {}): Promise<TvFeed> {
  const cacheKey = `${opts.draft ? 1 : 0}|${opts.onlyDept ?? ""}`;
  if (!opts.noCache && feedCache && feedCache.key === cacheKey && Date.now() - feedCache.at < FEED_TTL) return feedCache.feed;
  const [settings, layouts, discord, sounds] = await Promise.all([loadTvSettings(admin), loadLayoutRows(admin), loadDiscordEventSettings(admin).catch(() => null), listSoundSlots(admin, TV_SOUND_TABLE).catch(() => null)]);
  const keys = opts.onlyDept ? [opts.onlyDept] : settings.playlist.filter((p) => p.on).map((p) => p.dept);
  const screens = await Promise.all(keys.map(async (k): Promise<TvScreenData | null> => {
    const dept = deptByKey(k);
    if (!dept) return null;
    let summary: DeptSummary | null = null, error: string | null = null;
    try { summary = await buildDeptSummary(dept, tvCan); }
    catch (e) { error = "โหลดข้อมูลไม่สำเร็จ"; console.error("[tv] summary", k, e); }
    const row = layouts.get(k);
    const layout = (opts.draft ? row?.draft : row?.published) ?? row?.published ?? null;
    const workIds = summary ? summary.cards.filter((c) => c.hasData).flatMap((c) => c.rows.map((r) => `${c.key}|${r.id}`)) : [];
    // สำเนาแถว (ไม่แก้ก้อนที่แคชของหน้าสถานะ) — ช่อง image เติมทีหลัง
    if (summary) summary = { ...summary, cards: summary.cards.map((c) => ({ ...c, rows: c.rows.slice(0, ROWS_PER_CARD).map((r) => ({ ...r })) })) };
    return {
      dept: dept.key, label: dept.label, icon: dept.icon,
      layout: layout && layout.widgets.length ? layout : templateFor(dept.key, summary),
      summary, workIds, error,
    };
  }));
  const okScreens = screens.filter((s): s is TvScreenData => !!s);
  if (settings.look.images) await attachRowImages(admin, okScreens);
  const feed: TvFeed = {
    settings, screens: okScreens,
    quiet: discord ? isQuietAt(discord.quiet, new Date()) : false,
    serverTime: new Date().toISOString(),
    sounds: (sounds ?? []).filter((x) => x.has_audio || x.volume !== 1),
  };
  if (!opts.noCache) feedCache = { at: Date.now(), key: cacheKey, feed };
  return feed;
}

/** รูปสินค้าในแถว (ข้อเสนอ 3) — รูปปก SKU ก่อน ไม่มีใช้รูปปกรุ่น (ของกลาง attachItemImages) · หาไม่ได้ = ไม่มีรูป (จอขึ้นไอคอน) */
async function attachRowImages(admin: Admin, screens: TvScreenData[]): Promise<void> {
  const rows = screens.flatMap((s) => s.summary?.cards.flatMap((c) => c.rows) ?? []).filter((r) => r.sku && String(r.sku).trim());
  if (!rows.length) return;
  const items = rows.map((r) => ({ sku: String(r.sku).trim(), sku_id: null as string | null, image_key: null as string | null }));
  try { await attachItemImages(admin, items); }
  catch (e) { console.error("[tv] images", e); return; }
  rows.forEach((r, i) => { r.image = items[i].image_key ?? null; });
}

// ── ทีวีหลุด → Discord เหตุการณ์ที่ 9 (เรียกจาก /api/cron/discord-events ทุก 5 นาที) ──
export async function detectTvOffline(admin: Admin, now = new Date()): Promise<number> {
  const settings = await loadTvSettings(admin);
  // กลางคืน (ทีวีปิดตามตั้งเวลา) + ช่วงเช้าที่เพิ่งเปิดเครื่อง = ไม่แจ้ง
  if (offlineCheckPaused(settings.night, now, settings.offlineMin + 5)) return 0;
  const cutoff = new Date(now.getTime() - settings.offlineMin * 60_000).toISOString();
  const { data } = await admin.from("erp_tv_devices").select(TV_DEVICE_COLS)
    .is("revoked_at", null).is("deleted_at", null).is("offline_alerted_at", null)
    .not("last_seen_at", "is", null).lt("last_seen_at", cutoff).limit(20);
  let n = 0;
  for (const d of (data ?? []) as TvDevice[]) {
    const mins = Math.round((now.getTime() - Date.parse(d.last_seen_at!)) / 60_000);
    const last = new Date(d.last_seen_at!).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    await enqueueDiscordEvent(admin, "tv_offline", {
      dedupeKey: `${d.id}:${d.last_seen_at}`, sendNow: true, link: absoluteUrl("/admin/tv"),
      vars: { tv: d.name, last_seen: last, minutes: `${mins} นาที` },
    });
    await admin.from("erp_tv_devices").update({ offline_alerted_at: now.toISOString() }).eq("id", d.id);
    n++;
  }
  return n;
}
