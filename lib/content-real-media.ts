// ============================================================
// รูป/วิดีโอจริงที่จะโพสต์ ในป๊อปสร้างคอนเทนต์ + เพิ่มแผน (ของกลาง · pure) — เจ้าของเลือก 2027-01-02
//   เก็บเป็นไฟล์แนบของโพสต์ (erp_creative_attachments ตัวเดียวกับแท็บ "งานจริงที่ใช้ลง") · ลำดับ = platform_images._order · ตัวแรก = ปก
//   แต่งรูปแล้ว = ไฟล์ JPEG ใหม่ในช่องเดิม · รูปก่อนแต่งจำไว้ที่ url ของไฟล์แนบ "orig:<ไฟล์>" → กลับเป็นรูปเดิมได้แม้บันทึกไปแล้ว
// หน้าจอ: app/tasks/content/real-media-box · บันทึก: app/tasks/content/save-real-media
// ============================================================
import { IG_FEED_RANGE } from "@/lib/social-publish/fit";

export const MAX_REAL_MEDIA = 20;
/** สูงสุดกี่ไฟล์ต่อโพสต์ (ตามที่แพลตฟอร์มรับ) — ไม่อยู่ในนี้ = ไม่เช็กจำนวน */
export const PLATFORM_MAX_MEDIA: Record<string, number> = { instagram: 10, facebook: 10, tiktok: 35 };
const ORIG = "orig:";

/** key = ไฟล์ในระบบ หรือ drive:<id> · attId = บันทึกในโพสต์แล้ว · orig = รูปก่อนแต่ง */
export type RealMedia = {
  key: string; kind: "image" | "video";
  file_name?: string | null; content_type?: string | null; size_bytes?: number | null;
  attId?: string; orig?: RealMedia;
};
export type MediaAttachment = { id: string; kind: string; r2_key: string | null; url: string | null; file_name: string | null; content_type: string | null; size_bytes: number | null };
type LibraryFile = { r2_key: string; asset_type?: string | null; file_name: string; content_type: string | null; size_bytes: number | null };

export const mediaFromLibrary = (a: LibraryFile): RealMedia => ({
  key: a.r2_key, kind: a.asset_type === "video" || (a.content_type ?? "").startsWith("video/") ? "video" : "image",
  file_name: a.file_name, content_type: a.content_type, size_bytes: a.size_bytes,
});

/** ไฟล์แนบของโพสต์ → รูปจริง เรียงตามลำดับที่ตั้งไว้ (ลิงก์/path ไม่เอา) */
export function mediaFromAttachments(atts: MediaAttachment[], order: string[] = []): RealMedia[] {
  const out: RealMedia[] = [];
  for (const a of atts) {
    if (a.kind !== "image" && a.kind !== "video") continue;
    const url = a.url ?? "";
    const key = a.r2_key || (url.startsWith("drive:") ? url : "");
    if (!key || out.some((m) => m.key === key)) continue;
    out.push({ key, kind: a.kind, file_name: a.file_name, content_type: a.content_type, size_bytes: a.size_bytes, attId: a.id,
      ...(url.startsWith(ORIG) ? { orig: { key: url.slice(ORIG.length), kind: "image" as const } } : {}) });
  }
  const at = (m: RealMedia) => { const i = order.indexOf(m.key); return i < 0 ? 1e9 : i; };
  return order.length ? out.sort((a, b) => at(a) - at(b)) : out;
}

/** ตัวที่ส่งไปแนบกับโพสต์ */
export const attachmentBody = (m: RealMedia) => ({
  kind: m.kind, file_name: m.file_name ?? null, content_type: m.content_type ?? null, size_bytes: m.size_bytes ?? null,
  ...(m.key.startsWith("drive:") ? { url: m.key } : { r2_key: m.key, ...(m.orig ? { url: `${ORIG}${m.orig.key}` } : {}) }),
});

/** เพิ่มต่อท้าย — ซ้ำ/เกินเพดาน = ข้าม */
export function addMedia(cur: RealMedia[], items: RealMedia[], max = MAX_REAL_MEDIA): { next: RealMedia[]; added: number; skipped: number } {
  const next = [...cur];
  for (const m of items) if (next.length < max && !next.some((x) => x.key === m.key)) next.push(m);
  return { next, added: next.length - cur.length, skipped: items.length - (next.length - cur.length) };
}

/** รูปที่แต่งแล้วแทนช่องเดิม · แต่งซ้ำกี่รอบก็ยังจำรูปแรกสุด */
export const applyEdit = (cur: RealMedia[], key: string, edited: RealMedia): RealMedia[] =>
  cur.map((m) => (m.key === key ? { ...edited, attId: undefined, orig: m.orig ?? m } : m));
export const revertEdit = (cur: RealMedia[], key: string): RealMedia[] => {
  const o = cur.find((m) => m.key === key)?.orig;
  return !o || cur.some((m) => m.key === o.key) ? cur : cur.map((m) => (m.key === key ? o : m));
};
/** ย้อนที่เพิ่งเอาออก: กลับเข้าตำแหน่งเดิม ไม่ทับของที่เพิ่มทีหลัง */
export function putBack(cur: RealMedia[], m: RealMedia, at: number): RealMedia[] {
  if (cur.some((x) => x.key === m.key)) return cur;
  return [...cur.slice(0, at), m, ...cur.slice(at)];
}

export type MediaDiff = { add: RealMedia[]; remove: string[]; order: string[]; changed: boolean };
/** ต่างจากที่บันทึกไว้ตรงไหน · remove = id ไฟล์แนบ */
export function diffMedia(before: RealMedia[], after: RealMedia[]): MediaDiff {
  const keys = new Set(after.map((m) => m.key)), had = new Set(before.map((m) => m.key));
  return {
    add: after.filter((m) => !had.has(m.key)),
    remove: before.flatMap((m) => (m.attId && !keys.has(m.key) ? [m.attId] : [])),
    order: after.map((m) => m.key),
    changed: before.map((m) => m.key).join("|") !== after.map((m) => m.key).join("|"),
  };
}
/** รูปที่เลือกไว้รายแพลตฟอร์ม: รูปที่แต่งใหม่แทนรูปเดิม · รูปที่เอาออกหายไป · ใส่ลำดับใหม่ (_order) */
export function remapPlatformImages(pi: Record<string, string[]> | null | undefined, before: RealMedia[], after: RealMedia[]): Record<string, string[]> {
  const now = new Set(after.map((m) => m.key));
  const gone = new Set(before.map((m) => m.key).filter((k) => !now.has(k)));
  const family = (m: RealMedia) => [m.key, ...(m.orig ? [m.orig.key] : [])];
  const swap = new Map(before.filter((m) => gone.has(m.key)).flatMap((m) => { const to = after.find((x) => family(x).some((k) => family(m).includes(k))); return to ? [[m.key, to.key] as const] : []; }));
  const out: Record<string, string[]> = {};
  for (const [p, list] of Object.entries(pi ?? {})) if (p !== "_order") out[p] = [...new Set((list ?? []).flatMap((k) => (gone.has(k) ? (swap.has(k) ? [swap.get(k)!] : []) : [k])))];
  out._order = [...after.map((m) => m.key), ...(pi?._order ?? []).filter((k) => !now.has(k) && !gone.has(k))];
  return out;
}

/** สัดส่วนเกินที่ Instagram ฟีดรับ (4:5 – 1.91:1) */
export const igRatioOff = (r: number | undefined): boolean => r != null && (r < IG_FEED_RANGE[0] - 0.01 || r > IG_FEED_RANGE[1] + 0.01);
export type MediaWarning = { kind: "ratio" | "count"; platform: string; n: number; max?: number };
/** เตือนก่อนบันทึก (ไม่ห้าม) · story = โพสต์นี้เป็นสตอรี่ ไม่ใช้กติกาฟีด */
export function mediaWarnings(media: RealMedia[], platforms: string[], ratios: Record<string, number>, story = false): MediaWarning[] {
  const out: MediaWarning[] = [];
  for (const p of platforms) {
    const max = PLATFORM_MAX_MEDIA[p];
    if (max != null && media.length > max && !story) out.push({ kind: "count", platform: p, n: media.length, max });
    const bad = p === "instagram" && !story ? media.filter((m) => m.kind === "image" && igRatioOff(ratios[m.key])).length : 0;
    if (bad) out.push({ kind: "ratio", platform: p, n: bad });
  }
  return out;
}
