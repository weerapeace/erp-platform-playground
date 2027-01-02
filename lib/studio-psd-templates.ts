// ============================================================
// 🖼 คลังเทมเพลต Photoshop (Creative Studio) — กติกาบริสุทธิ์ ใช้ทั้ง API · หน้าเว็บ · มีเทสต์
//   เทมเพลต = PSD ใน Google Drive ต่อขนาด + รายการช่องรูป/คำ/สีหลัก (อ่านจากชื่อเลเยอร์: [รูป n] · [ข้อความ] · {สีหลัก})
//   ภาพตัวอย่างบนเว็บ = ชิ้นส่วนที่ส่งออกจาก PSD จริง (PreviewDoc) · สถานะคิวใช้กติกาเดียวกับ lib/creative-studio-ps (canPsAction)
//   คู่มือ: docs/studio-psd-templates.md
// ============================================================
import { cleanFxPart, type BakedFrom, type PhotoLook } from "@/lib/studio-tpl-fx";
import { cleanJobLook, type JobLook } from "@/lib/studio-tpl-look";
import { isUuid } from "@/lib/creative-studio";
import type { PsJobStatus } from "@/lib/creative-studio-ps";
import { hasHead, type JobLettering } from "@/lib/studio-lettering";
import type { AppliedTheme } from "@/lib/studio-themes";
import { isTypeKey } from "@/lib/studio-type-art";
import { cleanPieces, type TplPiece } from "@/lib/studio-tpl-pieces";
import { cleanSwatches, isSwatchId, type TplSwatch } from "@/lib/studio-tpl-swatches";
import { cleanElements, type JobElement } from "@/lib/studio-tpl-elements";
import { tr } from "@/lib/lang";

export const PSD_TEMPLATES_TABLE = "studio_psd_templates";
export const PSD_JOBS_TABLE = "studio_psd_jobs";
/** ไฟล์ภาพปก/ชิ้นส่วนตัวอย่าง (เล็ก) ใน R2 — ตัว PSD ไม่อยู่ที่นี่ */
export const PSD_TPL_R2_PREFIX = "studio/psd-templates/";
export const PSD_TPL_DRIVE_FOLDER = "Photoshop Templates";

/** lit = ช่องในฉาก 3 มิติ: รูปที่โยนเข้ามาถูกปรับแสง/โทนให้เข้าฉากก่อนวาง (lib/photo-harmonize.ts) */
/** opt = เว้นว่างได้ · match = รหัสเพชรที่บอกสีของช่องนี้ (โยนหลายรูปแล้ววางให้ตรงช่อง) */
export type TplSlot = { n: string; th: string; en: string; lit?: "set" | "air"; opt?: true; match?: string };
export type TplText = { id: string; label: string; label_en: string; text: string };
/** แผ่นของอัลบั้ม (แบบแผ่น) — PSD ของตัวเอง ต่อกับแผ่นไหนก็ได้ */
export type TplPage = {
  key: string; label: string; label_en: string; psd_file_id: string; psd_bytes: number | null; cover_key: string | null; preview_key: string | null;
  slots: TplSlot[]; texts: TplText[]; color: string | null;
};
/** ขนาดของเทมเพลต · มี pages = อัลบั้ม (slots/texts ว่าง อยู่ที่แผ่นแทน · psd_file_id = ไฟล์ตัวอย่างทั้งชุด) */
export type TplSize = {
  key: string; label: string; w: number; h: number;
  psd_file_id: string; psd_bytes: number | null; cover_key: string | null; preview_key: string | null;
  slots: TplSlot[]; texts: TplText[]; color: string | null; fonts: string[]; pages?: TplPage[];
  /** ชิ้นตกแต่งที่ย้าย/ซ่อนได้ · ไม่มี = แบบที่ยังไม่ได้แยกชิ้น */ pieces?: TplPiece[];
  /** เพชรสีของแบบอินโฟกราฟิก */ swatches?: TplSwatch[];
};
export type TplLesson = { title: string; title_en: string; body: string; body_en: string };
export type PsdTemplate = {
  id: string; code: string; version_no: number; name: string; name_en: string | null; note: string | null; note_en: string | null;
  kind: "single" | "album"; sizes: TplSize[]; lesson: TplLesson[]; status: "draft" | "live"; source: string;
  submitted_by_name: string | null; approved_by_name: string | null; approved_at: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};
/** รูปในช่อง · raw = รูปก่อนตัดพื้น (สลับกลับได้) · อัลบั้ม: blur 0–100 · zoom 50–120 (%) */
export type JobPhoto = { key: string; label: string; raw?: string; blur?: number; zoom?: number; /** ค่าแต่งรูป */ look?: PhotoLook; /** รูปเดิมก่อนอบค่าแต่ง (งานที่ส่งแล้ว) */ fx?: BakedFrom };
/** แผ่นในงานอัลบั้ม เรียงซ้าย → ขวา · uid = รหัสของแผ่นในงานนี้ (แบบแผ่นเดียวกันใช้ซ้ำได้) */
export type JobPage = { uid: string; page: string };
export type PsdJob = {
  id: string; template_id: string; template_name: string; template_name_en: string | null; project_id: string | null; project_name: string | null;
  title: string; size_key: string; size_label: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; theme: AppliedTheme | null; /** ตัวหนังสือแต่งแทนหัวเรื่อง */ lettering: JobLettering | null; /** ชิ้นส่วนที่วางเพิ่ม (อัลบั้มยังไม่มี) */ elements: JobElement[]; /** หน้าตาคำ สี และโทนทั้งภาพ · null = ตามแบบ */ look: JobLook | null; pages: JobPage[] | null; page_pngs: string[];
  status: PsJobStatus; requested_by: string | null; requested_by_name: string | null; claimed_at: string | null; machine: string | null;
  psd_file_id: string | null; psd_link: string | null; psd_bytes: number | null; png_url: string | null; png_at: string | null;
  fonts_missing: string[]; error: string | null; created_at: string; deleted_at: string | null; /** ส่งหลายขนาดพร้อมกัน = เลขเดียวกัน */ batch_id: string | null;
};

// ─── ภาพตัวอย่าง (ชิ้นส่วนจาก PSD · หน่วย = พิกเซลของภาพตัวอย่าง) ───
type Blend = GlobalCompositeOperation;
/** ตัวหนังสือที่แก้คำได้ — ยังไม่แก้ = ใช้ภาพจาก PSD ตรง ๆ · แก้แล้ว = วาดใหม่ด้วยฟอนต์เว็บในกรอบเดิม (box) */
export type PvText = {
  id: string; font: string; weight: number; italic: boolean; box: [number, number, number, number]; color: string; rot: number; align: "left" | "center"; lines: number;
  sample: string; anchor: "left" | "center" | "right"; outline?: boolean; stroke?: { w: number; color: string }; shadow?: boolean; fit?: boolean;
  /** หัวเรื่องชิดซ้าย: กว้างได้ไม่เกินค่านี้ ไม่ขยาย (leftHead ใน throw.jsx) */
  max?: number;
};
export type PvPart = { src: string; x: number; y: number; w: number; h: number; text?: PvText };
export type PvLayer =
  /** con = สีตัดกับสีฉาก {ตัดพื้น} · over = ตัดตามรูปในช่อง n (แสง/เงาที่ล็อกกับสินค้า) */
  | ({ t: "art"; opacity: number; blend: Blend; main?: boolean; con?: boolean; over?: string; z?: "bg" | "people" | "text"; /** รหัสชิ้นตกแต่ง */ pc?: string } & PvPart)
  | { t: "photo"; slot: string; quad: number[]; lut?: string; opacity: number; mask?: PvPart; cut?: number; shadow?: number; /** สีเงา */ tint?: string; lit?: "set" | "air"; z?: "bg" | "people" | "text"; /** รูปในกรอบของชิ้นตกแต่ง */ pc?: string }
  | { t: "tint"; opacity: number; blend: Blend; mask: PvPart }
  /** เพชรสี: วาดเป็นรูปทรงสีล้วน เปลี่ยนสีได้ */
  | { t: "swatch"; id: string; color: string; opacity: number; x: number; y: number; w: number; h: number; z?: undefined; pc?: undefined; mask?: undefined };
export type PreviewDoc = { v: 1; w: number; h: number; samples: Record<string, string>; fontsCss: string | null; layers: PvLayer[]; scenes?: PvScene[] };
/** สีฉากแนะนำของแบบ (ฉาก 3 มิติที่เปลี่ยนสีได้) · ไม่มี = แบบปกติ */
export type PvScene = { color: string; th: string; en: string };

const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");
const HEX = /^#[0-9a-f]{6}$/i;
export const cleanHex = (v: unknown): string | null => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : null);
export const isDriveId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(v);
export const isTplKey = (v: unknown): v is string => typeof v === "string" && /^studio\/psd-templates\/[a-z0-9-]{1,120}\.(jpg|json)$/.test(v);
export const cleanCode = (v: unknown): string | null => { const c = s(v, 40).toLowerCase(); return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(c) ? c : null; };
const sizeKey = (v: unknown) => { const k = s(v, 20).toLowerCase(); return /^[a-z0-9]{1,20}$/.test(k) ? k : null; };

const cleanSlots = (raw: unknown): TplSlot[] => (Array.isArray(raw) ? raw : []).slice(0, 9).map((x) => x as Record<string, unknown>)
  .filter((x) => /^[1-9]$/.test(String(x?.n))).map((x) => ({ n: String(x.n), th: s(x.th, 80) || `รูป ${x.n}`, en: s(x.en, 80) || `Photo ${x.n}`, ...(x.lit === "set" || x.lit === "air" ? { lit: x.lit as "set" | "air" } : {}), ...(x.opt === true ? { opt: true as const } : {}), ...(isSwatchId(x.match) ? { match: x.match } : {}) }));
function cleanTexts(raw: unknown): TplText[] {
  const seen = new Set<string>(), texts: TplText[] = [];
  for (const x of (Array.isArray(raw) ? raw : []).slice(0, 40) as Record<string, unknown>[]) {
    const id = s(x?.id, 120);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    texts.push({ id, label: s(x.label, 80) || id, label_en: s(x.label_en, 80), text: s(x.text, 300) });
  }
  return texts;
}
const bytesOf = (v: unknown) => (Number(v) > 0 ? Math.round(Number(v)) : null);
export const ALBUM_MIN = 2, ALBUM_MAX = 10;
/** แบบแผ่นของอัลบั้ม 1 ขนาด · ผิด = ข้อความบอกเหตุผล */
function cleanPages(raw: unknown[], size: string): TplPage[] | string {
  if (raw.length > 12) return tr(`ขนาด ${size} มีแบบแผ่นได้ไม่เกิน 12 แบบ`, `Size ${size} can have up to 12 page designs`);
  const out: TplPage[] = [];
  for (const it of raw) {
    const r = (it ?? {}) as Record<string, unknown>, key = sizeKey(r.key), slots = cleanSlots(r.slots);
    if (!key || out.some((x) => x.key === key)) return tr(`ขนาด ${size} มีรหัสแผ่นไม่ถูกต้องหรือซ้ำกัน`, `Size ${size} has page codes that are not valid or repeated`);
    if (!isDriveId(r.psd_file_id)) return tr(`ขนาด ${size} แผ่น ${key} ยังไม่มีไฟล์ PSD ใน Google Drive`, `Size ${size}, page ${key} has no PSD in Google Drive yet`);
    if (!slots.length) return tr(`ขนาด ${size} แผ่น ${key} ไม่มีช่องรูป`, `Size ${size}, page ${key} has no photo slot`);
    out.push({ key, label: s(r.label, 60) || key, label_en: s(r.label_en, 60), psd_file_id: r.psd_file_id, psd_bytes: bytesOf(r.psd_bytes), cover_key: isTplKey(r.cover_key) ? r.cover_key : null, preview_key: isTplKey(r.preview_key) ? r.preview_key : null, slots, texts: cleanTexts(r.texts), color: cleanHex(r.color) });
  }
  return out;
}

/** ขนาดของเทมเพลตที่ส่งเข้ามา · ผิด = บอกเป็นภาษาคน */
export function cleanTplSizes(raw: unknown): { ok: true; sizes: TplSize[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || !raw.length) return { ok: false, error: tr("เทมเพลตต้องมีอย่างน้อย 1 ขนาด", "A template needs at least 1 size") };
  if (raw.length > 6) return { ok: false, error: tr("เทมเพลตมีได้ไม่เกิน 6 ขนาด", "A template can have up to 6 sizes") };
  const out: TplSize[] = [];
  for (const it of raw) {
    const r = (it ?? {}) as Record<string, unknown>, key = sizeKey(r.key);
    const w = Math.round(Number(r.w)), h = Math.round(Number(r.h));
    if (!key || out.some((x) => x.key === key)) return { ok: false, error: tr("รหัสขนาดไม่ถูกต้องหรือซ้ำกัน", "Size codes are not valid or repeated") };
    if (!(w >= 200 && w <= 10000 && h >= 200 && h <= 10000)) return { ok: false, error: tr(`ขนาด ${key} ต้องกว้าง/สูง 200–10000 px`, `Size ${key} must be 200–10000 px wide and high`) };
    if (!isDriveId(r.psd_file_id)) return { ok: false, error: tr(`ขนาด ${key} ยังไม่มีไฟล์ PSD ใน Google Drive`, `Size ${key} has no PSD in Google Drive yet`) };
    const pages = Array.isArray(r.pages) && r.pages.length ? cleanPages(r.pages, key) : null;
    if (typeof pages === "string") return { ok: false, error: pages };
    const slots = pages ? [] : cleanSlots(r.slots), pieces = pages ? [] : cleanPieces(r.pieces, slots.map((x) => x.n)), swatches = pages ? [] : cleanSwatches(r.swatches), texts = pages ? [] : cleanTexts(r.texts);
    if (!pages && !slots.length) return { ok: false, error: tr(`ขนาด ${key} ไม่มีช่องรูป (เลเยอร์ชื่อ [รูป 1])`, `Size ${key} has no photo slot (layer named [รูป 1])`) };
    out.push({
      key, label: s(r.label, 40) || key, w, h, psd_file_id: r.psd_file_id, psd_bytes: bytesOf(r.psd_bytes),
      cover_key: isTplKey(r.cover_key) ? r.cover_key : null, preview_key: isTplKey(r.preview_key) ? r.preview_key : null,
      slots, texts, color: cleanHex(r.color), fonts: (Array.isArray(r.fonts) ? r.fonts : []).map((f) => s(f, 80)).filter(Boolean).slice(0, 20), ...(pages ? { pages } : {}), ...(pieces.length ? { pieces } : {}), ...(swatches.length ? { swatches } : {}),
    });
  }
  if (out.some((x) => !!x.pages !== !!out[0].pages)) return { ok: false, error: tr("ทุกขนาดต้องเป็นอัลบั้มเหมือนกัน หรือเป็นแผ่นเดียวเหมือนกัน", "Every size must be an album, or every size must be a single page") };
  return { ok: true, sizes: out };
}

export function cleanLesson(raw: unknown): TplLesson[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).map((x) => (x ?? {}) as Record<string, unknown>)
    .map((x) => ({ title: s(x.title, 120), title_en: s(x.title_en, 120), body: s(x.body, 1500), body_en: s(x.body_en, 1500) })).filter((x) => x.title);
}

/** ชื่อ/โน้ต/บทเรียน ที่ผู้ใช้แก้ได้ (ส่งมาเฉพาะช่องที่แก้) */
export function cleanTplEdit(body: Record<string, unknown>): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const p: Record<string, unknown> = {};
  if ("name" in body) { const n = s(body.name, 80); if (!n) return { ok: false, error: tr("ใส่ชื่อเทมเพลตก่อน", "Name the template first") }; p.name = n; }
  if ("name_en" in body) p.name_en = s(body.name_en, 80) || null;
  if ("note" in body) p.note = s(body.note, 500) || null;
  if ("note_en" in body) p.note_en = s(body.note_en, 500) || null;
  if ("lesson" in body) p.lesson = cleanLesson(body.lesson);
  return { ok: true, patch: p };
}

export type JobInput = { title: string; project_id: string | null; size_key: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; pages: JobPage[] | null; elements: JobElement[]; look: JobLook | null };
/** ตรวจงานก่อนเข้าคิว: รูปครบทุกช่อง · เก็บเฉพาะคำที่ต่างจากแบบ · สีต้องเป็นรหัสสี */
export function cleanJobInput(body: Record<string, unknown>, tpl: Pick<PsdTemplate, "name" | "sizes">, safeKey: (k: string) => boolean): { ok: true; input: JobInput } | { ok: false; error: string } {
  const size = tpl.sizes.find((z) => z.key === body.size_key);
  if (!size) return { ok: false, error: tr("เลือกขนาดก่อน", "Pick a size first") };
  const head = { title: s(body.title, 80) || tpl.name, project_id: isUuid(body.project_id) ? body.project_id : null, size_key: size.key };
  if (body.color != null && body.color !== "" && !cleanHex(body.color)) return { ok: false, error: tr("รหัสสีไม่ถูกต้อง", "The colour code is not valid") };
  const color = cleanHex(body.color);
  if (size.pages) {
    const a = cleanAlbum(body, size.pages, safeKey);
    return a.ok ? { ok: true, input: { ...head, color, elements: [], look: null, ...a.v } } : a;
  }
  const rawP = (body.photos ?? {}) as Record<string, unknown>, photos: Record<string, JobPhoto> = {};
  for (const sl of size.slots) {
    const p = rawP[sl.n] as Record<string, unknown> | undefined, key = s(p?.key, 400);
    if (!key && sl.opt) continue;
    if (!key) return { ok: false, error: tr(`ยังไม่ได้ใส่${sl.th}`, `${sl.en || sl.th} is still empty`) };
    if (!safeKey(key) || key.startsWith("drive:")) return { ok: false, error: tr(`${sl.th} ใช้ไม่ได้ เลือกรูปใหม่จากคลัง`, `${sl.en || sl.th} cannot be used. Pick another image from the library`) };
    const rk = s(p?.raw, 400);
    photos[sl.n] = { key, label: s(p?.label, 120), ...(rk && safeKey(rk) && !rk.startsWith("drive:") ? { raw: rk } : {}), ...cleanFxPart(p, safeKey) };
  }
  const rawW = (body.words ?? {}) as Record<string, unknown>, words: Record<string, string> = {};
  for (const tx of size.texts) { const v = rawW[tx.id]; if (typeof v === "string" && s(v, 300) && s(v, 300) !== tx.text) words[tx.id] = s(v, 300); }
  const el = cleanElements(body.elements, (k) => safeKey(k) && !isTypeKey(k));
  if (!el.ok) return el;
  return { ok: true, input: { ...head, photos, words, color, pages: null, elements: el.elements, look: cleanJobLook(body.look, size.texts.map((x) => x.id), (size.pieces ?? []).map((x) => x.id), (size.swatches ?? []).map((x) => x.id)) } };
}

// ─── อัลบั้ม ───  photos["<uid>:<ช่อง>"] · words["<uid>|<ข้อความ>"] · คำที่ชื่อมี (ทุกแผ่น) ใช้ uid = "*"
export const photoId = (uid: string, n: string) => `${uid}:${n}`;
export const isSharedText = (id: string) => id.includes("(ทุกแผ่น)");
export const wordId = (uid: string, textId: string) => `${isSharedText(textId) ? "*" : uid}|${textId}`;
/** ค่าเบลอตั้งต้นของช่อง อ่านจากชื่อช่อง "(เบลอ n)" ใน PreviewDoc.cut — ที่นี่แค่คุมช่วงตัวเลข */
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : undefined);
function cleanAlbum(body: Record<string, unknown>, types: TplPage[], safeKey: (k: string) => boolean): { ok: true; v: Pick<JobInput, "pages" | "photos" | "words"> } | { ok: false; error: string } {
  const raw = Array.isArray(body.pages) ? (body.pages as Record<string, unknown>[]) : [], pages: JobPage[] = [];
  if (raw.length < ALBUM_MIN || raw.length > ALBUM_MAX) return { ok: false, error: tr(`อัลบั้มต้องมี ${ALBUM_MIN}–${ALBUM_MAX} แผ่น`, `An album needs ${ALBUM_MIN}–${ALBUM_MAX} pages`) };
  const rawP = (body.photos ?? {}) as Record<string, unknown>, rawW = (body.words ?? {}) as Record<string, unknown>;
  const photos: Record<string, JobPhoto> = {}, words: Record<string, string> = {};
  for (let i = 0; i < raw.length; i++) {
    const uid = s(raw[i]?.uid, 12), type = types.find((x) => x.key === raw[i]?.page);
    if (!/^[a-z0-9]{1,12}$/.test(uid) || pages.some((p) => p.uid === uid)) return { ok: false, error: tr("รหัสแผ่นไม่ถูกต้อง โหลดหน้าใหม่แล้วลองอีกครั้ง", "The page code is not valid. Reload the page and try again") };
    if (!type) return { ok: false, error: tr(`แผ่น ${i + 1} ใช้แบบที่ไม่มีในขนาดนี้`, `Page ${i + 1} uses a design this size does not have`) };
    pages.push({ uid, page: type.key });
    for (const sl of type.slots) {
      const p = rawP[photoId(uid, sl.n)] as Record<string, unknown> | undefined, key = s(p?.key, 400), at = tr(`แผ่น ${i + 1} ${sl.th}`, `page ${i + 1}, ${sl.en || sl.th}`);
      if (!key) return { ok: false, error: tr(`ยังไม่ได้ใส่รูป ${at}`, `Photo missing: ${at}`) };
      if (!safeKey(key) || key.startsWith("drive:")) return { ok: false, error: tr(`รูป ${at} ใช้ไม่ได้ เลือกรูปใหม่จากคลัง`, `Photo cannot be used: ${at}. Pick another image from the library`) };
      const rk = s(p?.raw, 400), blur = num(p?.blur, 0, 100), zoom = num(p?.zoom, 50, 120);
      photos[photoId(uid, sl.n)] = { key, label: s(p?.label, 120), ...(rk && safeKey(rk) && !rk.startsWith("drive:") ? { raw: rk } : {}), ...(blur !== undefined ? { blur } : {}), ...(zoom !== undefined ? { zoom } : {}), ...cleanFxPart(p, safeKey) };
    }
    for (const tx of type.texts) { const k = wordId(uid, tx.id), v = s(rawW[k], 300); if (v && v !== tx.text) words[k] = v; }
  }
  return { ok: true, v: { pages, photos, words } };
}
/** ข้อมูลของแผ่น 1 แผ่น ในรูปแบบเดียวกับงานแผ่นเดียว (ใช้ทั้งภาพตัวอย่างและแผง Photoshop) */
export function albumPage(uid: string, type: Pick<TplPage, "slots" | "texts">, d: { photos: Record<string, JobPhoto>; words: Record<string, string> }): { photos: Record<string, JobPhoto>; words: Record<string, string> } {
  const photos: Record<string, JobPhoto> = {}, words: Record<string, string> = {};
  for (const x of type.slots) { const p = d.photos[photoId(uid, x.n)]; if (p) photos[x.n] = p; }
  for (const x of type.texts) { const w = d.words[wordId(uid, x.id)]; if (w != null) words[x.id] = w; }
  return { photos, words };
}

/** แก้งานได้เฉพาะตอนที่ Photoshop ยังไม่ได้หยิบไปทำ */
export const canEditJob = (st: PsJobStatus) => st === "queued" || st === "failed" || st === "cancelled";

/** ลิงก์โหลด PSD ตรงจาก Google Drive (ไม่ผ่าน R2) — ทางกลาง /api/drive-video ส่งต่อเป็นสาย */
export function psdDownloadHref(fileId: string, name: string): string {
  const safe = name.replace(/[\\/:*?"<>|#%\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "template";
  return `/api/drive-video/${fileId}?dl=${encodeURIComponent(`${safe}.psd`)}`;
}
/** จัดรูปเต็มกรอบช่อง (ตัดขอบ) → ส่วนของรูปที่ใช้ */
export function coverRect(iw: number, ih: number, w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const k = Math.min(iw / w, ih / h), sw = w * k, sh = h * k;
  return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh };
}

// ─── ตัวหนังสือแต่งแทนหัวเรื่อง ───
/** แผ่นของอัลบั้มที่จะใส่ตัวหนังสือแต่ง = แผ่นแรกที่มีหัวเรื่อง (ปก) · ไม่มี = null */
export const headPage = (pages: readonly JobPage[], types: readonly Pick<TplPage, "key" | "texts">[]): string | null => pages.find((p) => hasHead(types.find((x) => x.key === p.page)?.texts ?? []))?.uid ?? null;
export const canPutLettering = (size: Pick<TplSize, "texts" | "pages"> | undefined, pages: readonly JobPage[] | null): boolean => !!size && (size.pages ? !!headPage(pages ?? [], size.pages) : hasHead(size.texts));
/** ขนาดที่ติ๊กไว้ให้ตอนส่งหลายขนาด: แนวตั้ง 1 · จัตุรัส · แนวนอน 16:9 (สตอรี่/3:2 ติ๊กเพิ่มเอง) */
export function startSizes(sizes: readonly Pick<TplSize, "key">[]): string[] {
  const has = (k: string) => sizes.some((s) => s.key === k), pick = [["4x5", "3x4"].find(has), "1x1", "16x9"].filter((k): k is string => !!k && has(k));
  return pick.length ? pick : sizes.slice(0, 1).map((s) => s.key);
}
