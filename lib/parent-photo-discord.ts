/**
 * 💬 แจ้ง Discord เมื่อ Parent SKU ในงานมีรูปแล้ว (ไปทำรายละเอียดสินค้าต่อ) — ตรรกะล้วน (ไม่มี "use client" · เทสต์ import ได้)
 *   เจ้าของเลือก 2026-12-04: ทุกครั้งที่เพิ่มรูป (รวบทุก 10 นาที) · ห้อง #workinmeow · ไม่แท็ก
 *   ข้อ 1 กริด 4 รูป + "และอีก N รูป" · ข้อ 2 ปุ่ม "ทำรายละเอียด" (หน้าสินค้า) + "เปิดงาน"
 *   ข้อ 3 บอกว่างานยังขาดอะไร (ตัวเช็กความพร้อมเดียวกับการ์ดงาน) · ข้อ 4 งานที่รายละเอียดผ่านแล้ว = ไม่แจ้ง
 * ค่าตั้งเก็บใน china_app_settings skey = PARENT_PHOTO_DISCORD_KEY · ตัวส่งจริง = lib/parent-photo-discord-server (ตัวตั้งเวลา /api/cron/parent-photo-discord)
 * เทสต์: lib/__tests__/parent-photo-discord.test.ts
 */

export const PARENT_PHOTO_DISCORD_KEY = "parent_photo_discord_alert";
/** ข้อความสูงสุดต่อรอบ (เกินนี้ = รวมเป็นข้อความสรุปข้อความเดียว) */
export const PARENT_PHOTO_MAX_MESSAGES = 8;
/** รูปในกริดต่อข้อความ (Discord รวมเป็นกริดได้สูงสุด 4 รูป เมื่อการ์ดใช้ลิงก์เดียวกัน) */
export const PARENT_PHOTO_GRID = 4;

export type ParentPhotoLast = { at: string; tasks: number; photos: number; error: string | null };
export type ParentPhotoSettings = {
  enabled: boolean;
  channel_id: string | null;
  channel_name: string | null;
  /** ส่งถึงเวลานี้แล้ว (รอบหน้าเอาเฉพาะรูปที่เพิ่มหลังจากนี้) */
  cursor: string | null;
  last: ParentPhotoLast | null;
  updated_at: string | null;
  updated_by: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const SNOWFLAKE = /^\d{15,25}$/;

export function cleanParentPhotoSettings(v: unknown): ParentPhotoSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const ch = str(o.channel_id);
  const l = (o.last && typeof o.last === "object" ? o.last : null) as Record<string, unknown> | null;
  return {
    enabled: o.enabled === true && !!ch && SNOWFLAKE.test(ch),
    channel_id: ch && SNOWFLAKE.test(ch) ? ch : null,
    channel_name: str(o.channel_name)?.slice(0, 100) ?? null,
    cursor: str(o.cursor),
    last: l && str(l.at) ? { at: str(l.at)!, tasks: Number(l.tasks) || 0, photos: Number(l.photos) || 0, error: str(l.error) } : null,
    updated_at: str(o.updated_at),
    updated_by: str(o.updated_by),
  };
}

/** รูปใหม่ 1 รูป: on = "parent" (รูปของ Parent) / "sku" (รูปของ SKU ลูก) */
export type NewProductPhoto = { key: string; created_at: string; uploaded_by: string | null; parent_id: string; on: "parent" | "sku" };
/** งาน 1 งานที่ Parent มีรูปใหม่ในรอบนี้ */
export type ParentPhotoNews = {
  task_id: string;
  task_no: string | null;
  title: string | null;
  brand: string | null;
  /** Parent ของงานที่มีรูปใหม่ (รหัส + ชื่อ) — ตัวแรก = ปุ่ม "ทำรายละเอียด" */
  parents: { id: string; code: string; name: string | null }[];
  photos: NewProductPhoto[];
  /** ชื่อข้อเช็กความพร้อมที่ยังไม่ผ่าน (เช่น "รายละเอียดสินค้า", "ขนาด / น้ำหนัก") */
  missing: string[];
};

const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.map((x) => (x ?? "").trim()).filter(Boolean))];
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** จับรูปใหม่ใส่งาน: รูปของ Parent ไหน → งานที่ผูก Parent นั้น (งานเดียวผูกหลาย Parent ได้ · Parent เดียวอยู่หลายงานได้) */
export function groupPhotosByTask(photos: NewProductPhoto[], taskParents: Map<string, string[]>): Map<string, NewProductPhoto[]> {
  const out = new Map<string, NewProductPhoto[]>();
  for (const [taskId, parentIds] of taskParents) {
    const set = new Set(parentIds);
    const mine = photos.filter((p) => set.has(p.parent_id));
    if (mine.length) out.set(taskId, mine);
  }
  return out;
}

/** หัวข้อเล็กบนการ์ด เช่น "รูปสินค้าใหม่ 6 รูป (Parent 2 · SKU 4) · อัปโดย Patty" */
export function parentPhotoHeadline(n: Pick<ParentPhotoNews, "photos" | "brand">, test = false): string {
  const p = n.photos.filter((x) => x.on === "parent").length;
  const s = n.photos.length - p;
  const split = p && s ? ` (Parent ${p} · SKU ${s})` : s ? " (รูป SKU)" : "";
  const people = uniq(n.photos.map((x) => x.uploaded_by));
  const by = people.length ? ` · อัปโดย ${people.slice(0, 2).join(", ")}${people.length > 2 ? ` +${people.length - 2}` : ""}` : "";
  return cut(`${test ? "🧪 ทดสอบ · " : ""}${n.brand ? `${n.brand} · ` : ""}รูปสินค้าใหม่ ${n.photos.length} รูป${split}${by}`, 256);
}

/**
 * ข้อความ Discord 1 ข้อความต่อ 1 งาน — การ์ดแรกมีหัวข้อ/รายละเอียด/รูปแรก · การ์ดถัดไปมีแต่รูป (ลิงก์เดียวกัน → กริด)
 * ปุ่มลิงก์: "ทำรายละเอียด" (หน้า Parent SKU) + "เปิดงาน" · ลิงก์เต็มทำฝั่งเซิร์ฟเวอร์ (lib/app-url)
 */
export function parentPhotoMessage(n: ParentPhotoNews, opts: { taskUrl: string; productUrl: string; imageUrl: (key: string) => string; test?: boolean }) {
  const photos = [...n.photos].sort((a, b) => Number(b.on === "parent") - Number(a.on === "parent") || a.created_at.localeCompare(b.created_at));
  const grid = photos.slice(0, PARENT_PHOTO_GRID);
  const codes = n.parents.map((p) => p.code);
  const title = `${codes.slice(0, 3).join(", ")}${codes.length > 3 ? ` +${codes.length - 3}` : ""} มีรูปแล้ว พร้อมทำรายละเอียดสินค้า`;
  const lines = [
    [n.task_no ? `งาน ${n.task_no}` : null, n.title && !codes.includes(n.title) ? n.title : null].filter(Boolean).join(" · ") || null,
    n.missing.length ? `ยังขาด: ${n.missing.slice(0, 6).join(" · ")}${n.missing.length > 6 ? ` +${n.missing.length - 6}` : ""}` : "ความพร้อมข้ออื่นผ่านหมดแล้ว",
    photos.length > grid.length ? `และอีก ${photos.length - grid.length} รูป — กด "ทำรายละเอียด" เพื่อดูทั้งหมด` : null,
  ].filter(Boolean) as string[];
  const latest = photos.length ? photos.reduce((m, p) => (p.created_at > m ? p.created_at : m), photos[0].created_at) : null;
  const first: Record<string, unknown> = {
    author: { name: parentPhotoHeadline(n, opts.test) },
    title: cut(title, 256),
    url: opts.productUrl,
    description: cut(lines.join("\n"), 2000),
    color: 0x5865f2,
    ...(latest ? { timestamp: latest } : {}),
    ...(grid[0] ? { image: { url: opts.imageUrl(grid[0].key) } } : {}),
  };
  const rest = grid.slice(1).map((p) => ({ url: opts.productUrl, image: { url: opts.imageUrl(p.key) } }));
  const buttons = [
    opts.productUrl ? { type: 2, style: 5, label: "ทำรายละเอียด", url: opts.productUrl } : null,
    opts.taskUrl ? { type: 2, style: 5, label: "เปิดงาน", url: opts.taskUrl } : null,
  ].filter(Boolean);
  return {
    embeds: [first, ...rest],
    ...(buttons.length ? { components: [{ type: 1, components: buttons }] } : {}),
    allowed_mentions: { parse: [] as string[] },
  };
}

/** งานเกินโควตาต่อรอบ → ข้อความสรุปข้อความเดียว */
export function parentPhotoOverflowMessage(rest: ParentPhotoNews[], pageUrl: string) {
  const photos = rest.reduce((s, n) => s + n.photos.length, 0);
  const names = rest.slice(0, 10).map((n) => `• ${cut([n.task_no, n.parents.map((p) => p.code).join(", ")].filter(Boolean).join(" · "), 90)} (${n.photos.length} รูป)`);
  return {
    embeds: [{
      author: { name: "รูปสินค้าใหม่ในงาน" },
      title: `และอีก ${rest.length} งาน · ${photos} รูป`,
      url: pageUrl,
      description: cut([...names, rest.length > 10 ? `…อีก ${rest.length - 10} งาน` : ""].filter(Boolean).join("\n"), 2000),
      color: 0x5865f2,
    }],
    allowed_mentions: { parse: [] as string[] },
  };
}

/** เรียงงานที่จะแจ้ง: รูปมากก่อน แล้วเลขงาน */
export function orderParentPhotoNews(list: ParentPhotoNews[]): ParentPhotoNews[] {
  return [...list].sort((a, b) => b.photos.length - a.photos.length || String(a.task_no ?? "").localeCompare(String(b.task_no ?? "")));
}
