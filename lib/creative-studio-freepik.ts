// ============================================================
// 🎨 Creative Studio รอบ 13 — Freepik เข้า Photoshop ตรง (กติกาบริสุทธิ์ · มีเทสต์)
//   เจ้าของเลือก 2026-12-05: ข้อ 1 ค้นใน ERP → "ส่ง PS" → แผงดาวน์โหลดเองแล้ววางในเอกสารที่เปิดอยู่ (ไม่เก็บไฟล์ใน R2)
//     ข้อ 2 เติมคำค้น + กรองภาพเดี่ยวพื้นโปร่งใส · ข้อ 3 ประวัติ (สถานะ/ส่งซ้ำ/ยกเลิก/ถังขยะ) · ข้อ 4 ป้ายสิทธิ์ใช้
//   ตาราง studio_freepik_sends = เก็บแค่ ID · ชื่อ · ลิงก์รูปย่อของ Freepik · สิทธิ์ใช้ · สถานะ
//   ลิงก์ดาวน์โหลด = ขอใหม่ทุกครั้งตอนแผงรับงาน (ลิงก์ Freepik หมดอายุได้) · ไม่บันทึกลงฐานข้อมูล
// ============================================================
import type { Tone } from "@/lib/tone";
import { tr } from "@/lib/lang";

export const FREEPIK_SENDS_TABLE = "studio_freepik_sends";
export const FREEPIK_SEND_MAX = 12;
/** แผงรับไปแล้วเงียบเกินนี้ (นาที) = ถือว่าค้าง เครื่องอื่นรับต่อได้ */
export const FREEPIK_STALE_MIN = 10;

/** ชนิดที่ค้น: icon = ไอคอน/สติกเกอร์ (Flaticon · PNG พื้นใสเสมอ) · png = ภาพ PNG พื้นใส (Freepik resources) */
export type FreepikKind = "icon" | "png";
export const FREEPIK_KINDS: { key: FreepikKind; th: string; en: string }[] = [
  { key: "icon", th: "ไอคอน/สติกเกอร์", en: "Icons / stickers" },
  { key: "png", th: "ภาพ PNG พื้นใส", en: "Transparent PNG" },
];
export const isFreepikKind = (v: unknown): v is FreepikKind => v === "icon" || v === "png";

export type FreepikLicense = "free" | "premium" | "unknown";
export const LICENSE_INFO: Record<FreepikLicense, { th: string; en: string; tone: Tone; hint: string; hint_en: string }> = {
  free: { th: "ฟรี · ต้องให้เครดิต", en: "Free · credit required", tone: "warning", hint: "ไฟล์ฟรีต้องใส่เครดิตผู้สร้างเมื่อเอาไปใช้ (เว้นแต่บัญชีเป็นแบบเสียเงิน)", hint_en: "Free files need credit to the creator when used (unless the account is Premium)" },
  premium: { th: "Premium", en: "Premium", tone: "info", hint: "ใช้ได้ตามสิทธิ์ของบัญชี Freepik ที่สมัคร", hint_en: "Use follows the rights of the company Freepik account" },
  unknown: { th: "ไม่ทราบสิทธิ์", en: "Licence unknown", tone: "neutral", hint: "เช็กเงื่อนไขในหน้า Freepik ก่อนใช้งานจริง", hint_en: "Check the terms on the Freepik page before real use" },
};

/**
 * ข้อ 2: เติมคำให้ได้ภาพเดี่ยวพื้นโปร่งใส — ไอคอนเติม "sticker" (ถ้ายังไม่มี) · PNG เติม "isolated single"
 *   ไม่เติมซ้ำถ้าผู้ใช้พิมพ์คำนั้นอยู่แล้ว · คำไทยส่งไปได้เลย (Freepik ค้นได้บางส่วน)
 */
export function enrichTerm(term: string, kind: FreepikKind): string {
  const t = String(term ?? "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (!t) return "";
  const has = (w: string) => new RegExp(`\\b${w}\\b`, "i").test(t);
  const add = kind === "icon" ? ["sticker"] : ["isolated", "single"];
  const extra = add.filter((w) => !has(w) && !(kind === "icon" && (has("icon") || has("stickers"))));
  return extra.length ? `${t} ${extra.join(" ")}` : t;
}

/** ลิงก์ค้นของ Freepik API ตามชนิด (ข้อ 2: PNG = กรองเฉพาะ png พื้นใส) */
export function freepikSearchApi(term: string, kind: FreepikKind): string {
  const q = encodeURIComponent(enrichTerm(term, kind));
  return kind === "icon"
    ? `https://api.freepik.com/v1/icons?term=${q}&per_page=24&order=relevance`
    : `https://api.freepik.com/v1/resources?term=${q}&limit=24&order=relevance&filters[content_type][png]=1`;
}
/** ลิงก์ขอดาวน์โหลด (ตอบ { data: { url } } — หมดอายุได้) */
export function freepikDownloadApi(id: string, kind: FreepikKind): string {
  return kind === "icon" ? `https://api.freepik.com/v1/icons/${id}/download?format=png&png_size=512` : `https://api.freepik.com/v1/resources/${id}/download`;
}
/** ลิงก์ไฟล์ที่ยอมให้แผงโหลด (กันลิงก์แปลก) */
export function isFreepikFileUrl(url: string): boolean {
  let host = "";
  try { const u = new URL(url); if (u.protocol !== "https:") return false; host = u.hostname; } catch { return false; }
  return /(^|\.)(freepik\.com|flaticon\.com|fpimg\.com|freepikcompany\.com)$/i.test(host);
}

/** ผลค้น (ไอคอนหรือ PNG) ที่หน้าเว็บใช้ */
export type FreepikResult = { id: string; kind: FreepikKind; title: string; thumb: string; page: string | null; author: string | null; license: FreepikLicense };
const S = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
const httpsOr = (v: unknown) => { const s = S(v, 600); return /^https:\/\//.test(s) ? s : null; };
export function cleanFreepikResults(raw: unknown, kind: FreepikKind): FreepikResult[] {
  const data = raw && typeof raw === "object" ? (raw as { data?: unknown }).data : null;
  const out: FreepikResult[] = [];
  for (const r of Array.isArray(data) ? data : []) {
    const o = (r ?? {}) as Record<string, unknown>;
    const id = S(o.id, 20);
    if (!/^\d{1,15}$/.test(id)) continue;
    const author = o.author && typeof o.author === "object" ? S((o.author as Record<string, unknown>).name, 80) || null : null;
    let thumb: string | null, page: string | null, license: FreepikLicense;
    if (kind === "icon") {
      const thumbs = Array.isArray(o.thumbnails) ? (o.thumbnails as Record<string, unknown>[]) : [];
      thumb = httpsOr(thumbs[0]?.url);
      const slug = S(o.slug, 120);
      page = httpsOr(o.url) ?? (slug ? `https://www.flaticon.com/free-icon/${slug}_${id}` : null);
      license = o.free_svg === true || o.is_free === true ? "free" : o.free_svg === false || o.premium === true ? "premium" : "unknown";
    } else {
      const img = o.image && typeof o.image === "object" ? (o.image as Record<string, unknown>) : {};
      const src = img.source && typeof img.source === "object" ? (img.source as Record<string, unknown>) : {};
      thumb = httpsOr(src.url) ?? httpsOr(o.thumbnail);
      page = httpsOr(o.url);
      const lic = Array.isArray(o.licenses) ? (o.licenses as Record<string, unknown>[]).map((l) => S(l.type, 20).toLowerCase()) : [];
      license = lic.includes("premium") ? "premium" : lic.some((x) => x === "freemium" || x === "free") ? "free" : "unknown";
    }
    if (!thumb) continue;
    out.push({ id, kind, title: S(o.name ?? o.title, 120), thumb, page, author, license });
    if (out.length >= 24) break;
  }
  return out;
}

/** ชิ้นที่ส่งมาจากหน้าเว็บ (POST /sends) → แถวที่บันทึกได้ · ไม่ผ่าน = ข้าม */
export function cleanSendItems(raw: unknown): FreepikResult[] {
  if (!Array.isArray(raw)) return [];
  const out: FreepikResult[] = [];
  for (const x of raw) {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = S(o.id, 20);
    if (!/^\d{1,15}$/.test(id) || !isFreepikKind(o.kind)) continue;
    if (out.some((p) => p.id === id && p.kind === o.kind)) continue;
    const thumb = httpsOr(o.thumb);
    out.push({
      id, kind: o.kind, title: S(o.title, 120), thumb: thumb && isFreepikFileUrl(thumb) ? thumb : "",
      page: httpsOr(o.page), author: S(o.author, 80) || null,
      license: o.license === "free" || o.license === "premium" ? o.license : "unknown",
    });
    if (out.length >= FREEPIK_SEND_MAX) break;
  }
  return out;
}

// ─── สถานะคิว ───
export type SendStatus = "queued" | "placing" | "done" | "failed" | "cancelled";
export const SEND_STATUSES: { key: SendStatus; th: string; en: string; tone: Tone }[] = [
  { key: "queued", th: "รอเปิดในคอม", en: "Waiting for Photoshop", tone: "neutral" },
  { key: "placing", th: "กำลังวางใน Photoshop", en: "Placing", tone: "info" },
  { key: "done", th: "วางแล้ว", en: "Placed", tone: "success" },
  { key: "failed", th: "ไม่สำเร็จ", en: "Failed", tone: "danger" },
  { key: "cancelled", th: "ยกเลิกแล้ว", en: "Cancelled", tone: "neutral" },
];
export const sendStatusInfo = (s: string) => SEND_STATUSES.find((x) => x.key === s) ?? SEND_STATUSES[0];

export type SendAction = "claim" | "done" | "fail" | "cancel" | "requeue";
/** เปลี่ยนสถานะได้ไหม — claim: รอ → กำลังวาง (หรือรับต่อที่ค้าง) · requeue = ส่งซ้ำ (จากไม่สำเร็จ/ยกเลิก/วางแล้ว) */
export function canSendAction(status: SendStatus, action: SendAction, opts: { stale?: boolean } = {}): { ok: true; to: SendStatus } | { ok: false; error: string } {
  switch (action) {
    case "claim":
      if (status === "queued" || (status === "placing" && opts.stale)) return { ok: true, to: "placing" };
      return { ok: false, error: status === "placing" ? tr("มีเครื่องอื่นกำลังวางชิ้นนี้อยู่", "Another computer is placing this item") : tr("ชิ้นนี้ไม่ได้รออยู่ในคิวแล้ว", "This item is no longer waiting in the queue") };
    case "done":
      return status === "placing" ? { ok: true, to: "done" } : { ok: false, error: tr("ชิ้นนี้ยังไม่ได้เริ่มวาง", "This item has not started placing yet") };
    case "fail":
      return status === "placing" || status === "queued" ? { ok: true, to: "failed" } : { ok: false, error: tr("ชิ้นนี้จบไปแล้ว", "This item is already finished") };
    case "cancel":
      return status === "queued" || status === "placing" || status === "failed" ? { ok: true, to: "cancelled" } : { ok: false, error: status === "done" ? tr("วางแล้ว — ลบลงถังขยะแทน", "Already placed — move it to the trash instead") : tr("ยกเลิกไปแล้ว", "Already cancelled") };
    case "requeue":
      return status === "failed" || status === "cancelled" || status === "done" ? { ok: true, to: "queued" } : { ok: false, error: tr("ชิ้นนี้ยังอยู่ในคิว", "This item is still in the queue") };
  }
}
export function isStalePlacing(status: string, claimedAt: string | null, now = Date.now()): boolean {
  return status === "placing" && !!claimedAt && now - new Date(claimedAt).getTime() > FREEPIK_STALE_MIN * 60_000;
}

export type FreepikSend = {
  id: string; project_id: string | null; project_name: string | null; freepik_id: string; kind: FreepikKind; title: string;
  thumb_url: string | null; page_url: string | null; author: string | null; license: FreepikLicense; status: SendStatus;
  requested_by: string | null; requested_by_name: string | null; claimed_by_name: string | null; claimed_at: string | null;
  machine: string | null; error: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};
/** ชื่อเลเยอร์ใน Photoshop: "Freepik · <ชื่อ> #<id>" */
export const layerName = (s: Pick<FreepikSend, "title" | "freepik_id">) => `Freepik · ${(s.title || "ชิ้นส่วน").slice(0, 60)} #${s.freepik_id}`;
