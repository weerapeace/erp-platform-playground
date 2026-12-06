/**
 * 💬 แจ้ง Discord เมื่อ SAMPLE Image มีอัลบั้ม/รูปใหม่ — ฝั่งเซิร์ฟเวอร์ (ห้าม import จากหน้าจอ) · [CH-c1925f]
 *   ตัวตั้งเวลา /api/cron/sample-discord (ทุก 10 นาที) → runSampleDiscord · ปุ่ม "ทดสอบ" หน้า /admin/discord → sendSampleDiscordTest
 *   ส่งผ่านตัวส่ง Discord กลาง (lib/discord discordSend) · เคารพสวิตช์ Discord ทั้งระบบ (lib/email-report/channels)
 *   ของใหม่ = แถวรูปที่ "สร้าง" หลัง cursor (รูปที่แค่ย้ายอัลบั้ม/ลงซ้ำ ใช้แถวเดิม → ไม่นับ) + อัลบั้มที่สร้างหลัง cursor
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { DiscordError, discordReady, discordSend } from "@/lib/discord";
import { loadReportChannels } from "@/lib/email-report/channels";
import { discordQuietFor, logDiscordCardSent } from "@/lib/discord-events-server";
import { absoluteUrl } from "@/lib/app-url";
import { r2ImageUrl } from "@/lib/r2-image";
import { SAMPLE_ALBUM_MARK, albumFullName, albumPath, isDayAlbum, parseSampleMark } from "@/lib/sample-images";
import {
  SAMPLE_DISCORD_KEY, SAMPLE_DISCORD_MAX_ALBUMS, cleanSampleDiscordSettings, orderSampleNews, sampleAlbumMessage, sampleOverflowMessage,
  type SampleAlbumNews, type SampleDiscordSettings, type SampleNewPhoto,
} from "@/lib/sample-discord";

type Admin = ReturnType<typeof supabaseAdmin>;
type AlbumRow = { id: string; name: string; description: string | null; display_name: string | null; created_at: string; parent_sku_codes: unknown; sku_codes: unknown };
type Album = AlbumRow & { parent_id: string | null; brand_id: string | null };

/** เผื่อรูปที่กำลังบันทึกลงฐานข้อมูลอยู่ตอนตัวตั้งเวลาอ่าน (ยังไม่เห็น) → ให้รอบหน้าเก็บไป */
const SETTLE_MS = 30_000;
const PAGE_PATH = "/tasks/samples";
const albumHref = (id: string) => absoluteUrl(`${PAGE_PATH}?album=${encodeURIComponent(id)}`) ?? "";
const imageHref = (key: string) => absoluteUrl(r2ImageUrl(key, 800)) ?? "";
const codes = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x ?? "").trim()).filter(Boolean) : []);

export async function loadSampleDiscordSettings(admin: Admin): Promise<SampleDiscordSettings> {
  const { data } = await admin.from("china_app_settings").select("sval").eq("skey", SAMPLE_DISCORD_KEY).maybeSingle();
  return cleanSampleDiscordSettings((data as { sval?: unknown } | null)?.sval);
}

export async function saveSampleDiscordSettings(admin: Admin, s: SampleDiscordSettings): Promise<void> {
  const { error } = await admin.from("china_app_settings").upsert({ skey: SAMPLE_DISCORD_KEY, sval: s, updated_at: new Date().toISOString() }, { onConflict: "skey" });
  if (error) throw new Error("บันทึกค่าตั้งแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่");
}

/** อัลบั้ม SAMPLE ทั้งหมด (หลักร้อยแถว) + ชื่อแบรนด์ — ไว้ทำเส้นทางชื่ออัลบั้ม */
async function loadAlbumTree(admin: Admin): Promise<{ albums: Album[]; brands: Map<string, string> }> {
  const { data, error } = await admin.from("asset_collections")
    .select("id, name, description, display_name, created_at, parent_sku_codes, sku_codes")
    .like("description", `${SAMPLE_ALBUM_MARK}%`).limit(10000);
  if (error) throw new Error("โหลดอัลบั้ม SAMPLE ไม่สำเร็จ");
  const albums: Album[] = [];
  for (const r of (data ?? []) as AlbumRow[]) {
    const m = parseSampleMark(r.description);
    if (m) albums.push({ ...r, parent_id: m.parentId, brand_id: m.brandId });
  }
  const brandIds = [...new Set(albums.map((a) => a.brand_id).filter(Boolean))] as string[];
  const brands = new Map<string, string>();
  if (brandIds.length) {
    const { data: b } = await admin.from("brands").select("id, name").in("id", brandIds);
    for (const x of (b ?? []) as { id: string; name: string }[]) brands.set(x.id, x.name);
  }
  return { albums, brands };
}

function newsOf(tree: { albums: Album[]; brands: Map<string, string> }, albumId: string, photos: SampleNewPhoto[], isNew: boolean): SampleAlbumNews | null {
  const byId = new Map(tree.albums.map((a) => [a.id, a]));
  const a = byId.get(albumId);
  if (!a) return null;
  const brand = a.brand_id ? tree.brands.get(a.brand_id) ?? null : null;
  const path = albumPath(tree.albums, a.id).map((id, i) => {
    const x = byId.get(id)!;
    return i === 0 && isDayAlbum(x) ? albumFullName(x, x.brand_id ? tree.brands.get(x.brand_id) ?? null : null) : x.display_name?.trim() || x.name;
  });
  const products = [...new Set([...codes(a.parent_sku_codes), ...codes(a.sku_codes)])];
  return { album_id: a.id, path, brand, products, is_new_album: isNew, photos };
}

/** ของใหม่ระหว่าง (since, until] — รูปใหม่ในอัลบั้ม SAMPLE (ไม่อยู่ถังขยะ) + อัลบั้มที่เพิ่งสร้าง */
export async function collectSampleNews(admin: Admin, since: string, until: string): Promise<SampleAlbumNews[]> {
  const { data, error } = await admin.from("assets")
    .select("id, r2_key, created_at, uploaded_by, collection_id, status")
    .gt("created_at", since).lte("created_at", until).not("collection_id", "is", null)
    .order("created_at", { ascending: true }).limit(3000);
  if (error) throw new Error("โหลดรูปใหม่ไม่สำเร็จ");
  const tree = await loadAlbumTree(admin);
  const sampleIds = new Set(tree.albums.map((a) => a.id));
  const photosBy = new Map<string, SampleNewPhoto[]>();
  for (const r of (data ?? []) as { id: string; r2_key: string | null; created_at: string; uploaded_by: string | null; collection_id: string; status: string | null }[]) {
    if (!r.r2_key || r.status === "trashed" || !sampleIds.has(r.collection_id)) continue;
    const list = photosBy.get(r.collection_id) ?? [];
    list.push({ id: r.id, r2_key: r.r2_key, created_at: r.created_at, uploaded_by: r.uploaded_by });
    photosBy.set(r.collection_id, list);
  }
  const newAlbums = new Set(tree.albums.filter((a) => a.created_at > since && a.created_at <= until).map((a) => a.id));
  const out: SampleAlbumNews[] = [];
  for (const id of new Set([...photosBy.keys(), ...newAlbums])) {
    const n = newsOf(tree, id, photosBy.get(id) ?? [], newAlbums.has(id));
    if (n) out.push(n);
  }
  return orderSampleNews(out);
}

async function sendNews(channelId: string, news: SampleAlbumNews[], test = false): Promise<number> {
  const head = news.slice(0, SAMPLE_DISCORD_MAX_ALBUMS);
  let sent = 0;
  for (const n of head) {
    await discordSend(channelId, sampleAlbumMessage(n, { albumUrl: albumHref(n.album_id), imageUrl: imageHref, test }));
    sent++;
  }
  const rest = news.slice(SAMPLE_DISCORD_MAX_ALBUMS);
  if (rest.length) { await discordSend(channelId, sampleOverflowMessage(rest, absoluteUrl(PAGE_PATH) ?? "")); sent++; }
  return sent;
}

export type SampleDiscordRun = { ok: boolean; skipped: string | null; albums: number; photos: number; messages: number; error: string | null };

/** รอบของตัวตั้งเวลา — ส่งของใหม่ตั้งแต่รอบก่อน แล้วเลื่อน cursor (ส่งพลาด = จดข้อผิดพลาด ไม่ส่งซ้ำวนไม่จบ) */
export async function runSampleDiscord(admin: Admin): Promise<SampleDiscordRun> {
  const s = await loadSampleDiscordSettings(admin);
  const until = new Date(Date.now() - SETTLE_MS).toISOString();
  const skip = async (why: string, advance: boolean): Promise<SampleDiscordRun> => {
    if (advance && s.cursor !== until) await saveSampleDiscordSettings(admin, { ...s, cursor: until }).catch(() => {});
    return { ok: true, skipped: why, albums: 0, photos: 0, messages: 0, error: null };
  };
  if (!s.enabled || !s.channel_id) return skip("ปิดแจ้งเตือน SAMPLE Image ไว้", false);
  // ปิด Discord ทั้งระบบ / บอทยังไม่พร้อม = ไม่ส่ง และไม่เก็บค้าง (เปิดกลับมาจะไม่ถล่มห้องด้วยของเก่า)
  if (!(await loadReportChannels(admin)).discord) return skip("ปิด Discord ทั้งระบบอยู่", true);
  if (!discordReady().bot) return skip("ยังไม่ได้ตั้งบอท Discord", true);
  const since = s.cursor ?? until;
  if (since >= until) return skip("ยังไม่มีของใหม่", false);
  // ช่วงเวลาเงียบ (หน้าแจ้งเหตุการณ์ /admin/discord?tab=events) = ไม่เลื่อน cursor → รอบแรกหลังเงียบเก็บไปส่งรวม
  if (await discordQuietFor(admin, "sample_images")) return skip("ช่วงเวลาเงียบ — เก็บไว้ส่งตอนจบ", false);

  const news = await collectSampleNews(admin, since, until);
  if (!news.length) return { ok: true, skipped: null, albums: 0, photos: 0, messages: 0, error: null };   // ไม่มีของใหม่ = ไม่ต้องเขียนฐานข้อมูล (รอบหน้าค้นจาก cursor เดิม)
  const photos = news.reduce((t, n) => t + n.photos.length, 0);
  let messages = 0, error: string | null = null;
  try { messages = await sendNews(s.channel_id, news); }
  catch (e) { error = e instanceof DiscordError ? e.message : "ส่งเข้า Discord ไม่สำเร็จ"; console.error("[sample-discord]", e); }
  await saveSampleDiscordSettings(admin, { ...s, cursor: until, last: { at: new Date().toISOString(), albums: news.length, photos, error } });
  await logDiscordCardSent(admin, "sample_images", { channel_id: s.channel_id, channel_name: s.channel_name, count: news.length, error,
    summary: `SAMPLE Images ${news.length} อัลบั้ม · ${photos} รูป: ${news.slice(0, 3).map((n) => n.path.join(" › ")).join(", ")}${news.length > 3 ? ` +${news.length - 3}` : ""}` });
  return { ok: !error, skipped: null, albums: news.length, photos, messages, error };
}

/** ปุ่มทดสอบ: ส่งอัลบั้ม SAMPLE ล่าสุดที่มีรูป (สูงสุด 12 รูปล่าสุด) เข้าห้องที่ระบุ — ป้าย "ทดสอบ" · ไม่เลื่อน cursor */
export async function sendSampleDiscordTest(admin: Admin, channelId: string): Promise<{ album: string }> {
  const tree = await loadAlbumTree(admin);
  const sampleIds = new Set(tree.albums.map((a) => a.id));
  // รูปที่ลงจากหน้า SAMPLE = source "sample" → เอาแถวล่าสุดที่ยังอยู่ในอัลบั้ม SAMPLE
  const { data: recent } = await admin.from("assets").select("collection_id").eq("source", "sample").or("status.is.null,status.neq.trashed")
    .not("collection_id", "is", null).order("created_at", { ascending: false }).limit(200);
  const latest = ((recent ?? []) as { collection_id: string }[]).find((r) => sampleIds.has(r.collection_id)) ?? null;
  if (!latest) throw new Error("ยังไม่มีรูปใน SAMPLE Image ให้ส่งทดสอบ");
  const { data: rows } = await admin.from("assets").select("id, r2_key, created_at, uploaded_by").eq("collection_id", latest.collection_id).or("status.is.null,status.neq.trashed").order("created_at", { ascending: false }).limit(12);
  const photos = ((rows ?? []) as { id: string; r2_key: string | null; created_at: string; uploaded_by: string | null }[])
    .filter((r) => r.r2_key).map((r) => ({ id: r.id, r2_key: r.r2_key!, created_at: r.created_at, uploaded_by: r.uploaded_by }));
  const n = newsOf(tree, latest.collection_id, photos, false);
  if (!n) throw new Error("ยังไม่มีรูปใน SAMPLE Image ให้ส่งทดสอบ");
  await sendNews(channelId, [n], true);
  return { album: n.path.join(" › ") };
}
