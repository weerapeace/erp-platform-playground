// ============================================================
// 🖼 คลังเทมเพลต Photoshop (Creative Studio) — กติกาบริสุทธิ์ ใช้ทั้ง API · หน้าเว็บ · มีเทสต์
//   เทมเพลต = PSD ใน Google Drive ต่อขนาด + รายการช่องรูป/คำ/สีหลัก (อ่านจากชื่อเลเยอร์: [รูป n] · [ข้อความ] · {สีหลัก})
//   ภาพตัวอย่างบนเว็บ = ชิ้นส่วนที่ส่งออกจาก PSD จริง (PreviewDoc) · สถานะคิวใช้กติกาเดียวกับ lib/creative-studio-ps (canPsAction)
//   คู่มือ: docs/studio-psd-templates.md
// ============================================================
import { isUuid } from "@/lib/creative-studio";
import type { PsJobStatus } from "@/lib/creative-studio-ps";
import type { AppliedTheme } from "@/lib/studio-themes";

export const PSD_TEMPLATES_TABLE = "studio_psd_templates";
export const PSD_JOBS_TABLE = "studio_psd_jobs";
/** ไฟล์ภาพปก/ชิ้นส่วนตัวอย่าง (เล็ก) ใน R2 — ตัว PSD ไม่อยู่ที่นี่ */
export const PSD_TPL_R2_PREFIX = "studio/psd-templates/";
export const PSD_TPL_DRIVE_FOLDER = "Photoshop Templates";

export type TplSlot = { n: string; th: string; en: string };
export type TplText = { id: string; label: string; label_en: string; text: string };
export type TplSize = {
  key: string; label: string; w: number; h: number;
  psd_file_id: string; psd_bytes: number | null; cover_key: string | null; preview_key: string | null;
  slots: TplSlot[]; texts: TplText[]; color: string | null; fonts: string[];
};
export type TplLesson = { title: string; title_en: string; body: string; body_en: string };
export type PsdTemplate = {
  id: string; code: string; version_no: number; name: string; name_en: string | null; note: string | null; note_en: string | null;
  sizes: TplSize[]; lesson: TplLesson[]; status: "draft" | "live"; source: string;
  submitted_by_name: string | null; approved_by_name: string | null; approved_at: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};
export type JobPhoto = { key: string; label: string };
export type PsdJob = {
  id: string; template_id: string; template_name: string; template_name_en: string | null; project_id: string | null; project_name: string | null;
  title: string; size_key: string; size_label: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null; theme: AppliedTheme | null;
  status: PsJobStatus; requested_by: string | null; requested_by_name: string | null; claimed_at: string | null; machine: string | null;
  psd_file_id: string | null; psd_link: string | null; psd_bytes: number | null; png_url: string | null; png_at: string | null;
  fonts_missing: string[]; error: string | null; created_at: string; deleted_at: string | null;
};

// ─── ภาพตัวอย่าง (ชิ้นส่วนจาก PSD · หน่วย = พิกเซลของภาพตัวอย่าง) ───
type Blend = GlobalCompositeOperation;
/** ตัวหนังสือที่แก้คำได้ — ยังไม่แก้ = ใช้ภาพจาก PSD ตรง ๆ · แก้แล้ว = วาดใหม่ด้วยฟอนต์เว็บในกรอบเดิม (box) */
export type PvText = {
  id: string; font: string; weight: number; italic: boolean; box: [number, number, number, number]; color: string; rot: number; align: "left" | "center"; lines: number;
  sample: string; anchor: "left" | "center" | "right"; outline?: boolean; stroke?: { w: number; color: string }; shadow?: boolean; fit?: boolean;
};
export type PvPart = { src: string; x: number; y: number; w: number; h: number; text?: PvText };
export type PvLayer =
  | ({ t: "art"; opacity: number; blend: Blend; main?: boolean } & PvPart)
  | { t: "photo"; slot: string; quad: number[]; lut?: string; opacity: number; mask?: PvPart }
  | { t: "tint"; opacity: number; blend: Blend; mask: PvPart };
export type PreviewDoc = { v: 1; w: number; h: number; samples: Record<string, string>; fontsCss: string | null; layers: PvLayer[] };

const s = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");
const HEX = /^#[0-9a-f]{6}$/i;
export const cleanHex = (v: unknown): string | null => (typeof v === "string" && HEX.test(v.trim()) ? v.trim().toLowerCase() : null);
export const isDriveId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{10,200}$/.test(v);
export const isTplKey = (v: unknown): v is string => typeof v === "string" && /^studio\/psd-templates\/[a-z0-9-]{1,120}\.(jpg|json)$/.test(v);
export const cleanCode = (v: unknown): string | null => { const c = s(v, 40).toLowerCase(); return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(c) ? c : null; };
const sizeKey = (v: unknown) => { const k = s(v, 20).toLowerCase(); return /^[a-z0-9]{1,20}$/.test(k) ? k : null; };

/** ขนาดของเทมเพลตที่ส่งเข้ามา · ผิด = บอกเป็นภาษาคน */
export function cleanTplSizes(raw: unknown): { ok: true; sizes: TplSize[] } | { ok: false; error: string } {
  if (!Array.isArray(raw) || !raw.length) return { ok: false, error: "เทมเพลตต้องมีอย่างน้อย 1 ขนาด" };
  if (raw.length > 6) return { ok: false, error: "เทมเพลตมีได้ไม่เกิน 6 ขนาด" };
  const out: TplSize[] = [];
  for (const it of raw) {
    const r = (it ?? {}) as Record<string, unknown>, key = sizeKey(r.key);
    const w = Math.round(Number(r.w)), h = Math.round(Number(r.h));
    if (!key || out.some((x) => x.key === key)) return { ok: false, error: "รหัสขนาดไม่ถูกต้องหรือซ้ำกัน" };
    if (!(w >= 200 && w <= 10000 && h >= 200 && h <= 10000)) return { ok: false, error: `ขนาด ${key} ต้องกว้าง/สูง 200–10000 px` };
    if (!isDriveId(r.psd_file_id)) return { ok: false, error: `ขนาด ${key} ยังไม่มีไฟล์ PSD ใน Google Drive` };
    const slots: TplSlot[] = (Array.isArray(r.slots) ? r.slots : []).slice(0, 9).map((x) => x as Record<string, unknown>)
      .filter((x) => /^[1-9]$/.test(String(x?.n))).map((x) => ({ n: String(x.n), th: s(x.th, 80) || `รูป ${x.n}`, en: s(x.en, 80) || `Photo ${x.n}` }));
    if (!slots.length) return { ok: false, error: `ขนาด ${key} ไม่มีช่องรูป (เลเยอร์ชื่อ [รูป 1])` };
    const seen = new Set<string>();
    const texts: TplText[] = [];
    for (const x of (Array.isArray(r.texts) ? r.texts : []).slice(0, 40) as Record<string, unknown>[]) {
      const id = s(x?.id, 120);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      texts.push({ id, label: s(x.label, 80) || id, label_en: s(x.label_en, 80), text: s(x.text, 300) });
    }
    out.push({
      key, label: s(r.label, 40) || key, w, h, psd_file_id: r.psd_file_id, psd_bytes: Number(r.psd_bytes) > 0 ? Math.round(Number(r.psd_bytes)) : null,
      cover_key: isTplKey(r.cover_key) ? r.cover_key : null, preview_key: isTplKey(r.preview_key) ? r.preview_key : null,
      slots, texts, color: cleanHex(r.color), fonts: (Array.isArray(r.fonts) ? r.fonts : []).map((f) => s(f, 80)).filter(Boolean).slice(0, 20),
    });
  }
  return { ok: true, sizes: out };
}

export function cleanLesson(raw: unknown): TplLesson[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 20).map((x) => (x ?? {}) as Record<string, unknown>)
    .map((x) => ({ title: s(x.title, 120), title_en: s(x.title_en, 120), body: s(x.body, 1500), body_en: s(x.body_en, 1500) })).filter((x) => x.title);
}

/** ชื่อ/โน้ต/บทเรียน ที่ผู้ใช้แก้ได้ (ส่งมาเฉพาะช่องที่แก้) */
export function cleanTplEdit(body: Record<string, unknown>): { ok: true; patch: Record<string, unknown> } | { ok: false; error: string } {
  const p: Record<string, unknown> = {};
  if ("name" in body) { const n = s(body.name, 80); if (!n) return { ok: false, error: "ใส่ชื่อเทมเพลตก่อน" }; p.name = n; }
  if ("name_en" in body) p.name_en = s(body.name_en, 80) || null;
  if ("note" in body) p.note = s(body.note, 500) || null;
  if ("note_en" in body) p.note_en = s(body.note_en, 500) || null;
  if ("lesson" in body) p.lesson = cleanLesson(body.lesson);
  return { ok: true, patch: p };
}

export type JobInput = { title: string; project_id: string | null; size_key: string; photos: Record<string, JobPhoto>; words: Record<string, string>; color: string | null };
/** ตรวจงานก่อนเข้าคิว: รูปครบทุกช่อง · เก็บเฉพาะคำที่ต่างจากแบบ · สีต้องเป็นรหัสสี */
export function cleanJobInput(body: Record<string, unknown>, tpl: Pick<PsdTemplate, "name" | "sizes">, safeKey: (k: string) => boolean): { ok: true; input: JobInput } | { ok: false; error: string } {
  const size = tpl.sizes.find((z) => z.key === body.size_key);
  if (!size) return { ok: false, error: "เลือกขนาดก่อน" };
  const rawP = (body.photos ?? {}) as Record<string, unknown>, photos: Record<string, JobPhoto> = {};
  for (const sl of size.slots) {
    const p = rawP[sl.n] as Record<string, unknown> | undefined, key = s(p?.key, 400);
    if (!key) return { ok: false, error: `ยังไม่ได้ใส่${sl.th}` };
    if (!safeKey(key) || key.startsWith("drive:")) return { ok: false, error: `${sl.th} ใช้ไม่ได้ เลือกรูปใหม่จากคลัง` };
    photos[sl.n] = { key, label: s(p?.label, 120) };
  }
  const rawW = (body.words ?? {}) as Record<string, unknown>, words: Record<string, string> = {};
  for (const tx of size.texts) { const v = rawW[tx.id]; if (typeof v === "string" && s(v, 300) && s(v, 300) !== tx.text) words[tx.id] = s(v, 300); }
  if (body.color != null && body.color !== "" && !cleanHex(body.color)) return { ok: false, error: "รหัสสีไม่ถูกต้อง" };
  const color = cleanHex(body.color);
  return { ok: true, input: { title: s(body.title, 80) || tpl.name, project_id: isUuid(body.project_id) ? body.project_id : null, size_key: size.key, photos, words, color: color ? color : null } };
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
