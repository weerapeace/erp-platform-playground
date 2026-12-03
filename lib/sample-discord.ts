/**
 * 💬 แจ้ง Discord เมื่อ SAMPLE Image มีอัลบั้ม/รูปใหม่ — ตรรกะล้วน (ไม่มี "use client" · เทสต์ import ได้)
 *   [CH-c1925f] เจ้าของเลือก 2026-12-03: ห้อง #workinmeow · ไม่แท็กใคร · รวบทุก 10 นาที
 *   ข้อ 1 รวม 1 ข้อความต่ออัลบั้ม + กริด 4 รูป + "และอีก N รูป" · ข้อ 2 ชื่ออัลบั้มกดแล้วเปิดใน ERP
 *   ข้อ 3 บอกแบรนด์ · คนที่ลง · สินค้าที่เชื่อม · ข้อ 4 ไม่แจ้งรูปที่แค่ย้ายอัลบั้ม/ลงซ้ำ (นับจากแถวรูปที่ "เพิ่งสร้าง" เท่านั้น)
 * ค่าตั้งเก็บใน china_app_settings skey = SAMPLE_DISCORD_KEY · ตัวส่งจริง = lib/sample-discord-server (ตัวตั้งเวลา /api/cron/sample-discord)
 * เทสต์: lib/__tests__/sample-discord.test.ts
 */

export const SAMPLE_DISCORD_KEY = "sample_discord_alert";
/** ข้อความสูงสุดต่อรอบ (เกินนี้ = รวมเป็นข้อความสรุปข้อความเดียว) */
export const SAMPLE_DISCORD_MAX_ALBUMS = 8;
/** รูปในกริดต่อข้อความ (Discord โชว์เป็นกริดได้สูงสุด 4 รูป เมื่อการ์ดใช้ลิงก์เดียวกัน) */
export const SAMPLE_DISCORD_GRID = 4;

export type SampleDiscordLast = { at: string; albums: number; photos: number; error: string | null };
export type SampleDiscordSettings = {
  enabled: boolean;
  channel_id: string | null;
  channel_name: string | null;
  /** ส่งถึงเวลานี้แล้ว (รอบหน้าเอาเฉพาะของที่สร้างหลังจากนี้) */
  cursor: string | null;
  last: SampleDiscordLast | null;
  updated_at: string | null;
  updated_by: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const SNOWFLAKE = /^\d{15,25}$/;

export function cleanSampleDiscordSettings(v: unknown): SampleDiscordSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const ch = str(o.channel_id);
  const l = (o.last && typeof o.last === "object" ? o.last : null) as Record<string, unknown> | null;
  return {
    enabled: o.enabled === true && !!ch && SNOWFLAKE.test(ch),
    channel_id: ch && SNOWFLAKE.test(ch) ? ch : null,
    channel_name: str(o.channel_name)?.slice(0, 100) ?? null,
    cursor: str(o.cursor),
    last: l && str(l.at) ? { at: str(l.at)!, albums: Number(l.albums) || 0, photos: Number(l.photos) || 0, error: str(l.error) } : null,
    updated_at: str(o.updated_at),
    updated_by: str(o.updated_by),
  };
}

export type SampleNewPhoto = { id: string; r2_key: string; created_at: string; uploaded_by: string | null };
/** อัลบั้มที่มีของใหม่ในรอบนี้ (path = ชื่อจากชั้นบนสุดถึงอัลบั้มนี้) */
export type SampleAlbumNews = {
  album_id: string;
  path: string[];
  brand: string | null;
  products: string[];
  /** อัลบั้มนี้เพิ่งสร้างในรอบนี้ */
  is_new_album: boolean;
  photos: SampleNewPhoto[];
};

const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))];
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** หัวข้อเล็กบนการ์ด เช่น "SAMPLE Image · อัลบั้มใหม่ · รูปใหม่ 12 รูป" */
export function sampleNewsHeadline(n: Pick<SampleAlbumNews, "is_new_album" | "photos">, test = false): string {
  const bits = ["SAMPLE Image"];
  if (n.is_new_album) bits.push("อัลบั้มใหม่");
  if (n.photos.length) bits.push(`รูปใหม่ ${n.photos.length} รูป`);
  return `${test ? "🧪 ทดสอบ · " : ""}${bits.join(" · ")}`;
}

/**
 * ข้อความ Discord 1 ข้อความต่อ 1 อัลบั้ม — การ์ดแรกมีหัวข้อ/รายละเอียด/รูปแรก · การ์ดถัดไปมีแต่รูป (ลิงก์เดียวกัน → Discord รวมเป็นกริด)
 * imageUrl / albumUrl = ตัวแปลงเป็นลิงก์เต็ม (ฝั่งเซิร์ฟเวอร์ใส่ lib/app-url ให้)
 */
export function sampleAlbumMessage(n: SampleAlbumNews, opts: { albumUrl: string; imageUrl: (key: string) => string; test?: boolean }) {
  const photos = [...n.photos].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const grid = photos.slice(0, SAMPLE_DISCORD_GRID);
  const people = uniq(photos.map((p) => p.uploaded_by));
  const lines = [
    [n.brand ? `แบรนด์ ${n.brand}` : "ยังไม่ระบุแบรนด์", people.length ? `ลงโดย ${people.slice(0, 3).join(", ")}${people.length > 3 ? ` และอีก ${people.length - 3} คน` : ""}` : null].filter(Boolean).join(" · "),
    n.products.length ? `สินค้า ${n.products.slice(0, 6).join(", ")}${n.products.length > 6 ? ` +${n.products.length - 6}` : ""}` : null,
    !photos.length ? "ยังไม่มีรูป" : photos.length > grid.length ? `และอีก ${photos.length - grid.length} รูป — กดชื่ออัลบั้มเพื่อดูทั้งหมด` : null,
  ].filter(Boolean) as string[];
  const latest = photos.length ? photos[photos.length - 1].created_at : null;
  const first: Record<string, unknown> = {
    author: { name: sampleNewsHeadline(n, opts.test) },
    title: cut(n.path.join(" › ") || "อัลบั้ม SAMPLE", 256),
    url: opts.albumUrl,
    description: cut(lines.join("\n"), 2000),
    color: n.is_new_album && !photos.length ? 0x23a55a : 0x5865f2,
    ...(latest ? { timestamp: latest } : {}),
    ...(grid[0] ? { image: { url: opts.imageUrl(grid[0].r2_key) } } : {}),
  };
  const rest = grid.slice(1).map((p) => ({ url: opts.albumUrl, image: { url: opts.imageUrl(p.r2_key) } }));
  return { embeds: [first, ...rest], allowed_mentions: { parse: [] as string[] } };
}

/** อัลบั้มเกินโควตาต่อรอบ → ข้อความสรุปข้อความเดียว */
export function sampleOverflowMessage(rest: SampleAlbumNews[], pageUrl: string) {
  const photos = rest.reduce((s, n) => s + n.photos.length, 0);
  const names = rest.slice(0, 10).map((n) => `• ${cut(n.path.join(" › "), 80)}${n.photos.length ? ` (${n.photos.length} รูป)` : " (อัลบั้มใหม่)"}`);
  return {
    embeds: [{
      author: { name: "SAMPLE Image" },
      title: `และอีก ${rest.length} อัลบั้ม${photos ? ` · ${photos} รูป` : ""}`,
      url: pageUrl,
      description: cut([...names, rest.length > 10 ? `…อีก ${rest.length - 10} อัลบั้ม` : ""].filter(Boolean).join("\n"), 2000),
      color: 0x5865f2,
    }],
    allowed_mentions: { parse: [] as string[] },
  };
}

/** เรียงอัลบั้มที่จะแจ้ง: รูปมากก่อน แล้วอัลบั้มใหม่ */
export function orderSampleNews(list: SampleAlbumNews[]): SampleAlbumNews[] {
  return [...list].sort((a, b) => b.photos.length - a.photos.length || Number(b.is_new_album) - Number(a.is_new_album) || a.path.join().localeCompare(b.path.join()));
}
