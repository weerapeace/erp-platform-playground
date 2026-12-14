/**
 * 💬 แจ้ง Discord เมื่อ Parent SKU ในงานมีรูปแล้ว — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากหน้าจอ)
 *   ตัวตั้งเวลา /api/cron/parent-photo-discord (ทุก 10 นาที) → runParentPhotoDiscord · ปุ่ม "ทดสอบ" หน้า /admin/discord → sendParentPhotoTest
 *   รูปใหม่ = แถวรูปที่ "สร้าง" หลัง cursor จาก 2 ที่เดียวกับปุ่ม "ดูรูป" ของงาน (lib/task-images-server):
 *     แกลเลอรีสินค้า (erp_playground_attachments) + รูปที่ผูกจากคลัง (asset_usages module parent_sku / product_sku) — รูปรายละเอียดไม่นับ
 *   งานของรูป = งานที่ยังไม่ปิดซึ่งผูก Parent นั้น (Parent หลัก / Parent ที่ผูกเพิ่ม / SKU ที่ผูกงาน) — รายชื่อ Parent ของงานใช้ loadReadinessParents
 *   ความพร้อม = lib/task-readiness ตัวเดียวกับการ์ดงาน · ข้อ "รายละเอียดสินค้า" ผ่านแล้ว = ไม่แจ้ง (ข้อ 4)
 *   ส่งผ่านตัวส่ง Discord กลาง (lib/discord) · เคารพสวิตช์ Discord ทั้งระบบ
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { DiscordError, discordReady, discordSend } from "@/lib/discord";
import { loadReportChannels } from "@/lib/email-report/channels";
import { discordQuietFor, logDiscordCardSent } from "@/lib/discord-events-server";
import { absoluteUrl } from "@/lib/app-url";
import { r2ImageUrl } from "@/lib/r2-image";
import { loadReadinessParents, loadReadinessRules } from "@/lib/task-readiness-server";
import { readinessKeysFor, readinessOff, taskReadiness } from "@/lib/task-readiness";
import {
  PARENT_PHOTO_DISCORD_KEY, PARENT_PHOTO_MAX_MESSAGES, cleanParentPhotoSettings, groupPhotosByTask, orderParentPhotoNews, parentPhotoMessage,
  parentPhotoOverflowMessage, type NewProductPhoto, type ParentPhotoNews, type ParentPhotoSettings,
} from "@/lib/parent-photo-discord";

type Admin = ReturnType<typeof supabaseAdmin>;
/** เผื่อรูปที่กำลังบันทึกอยู่ตอนตัวตั้งเวลาอ่าน → ให้รอบหน้าเก็บไป */
const SETTLE_MS = 30_000;
const MAX_TASKS = 30;   // งานต่อรอบที่เช็กความพร้อม (กันรอบเดียวหนักเกิน)
const CHUNK = 150;
const isImage = (t: string | null | undefined) => !t || t.startsWith("image/");
const taskHref = (id: string) => absoluteUrl(`/tasks?task=${encodeURIComponent(id)}`) ?? "";
const productHref = (id: string) => absoluteUrl(`/master/parent-skus?open=${encodeURIComponent(id)}`) ?? "";
const imageHref = (key: string) => absoluteUrl(r2ImageUrl(key, 800)) ?? "";
const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / CHUNK) }, (_, i) => xs.slice(i * CHUNK, i * CHUNK + CHUNK));

export async function loadParentPhotoSettings(admin: Admin): Promise<ParentPhotoSettings> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", PARENT_PHOTO_DISCORD_KEY).maybeSingle();
  return cleanParentPhotoSettings((data as { sval?: unknown } | null)?.sval);
}
export async function saveParentPhotoSettings(admin: Admin, s: ParentPhotoSettings): Promise<void> {
  const { error } = await admin.from("china_app_settings").upsert({ skey: PARENT_PHOTO_DISCORD_KEY, sval: s, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกค่าตั้งแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่");
}

/** รูปสินค้าที่เพิ่มระหว่าง (since, until] → ผูกกับ Parent (รูป SKU = Parent ของ SKU นั้น) · รูปเดียวกันนับครั้งเดียว */
async function newPhotos(admin: Admin, since: string, until: string): Promise<NewProductPhoto[]> {
  const [gRes, uRes] = await Promise.all([
    admin.from("erp_playground_attachments").select("entity_type, entity_id, file_path, content_type, uploaded_by, created_at")
      .in("entity_type", ["parent_skus_v2", "skus_v2"]).gt("created_at", since).lte("created_at", until).order("created_at", { ascending: true }).limit(3000),
    admin.from("asset_usages").select("module, record_id, asset_id, created_at")
      .in("module", ["parent_sku", "product_sku"]).gt("created_at", since).lte("created_at", until).order("created_at", { ascending: true }).limit(3000),
  ]);
  if (gRes.error || uRes.error) throw new Error("โหลดรูปสินค้าใหม่ไม่สำเร็จ");
  type Raw = { kind: "parent" | "sku"; id: string; key: string; created_at: string; uploaded_by: string | null };
  const raw: Raw[] = [];
  for (const r of (gRes.data ?? []) as { entity_type: string; entity_id: string; file_path: string | null; content_type: string | null; uploaded_by: string | null; created_at: string }[]) {
    if (r.file_path && isImage(r.content_type)) raw.push({ kind: r.entity_type === "skus_v2" ? "sku" : "parent", id: String(r.entity_id), key: r.file_path, created_at: r.created_at, uploaded_by: r.uploaded_by });
  }
  const uses = (uRes.data ?? []) as { module: string; record_id: string; asset_id: string; created_at: string }[];
  if (uses.length) {
    const byId = new Map<string, { r2_key: string | null; content_type: string | null; uploaded_by: string | null; status: string | null }>();
    for (const ids of chunks([...new Set(uses.map((u) => u.asset_id))])) {
      const { data } = await admin.from("assets").select("id, r2_key, content_type, uploaded_by, status").in("id", ids);
      for (const a of (data ?? []) as { id: string; r2_key: string | null; content_type: string | null; uploaded_by: string | null; status: string | null }[]) byId.set(a.id, a);
    }
    for (const u of uses) {
      const a = byId.get(u.asset_id);
      if (a?.r2_key && a.status === "active" && isImage(a.content_type)) raw.push({ kind: u.module === "product_sku" ? "sku" : "parent", id: String(u.record_id), key: a.r2_key, created_at: u.created_at, uploaded_by: a.uploaded_by });
    }
  }
  const skuIds = [...new Set(raw.filter((r) => r.kind === "sku").map((r) => r.id))];
  const skuParent = new Map<string, string>();
  for (const ids of chunks(skuIds)) {
    const { data } = await admin.from("skus_v2").select("id, parent_sku_id").in("id", ids);
    for (const s of (data ?? []) as { id: string; parent_sku_id: string | null }[]) if (s.parent_sku_id) skuParent.set(String(s.id), String(s.parent_sku_id));
  }
  const seen = new Set<string>();
  const out: NewProductPhoto[] = [];
  for (const r of raw) {
    const parent_id = r.kind === "sku" ? skuParent.get(r.id) : r.id;
    if (!parent_id || seen.has(r.key)) continue;
    seen.add(r.key);
    out.push({ key: r.key, created_at: r.created_at, uploaded_by: r.uploaded_by, parent_id, on: r.kind });
  }
  return out;
}

/** งานที่ยังไม่ปิดซึ่งผูก Parent เหล่านี้ (Parent หลัก / ผูกเพิ่ม / ผ่าน SKU ที่ผูกงาน) */
export async function openTasksFor(admin: Admin, parentIds: string[]) {
  const ids = new Set<string>();
  for (const part of chunks(parentIds)) {
    const [a, b, s] = await Promise.all([
      admin.from("erp_creative_tasks").select("id").eq("is_active", true).in("parent_sku_id", part),
      admin.from("erp_creative_task_parent_skus").select("task_id").in("parent_sku_id", part),
      admin.from("skus_v2").select("id").in("parent_sku_id", part).limit(3000),
    ]);
    for (const r of (a.data ?? []) as { id: string }[]) ids.add(r.id);
    for (const r of (b.data ?? []) as { task_id: string }[]) ids.add(r.task_id);
    for (const sk of chunks(((s.data ?? []) as { id: string }[]).map((x) => x.id))) {
      const { data } = await admin.from("erp_creative_task_skus").select("task_id").in("sku_id", sk);
      for (const r of (data ?? []) as { task_id: string }[]) ids.add(r.task_id);
    }
  }
  if (!ids.size) return [];
  const { data: term } = await admin.from("erp_creative_statuses").select("key").eq("is_terminal", true);
  const closed = new Set(((term ?? []) as { key: string }[]).map((x) => x.key));
  const out: { id: string; task_no: string | null; title: string | null; task_type: string | null; brand_id: string | null; status: string; updated_at: string }[] = [];
  for (const part of chunks([...ids])) {
    const { data } = await admin.from("erp_creative_tasks").select("id, task_no, title, task_type, brand_id, status, updated_at").eq("is_active", true).in("id", part);
    for (const t of (data ?? []) as typeof out) if (!closed.has(t.status)) out.push(t);
  }
  return out.sort((x, y) => y.updated_at.localeCompare(x.updated_at));
}

/** ของใหม่ระหว่าง (since, until] — 1 รายการต่อ 1 งาน · ignoreDescDone = ปุ่มทดสอบ (ส่งแม้รายละเอียดผ่านแล้ว) */
export async function collectParentPhotoNews(admin: Admin, since: string, until: string, opts: { ignoreDescDone?: boolean } = {}): Promise<ParentPhotoNews[]> {
  const photos = await newPhotos(admin, since, until);
  if (!photos.length) return [];
  const tasks = (await openTasksFor(admin, [...new Set(photos.map((p) => p.parent_id))])).slice(0, MAX_TASKS);
  if (!tasks.length) return [];
  const rules = await loadReadinessRules(admin);
  const brandIds = [...new Set(tasks.map((t) => t.brand_id).filter(Boolean))] as string[];
  const brands = new Map<string, string>();
  if (brandIds.length) {
    const { data } = await admin.from("brands").select("id, name").in("id", brandIds);
    for (const b of (data ?? []) as { id: string; name: string }[]) brands.set(b.id, b.name);
  }
  const out: ParentPhotoNews[] = [];
  for (const t of tasks) {
    try {
      const r = await loadReadinessParents(admin, t.id);
      if (!r.ok || !r.parents.length) continue;
      const mine = groupPhotosByTask(photos, new Map([[t.id, r.parents.map((p) => p.id)]])).get(t.id);
      if (!mine?.length) continue;
      const keys = readinessKeysFor(rules, t.task_type).filter((k) => k !== "platform");
      if (readinessOff(rules, t.task_type)) continue;   // งานอื่น ๆ ไม่เช็กความพร้อม
      const items = taskReadiness(r.parents, keys.includes("desc") ? keys : [...keys, "desc"], {});
      if (!opts.ignoreDescDone && items.find((i) => i.key === "desc")?.ok) continue;   // ข้อ 4: รายละเอียดผ่านแล้ว = ไม่แจ้ง
      const withPhoto = new Set(mine.map((p) => p.parent_id));
      out.push({
        task_id: t.id, task_no: t.task_no, title: t.title, brand: t.brand_id ? brands.get(t.brand_id) ?? null : null,
        parents: r.parents.filter((p) => withPhoto.has(p.id)).map((p) => ({ id: p.id, code: p.code, name: p.name ?? null })),
        photos: mine,
        missing: items.filter((i) => !i.ok && (keys as string[]).includes(i.key)).map((i) => i.label),
      });
    } catch (e) { console.error("[parent-photo-discord] task", t.id, e); }   // งานเดียวพังไม่ทำให้ทั้งรอบล้ม
  }
  return orderParentPhotoNews(out);
}

async function sendNews(channelId: string, news: ParentPhotoNews[], test = false): Promise<number> {
  let sent = 0;
  for (const n of news.slice(0, PARENT_PHOTO_MAX_MESSAGES)) {
    await discordSend(channelId, parentPhotoMessage(n, { taskUrl: taskHref(n.task_id), productUrl: n.parents[0] ? productHref(n.parents[0].id) : "", imageUrl: imageHref, test }));
    sent++;
  }
  const rest = news.slice(PARENT_PHOTO_MAX_MESSAGES);
  if (rest.length) { await discordSend(channelId, parentPhotoOverflowMessage(rest, absoluteUrl("/tasks") ?? "")); sent++; }
  return sent;
}

export type ParentPhotoRun = { ok: boolean; skipped: string | null; tasks: number; photos: number; messages: number; error: string | null };

/** รอบของตัวตั้งเวลา — ส่งรูปใหม่ตั้งแต่รอบก่อน แล้วเลื่อน cursor (ส่งพลาด = จดข้อผิดพลาด ไม่ส่งซ้ำวนไม่จบ) */
export async function runParentPhotoDiscord(admin: Admin): Promise<ParentPhotoRun> {
  const s = await loadParentPhotoSettings(admin);
  const until = new Date(Date.now() - SETTLE_MS).toISOString();
  const skip = async (why: string, advance: boolean): Promise<ParentPhotoRun> => {
    if (advance && s.cursor !== until) await saveParentPhotoSettings(admin, { ...s, cursor: until }).catch(() => {});
    return { ok: true, skipped: why, tasks: 0, photos: 0, messages: 0, error: null };
  };
  if (!s.enabled || !s.channel_id) return skip("ปิดแจ้งรูป Parent SKU ไว้", false);
  // ปิด Discord ทั้งระบบ / บอทยังไม่พร้อม = ไม่ส่ง และไม่เก็บค้าง (เปิดกลับมาจะไม่ถล่มห้องด้วยของเก่า)
  if (!(await loadReportChannels(admin)).discord) return skip("ปิด Discord ทั้งระบบอยู่", true);
  if (!discordReady().bot) return skip("ยังไม่ได้ตั้งบอท Discord", true);
  const since = s.cursor ?? until;
  if (since >= until) return skip("ยังไม่มีรูปใหม่", false);
  // ช่วงเวลาเงียบ (หน้าแจ้งเหตุการณ์ /admin/discord?tab=events) = ไม่เลื่อน cursor → รอบแรกหลังเงียบเก็บไปส่งรวม
  if (await discordQuietFor(admin, "parent_photo")) return skip("ช่วงเวลาเงียบ — เก็บไว้ส่งตอนจบ", false);

  const news = await collectParentPhotoNews(admin, since, until);
  if (!news.length) {
    if (s.cursor !== until) await saveParentPhotoSettings(admin, { ...s, cursor: until });   // เลื่อน cursor (รูปที่ไม่ตรงงานไหน ไม่ต้องดูซ้ำ)
    return { ok: true, skipped: null, tasks: 0, photos: 0, messages: 0, error: null };
  }
  const photos = news.reduce((t, n) => t + n.photos.length, 0);
  let messages = 0, error: string | null = null;
  try { messages = await sendNews(s.channel_id, news); }
  catch (e) { error = e instanceof DiscordError ? e.message : "ส่งเข้า Discord ไม่สำเร็จ"; console.error("[parent-photo-discord]", e); }
  await saveParentPhotoSettings(admin, { ...s, cursor: until, last: { at: new Date().toISOString(), tasks: news.length, photos, error } });
  await logDiscordCardSent(admin, "parent_photo", { channel_id: s.channel_id, channel_name: s.channel_name, count: news.length, error,
    summary: `รูปใหม่ ${photos} รูป · ${news.length} งาน: ${news.slice(0, 3).map((n) => n.parents.map((p) => p.code).join(", ")).join(" · ")}${news.length > 3 ? ` +${news.length - 3}` : ""}` });
  return { ok: !error, skipped: null, tasks: news.length, photos, messages, error };
}

/** ปุ่มทดสอบ: ส่งงานล่าสุดที่ Parent ได้รูปใหม่ใน 14 วัน (1 งาน · ป้าย "ทดสอบ" · ไม่เลื่อน cursor) */
export async function sendParentPhotoTest(admin: Admin, channelId: string): Promise<{ task: string }> {
  const until = new Date().toISOString();
  const since = new Date(Date.now() - 14 * 86400e3).toISOString();
  const news = await collectParentPhotoNews(admin, since, until, { ignoreDescDone: true });
  const n = [...news].sort((a, b) => Math.max(...b.photos.map((p) => Date.parse(p.created_at))) - Math.max(...a.photos.map((p) => Date.parse(p.created_at))))[0];
  if (!n) throw new Error("14 วันที่ผ่านมายังไม่มีงานที่ Parent ได้รูปใหม่ ให้ส่งทดสอบ");
  await sendNews(channelId, [n], true);
  return { task: [n.task_no, n.parents.map((p) => p.code).join(", ")].filter(Boolean).join(" · ") };
}
