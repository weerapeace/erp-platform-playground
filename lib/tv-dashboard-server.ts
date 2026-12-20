/**
 * 📺 ทีวีโรงงาน — ฝั่งเซิร์ฟเวอร์ (โทเคนทีวี · ค่าตั้ง · layout · ประกอบข้อมูลจอ · จับทีวีหลุดแจ้ง Discord)
 *   ข้อมูลจอ = buildDeptSummary (lib/dept-status-server) ตัวเดียวกับ /status/<แผนก> และ Claude → ตัวเลขตรงกัน
 *   โทเคนทีวี = อ่านอย่างเดียว: ใช้ได้กับ GET /api/tv/feed เท่านั้น · เห็นเฉพาะสิทธิ์ "ดู" ที่ไม่อ่อนไหว (tvCan)
 *   คู่มือ docs/tv-kiosk.md
 */
import { createHash, randomBytes } from "crypto";
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { buildDeptSummary, loadStatusPage, statusPagesFor } from "@/lib/dept-status-server";
import { QC_DELIVERY_CAL_KEY, STATUS_SOURCES, sourceKeyOf } from "@/lib/dept-status-sources-server";
import { deptByKey, type DeptKey, type DeptSummary } from "@/lib/dept-status";
import { isQuietAt } from "@/lib/discord-events";
import { enqueueDiscordEvent, loadDiscordEventSettings } from "@/lib/discord-events-server";
import { absoluteUrl } from "@/lib/app-url";
import { listSoundSlots } from "@/lib/sound-slot-server";
import type { SoundSlotMeta } from "@/lib/sound-slot";
import { attachItemImages } from "@/lib/order-ops-server";
import { isScreensaverAgent, parseScreensaverLatest, SCREENSAVER_DL_PATH, type ScreensaverRelease, announceForDevice, urgentForFeed, flowForFeed, TV_FLOW_MAX, TV_FLOW_FRESH_MS, type TvFlowAlert, calendarCardRanges, goalSourcesOf, rowsForTv, cleanLayout, cleanTvLive, cleanTvSettings, mergeTvSettings, offlineCheckPaused, type TvDeviceOverride, templateFor, TV_LIVE_KEY, TV_SETTINGS_KEY, type TvGoalSource, type TvLayout, type TvLive, type TvSettings, type TvTodayCounts } from "@/lib/tv-dashboard";
import { realtimeBroadcast } from "@/lib/realtime-broadcast-server";
import { stripHandoff } from "@/lib/tv-handoff";
import { loadDoneToday } from "@/lib/tv-done-today-server";
import type { TvDoneToday } from "@/lib/tv-done-today";
import { loadGoalFeed, type GoalNeed } from "@/lib/tv-goal-server";
import { goalLookOf, type TvGoalFeed } from "@/lib/tv-goal";

type Admin = ReturnType<typeof supabaseAdmin>;

// ── โทเคน ──────────────────────────────────────────────────
export const hashTvToken = (t: string) => createHash("sha256").update(`tv|${t}`).digest("hex");
export const newTvToken = () => randomBytes(24).toString("base64url");

export type TvDevice = {
  id: string; name: string; token_hint: string | null; last_seen_at: string | null; last_agent: string | null;
  offline_alerted_at: string | null; revoked_at: string | null; deleted_at: string | null; created_at: string;
  /** ค่าตั้งเฉพาะเครื่อง (เฉพาะหัวข้อที่ "ตั้งเอง") — ว่าง = ใช้ค่ากลางทั้งหมด */
  settings_override: TvDeviceOverride | null;
};
export const TV_DEVICE_COLS = "id, name, token_hint, last_seen_at, last_agent, offline_alerted_at, revoked_at, deleted_at, created_at, settings_override";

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
/** live = ประกาศ + ทดสอบเสียงล่าสุด · today = ยอดวันนี้ (เฉพาะที่มีกล่องเป้าใช้) · channel = ห้องคำสั่งสด (ส่งเฉพาะคนถือโทเคน/แอดมิน) */
export type TvFeed = { settings: TvSettings; screens: TvScreenData[]; quiet: boolean; serverTime: string; sounds: SoundSlotMeta[]; live: TvLive; today: TvTodayCounts; channel: string | null; build?: string | null;
  /** โลโก้หัวจอกลาง = บริษัทตั้งต้นในทะเบียนบริษัท (companies.is_default · logo_key = R2) · ไม่มี = null */
  brand?: TvBrand | null;
  /** งานที่ปิดแล้ววันนี้ (lib/tv-done-today) — ยอดต่อแผนก · อันดับคน · ล่าสุดพร้อมรูป · โหลดไม่ได้ = null */
  done?: TvDoneToday | null;
  /** กล่องเป้าแบบมีรายการ: โพสต์/งานวันนี้ · แผนคอนเทนต์ · ประวัติทำวันติด (lib/tv-goal-server) · ไม่มีกล่องใช้ = ไม่ส่ง */
  goal?: TvGoalFeed | null };
export type TvBrand = { name: string; logo: string | null };
export const TV_SOUND_TABLE = "erp_tv_sounds";

const ROWS_PER_CARD = 40;
// แคชแยกตามเครื่อง (แต่ละเครื่องตั้งรายการวน/หน้าตาต่างกันได้) · เครื่องไม่มาก → เก็บไม่เกิน 30 ก้อน
const feedCache = new Map<string, { at: number; feed: TvFeed }>();
/** ล้างแคชข้อมูลทีวี — หลังบันทึกค่าตั้ง/ประกาศ ทีวีที่ดึงใหม่ได้ค่าล่าสุดทันที */
export const clearTvFeedCache = () => { feedCache.clear(); };
const FEED_TTL = 25_000;   // ทีวีหลายเครื่อง/รีโหลดถี่ = ใช้ก้อนเดียวกัน (ทีวีดึงทุก ~60 วิ)

/** หน้าที่กล่องทีวีดึงข้อมูลได้ จากทุกแผนก (เจ้าของเลือก 2026-12-20 แบบ A) — หน้าในเมนูที่มีตัวเลข + ปฏิทินนัดส่ง QC (ไม่อยู่ในเมนู) */
export async function tvSourcePages(): Promise<{ href: string; label: string }[]> {
  const pages = await statusPagesFor(tvCan).catch(() => []);
  return [{ href: QC_DELIVERY_CAL_KEY, label: "ปฏิทินนัดส่ง · เหมือนหน้าแผนก QC" }, ...pages.map((p) => ({ href: p.href, label: p.label }))];
}

/** การ์ดจากหน้าของแผนกอื่น ที่กล่องในจอนี้เลือกไว้ (ไม่อยู่ในการ์ดของแผนก) → โหลดเพิ่มต่อท้าย · ไม่นับรวมยอดแผนก */
async function foreignCards(summary: DeptSummary | null, hrefs: string[]): Promise<DeptSummary["cards"]> {
  const have = new Set((summary?.cards ?? []).flatMap((c) => [c.key, c.href]));
  const want = [...new Set(hrefs.map(sourceKeyOf))].filter((h) => !have.has(h) && STATUS_SOURCES[h]).slice(0, 6);
  if (!want.length) return [];
  const labels = new Map((await tvSourcePages()).map((p) => [sourceKeyOf(p.href), p.label]));
  const got = await Promise.all(want.map((h) => loadStatusPage(h, tvCan).catch((e) => { console.error("[tv] foreign card", h, e); return null; })));
  return got.filter((c): c is NonNullable<typeof c> => !!c).map((c) => ({ ...c, label: labels.get(c.key) ?? c.label, section: "แผนกอื่น", inTotals: false }));
}

/** ประกอบข้อมูลทุกจอใน playlist — draft = ใช้ร่าง (หน้าดูตัวอย่างใน ERP) · onlyDept = ดูจอเดียว
 *  device = เครื่องที่ขอ → ค่ากลาง + หัวข้อที่เครื่องนั้นตั้งเอง · ประกาศเฉพาะเครื่องอื่นไม่ส่งมา (ไม่มี device = ดูตัวอย่างรวม) */
export async function buildTvFeed(admin: Admin, opts: { draft?: boolean; onlyDept?: DeptKey | null; noCache?: boolean; device?: Pick<TvDevice, "id" | "settings_override"> | null; /** หน้าแผนกอื่นที่ตัวแก้ทีวีเพิ่งเลือก (ยังไม่บันทึก) */ extra?: string[] } = {}): Promise<TvFeed> {
  const cacheKey = `${opts.draft ? 1 : 0}|${opts.onlyDept ?? ""}|${(opts.extra ?? []).join(",")}|${opts.device ? `${opts.device.id}|${JSON.stringify(opts.device.settings_override ?? {})}` : ""}`;
  const hit = opts.noCache ? null : feedCache.get(cacheKey);
  if (hit && Date.now() - hit.at < FEED_TTL) return hit.feed;
  const [central, layouts, discord, sounds, live] = await Promise.all([loadTvSettings(admin), loadLayoutRows(admin), loadDiscordEventSettings(admin).catch(() => null), listSoundSlots(admin, TV_SOUND_TABLE).catch(() => null), loadTvLive(admin).catch(() => cleanTvLive(null))]);
  const settings = opts.device ? mergeTvSettings(central, opts.device.settings_override) : central;
  if (opts.device) live.announce = announceForDevice(live.announce, opts.device.id);
  live.urgent = urgentForFeed(live.urgent, opts.device?.id ?? null, new Date());
  live.flow = flowForFeed(live.flow, opts.device?.id ?? null, new Date());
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
    const finalLayout = layout && layout.widgets.length ? layout : templateFor(dept.key, summary);
    // กล่องที่เลือกหน้าจากแผนกอื่น → โหลดการ์ดนั้นเพิ่ม
    const extraCards = await foreignCards(summary, [...finalLayout.widgets.map((w) => w.card ?? "").filter(Boolean), ...(opts.extra ?? [])]).catch(() => []);
    if (summary && extraCards.length) summary = { ...summary, cards: [...summary.cards, ...extraCards] };
    // สำเนาแถว (ไม่แก้ก้อนที่แคชของหน้าสถานะ) — ช่อง image เติมทีหลัง
    // การ์ดที่มีกล่องปฏิทิน: เก็บงานที่ครบในเดือน/สัปดาห์ที่โชว์เพิ่ม (40 แถวแรกเป็นงานเลยกำหนดเกือบหมด → ปฏิทินโล่ง)
    // หน้าที่ตัวแก้เพิ่งเลือก (ยังไม่อยู่ในร่าง) = คิดเป็นปฏิทินทั้งเดือนไว้ก่อน → ภาพตัวอย่างได้งานครบเดือน ไม่ใช่แค่ 40 แถวแรก
    const rangeLayout = opts.extra?.length ? { ...finalLayout, widgets: [...finalLayout.widgets, ...opts.extra.map((h, i) => ({ id: `extra-${i}`, type: "calendar" as const, x: 0, y: 0, w: 8, h: 4, card: h, calMode: "month" as const }))] } : finalLayout;
    const calRanges = calendarCardRanges(summary, rangeLayout, new Date());
    if (summary) summary = { ...summary, cards: summary.cards.map((c) => ({ ...c, rows: rowsForTv(c.rows, ROWS_PER_CARD, calRanges.get(c.key)).map((r) => ({ ...r })) })) };
    return {
      dept: dept.key, label: dept.label, icon: dept.icon,
      layout: stripHandoff(finalLayout),
      summary, workIds, error,
    };
  }));
  const okScreens = screens.filter((s): s is TvScreenData => !!s);
  const goalWs = okScreens.flatMap((s) => s.layout.widgets.filter((w) => w.type === "goal"));
  // หน้าจัดจอ (ร่าง) = นับทุกยอด + โหลดโพสต์/งาน/แผน/แบรนด์ไว้เลย → เปลี่ยนตัวเลือกในแผงแล้วตัวอย่างตรงกับทีวีทันที
  const goalSources = new Set<TvGoalSource>(opts.draft ? ["mo_finished", "mo_cut", "mo_new", "qc_in"] : goalWs.filter((w) => !w.gx?.kind).flatMap((w) => goalSourcesOf(w).sources));
  const goalNeed: GoalNeed = {
    posts: !!opts.draft || goalWs.some((w) => w.gx?.kind === "posts"),
    tasks: !!opts.draft || goalWs.some((w) => w.gx?.kind === "tasks"),
    plan: !!opts.draft || goalWs.some((w) => w.gx?.kind === "posts" && w.gx.tgt === "plan"),
    brands: !!opts.draft || goalWs.some((w) => !!w.gx?.split || !!w.gx?.brands?.length || goalLookOf(w) === "big_platform"),
    hist: opts.draft ? new Set(["posts", "tasks", "mo_finished", "mo_cut", "mo_new", "qc_in"] as const) : new Set(goalWs.filter((w) => w.gx?.streak).flatMap((w) => (w.gx?.kind ? [w.gx.kind] : goalSourcesOf(w).sources))),
  };
  const wantGoal = !!opts.draft || goalWs.length > 0 && (goalNeed.posts || goalNeed.tasks || goalNeed.hist.size > 0);
  const [today, brand, , done, goal] = await Promise.all([
    goalSources.size ? loadTodayCounts(admin, goalSources).catch((e) => { console.error("[tv] today", e); return {}; }) : Promise.resolve({}),
    (settings.head.on && settings.head.logo) || okScreens.some((s) => s.layout.widgets.some((w) => w.type === "clock" && w.clk?.logo)) ? loadTvBrand(admin).catch(() => null) : Promise.resolve(null),
    // ปฏิทินโชว์รูปสินค้าเสมอ (เป็นหัวใจของกล่อง) — ปิด "รูปในแถว" ไว้ก็ยังเติมรูปให้จอที่มีปฏิทิน
    settings.look.images ? attachRowImages(admin, okScreens) : attachRowImages(admin, okScreens.filter((s) => s.layout.widgets.some((w) => w.type === "calendar"))),
    // งานที่ปิดแล้ววันนี้ (2 คำค้นเล็ก · แคชพร้อม feed 25 วิ) — พังได้ ไม่ทำให้จอดับ
    loadDoneToday(admin).catch((e) => { console.error("[tv] done", e); return null; }),
    wantGoal ? loadGoalFeed(admin, goalNeed).catch((e) => { console.error("[tv] goal", e); return null; }) : Promise.resolve(null),
  ]);
  const feed: TvFeed = {
    settings, screens: okScreens,
    quiet: discord ? isQuietAt(discord.quiet, new Date()) : false,
    serverTime: new Date().toISOString(),
    sounds: (sounds ?? []).filter((x) => x.has_audio || x.volume !== 1),
    live, today, brand, done, goal, channel: tvChannelTopic(),
    // เวอร์ชันเว็บที่กำลังเสิร์ฟ — ทีวีเปิดค้างเห็นค่าเปลี่ยน = รีโหลดตัวเองเพื่อใช้โปรแกรมใหม่ (หน้าตา/แอนิเมชันใหม่)
    build: process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_DEPLOYMENT_ID ?? null,
  };
  if (!opts.noCache) {
    if (feedCache.size >= 30) feedCache.clear();
    feedCache.set(cacheKey, { at: Date.now(), feed });
  }
  return feed;
}

/** บริษัทตั้งต้น (ทะเบียนบริษัท /admin/companies) → ชื่อสั้น + โลโก้ บนหัวจอกลาง · ไม่สร้างที่เก็บโลโก้ใหม่ */
async function loadTvBrand(admin: Admin): Promise<TvBrand | null> {
  const { data } = await admin.from("companies").select("name, name_th, logo_key, is_default, status, sort_order");
  const rows = ((data ?? []) as { name?: string | null; name_th?: string | null; logo_key?: string | null; is_default?: boolean | null; status?: string | null; sort_order?: number | null }[])
    .filter((c) => c.status !== "inactive")
    .sort((a, b) => Number(!!b.is_default) - Number(!!a.is_default) || (a.sort_order ?? 0) - (b.sort_order ?? 0));
  const c = rows[0];
  if (!c) return null;
  const logo = (c.logo_key ?? "").trim();
  return { name: (c.name || c.name_th || "").trim(), logo: logo || null };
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

// ── สถานะสด + คำสั่งสดถึงทีวี ──────────────────────────────
export async function loadTvLive(admin: Admin): Promise<TvLive> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", TV_LIVE_KEY).maybeSingle();
  return cleanTvLive((data as { sval?: unknown } | null)?.sval ?? null);
}
/** กฎอัตโนมัติ → เด้งบนจอทีวี (ทีวีเห็นในรอบดึงข้อมูลถัดไป ~1 นาที) · อ่านล่าสุดก่อนเขียน กันทับประกาศที่เพิ่งแก้ */
export async function pushTvFlowAlert(admin: Admin, alert: TvFlowAlert): Promise<boolean> {
  try {
    const live = await loadTvLive(admin);
    const now = Date.now();
    live.flow = [...(live.flow ?? []).filter((a) => now - Date.parse(a.at) < TV_FLOW_FRESH_MS), alert].slice(-TV_FLOW_MAX);
    await saveTvLive(admin, live);
    return true;
  } catch (e) { console.error("[tv] flow alert", e); return false; }
}

export async function saveTvLive(admin: Admin, live: TvLive) {
  const { error } = await admin.from("china_app_settings").upsert({ skey: TV_LIVE_KEY, sval: live, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกไม่สำเร็จ กรุณาลองใหม่");
  clearTvFeedCache();
}
/** ห้องคำสั่งสด (Realtime public · ชื่อลับ = ได้จาก service key · ส่งให้เฉพาะทีวีที่มีโทเคน/แอดมิน) */
export function tvChannelTopic(): string | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return key ? `tv-cmd-${createHash("sha256").update(`tvcmd|${key}`).digest("hex").slice(0, 32)}` : null;
}
export type TvCommand = ({ type: "refresh" } | { type: "sound"; kind: string; dept: string | null; device: string | null } | { type: "guide"; device: string | null; seconds: number }) & { id?: string };
/** ส่งคำสั่งถึงทีวีทุกเครื่องที่เปิดอยู่ (ไม่มีใครฟัง = ไม่ error · ทีวีมีทางสำรองจากรอบดึงข้อมูลปกติ) */
export async function sendTvCommand(cmd: TvCommand) {
  const topic = tvChannelTopic();
  if (!topic) return { ok: false as const, error: "ยังไม่ได้ตั้งค่า Supabase" };
  return realtimeBroadcast([{ topic, event: "cmd", payload: { ...cmd, id: cmd.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } }]);
}

/** ยอดวันนี้ (เวลาไทย) สำหรับกล่องเป้า — นับเฉพาะที่มีกล่องใช้ */
export async function loadTodayCounts(admin: Admin, sources: Set<TvGoalSource>): Promise<TvTodayCounts> {
  const b = new Date(Date.now() + 7 * 3600_000);
  const start = new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate()) - 7 * 3600_000).toISOString();
  const sum = (rows: Record<string, unknown>[] | null, f: (r: Record<string, unknown>) => unknown) => (rows ?? []).reduce((s, r) => s + (Number(f(r)) || 0), 0);
  const out: TvTodayCounts = {};
  // แต่ละยอดเก็บ 2 แบบ: <src> = ผลรวมชิ้น · <src>_docs = จำนวนใบ (กล่องเลือกนับแบบไหนก็ได้)
  const put = (src: TvGoalSource, rows: Record<string, unknown>[] | null, f: (r: Record<string, unknown>) => unknown) => {
    out[src] = sum(rows, f);
    out[`${src}_docs`] = (rows ?? []).length;
  };
  await Promise.all([...sources].map(async (src) => {
    if (src === "mo_finished") {
      const { data } = await admin.from("manufacturing_orders").select("good_qty, qty").gte("finished_received_at", start).limit(5000);
      put(src, data as Record<string, unknown>[] | null, (r) => r.good_qty ?? r.qty);
    } else if (src === "mo_cut") {
      const { data } = await admin.from("manufacturing_orders").select("cut_qty").gte("cut_done_at", start).limit(5000);
      put(src, data as Record<string, unknown>[] | null, (r) => r.cut_qty);
    } else if (src === "mo_new") {
      const { data } = await admin.from("manufacturing_orders").select("qty").gte("created_at", start).eq("is_active", true).limit(5000);
      put(src, data as Record<string, unknown>[] | null, (r) => r.qty);
    } else if (src === "qc_in") {
      const { data } = await admin.from("qc_warehouse_items").select("qty").gte("created_at", start).limit(5000);
      put(src, data as Record<string, unknown>[] | null, (r) => r.qty);
    }
  }));
  return out;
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
    // สกรีนเซฟเวอร์ = เงียบตอนมีคนใช้เครื่อง (ปกติ) → ไม่แจ้งว่าหลุด
    if (isScreensaverAgent(d.last_agent)) continue;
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

// ── ตัวติดตั้งสกรีนเซฟเวอร์รุ่นล่าสุด (หน้า /admin/tv โชว์ปุ่มโหลด + ชิป "มีรุ่นใหม่") ──
const IMG_WORKER = (process.env.IMG_WORKER_URL ?? "https://erp-img.weerapeace.workers.dev").trim().replace(/\/+$/, "");
let ssCache: { at: number; v: ScreensaverRelease | null } | null = null;
/** อ่าน latest.yml จาก erp-img (เบราว์เซอร์อ่านตรงไม่ได้ ไม่มี CORS) · จำไว้ 10 นาที · ไม่ตอบใน 3 วิ/อ่านไม่ออก = null (หน้าเว็บยังใช้ได้) */
export async function loadScreensaverLatest(): Promise<ScreensaverRelease | null> {
  if (ssCache && Date.now() - ssCache.at < 10 * 60_000) return ssCache.v;
  try {
    const r = await fetch(`${IMG_WORKER}${SCREENSAVER_DL_PATH}latest.yml`, { cache: "no-store", signal: AbortSignal.timeout(3000) });
    const v = r.ok ? parseScreensaverLatest(await r.text(), IMG_WORKER) : null;
    ssCache = { at: Date.now(), v: v ?? ssCache?.v ?? null };
    return ssCache.v;
  } catch {
    return ssCache?.v ?? null;
  }
}
