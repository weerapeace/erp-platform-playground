/**
 * 🎨 Creative Studio — กติกากลางที่เดียว (pure · ใช้ได้ทั้ง API และหน้าเว็บ)
 *   - สถานะโปรเจกต์ + ใครเปลี่ยนเป็นอะไรได้ (STUDIO_STATUSES · canSetStatus)
 *   - ชุดขนาดแพลตฟอร์ม (ค่าเริ่มต้น + cleanSizes) — ชุดจริงเก็บ ui_config key STUDIO_SIZES_KEY แก้ได้ที่ ⚙️ ในหน้า
 *   - cleanProjectBody = ตรวจ/ทำความสะอาดค่าที่ส่งมา (API ใช้ตัวนี้ตัวเดียว)
 *   - duplicateBody = ค่าของโปรเจกต์ใหม่ตอน "ทำซ้ำ"
 * ตาราง: studio_projects (migration 202701041000) · หน้า /tasks/studio · แผน memory ai_creative_studio_plan
 */
import type { Tone } from "@/lib/tone";
import { tr } from "@/lib/lang";

export const STUDIO_VIEW = "studio.view";
export const STUDIO_EDIT = "studio.edit";
export const STUDIO_APPROVE = "studio.approve";
export const STUDIO_MANAGE = "studio.manage";
export const STUDIO_TABLE = "studio_projects";
export const STUDIO_SIZES_KEY = "studio_sizes";

// ─── สถานะ ────────────────────────────────────────────────────────────────
export type StudioStatus = "draft" | "working" | "review" | "approved" | "sent";

export const STUDIO_STATUSES: { key: StudioStatus; th: string; en: string; tone: Tone }[] = [
  { key: "draft", th: "ร่าง", en: "Draft", tone: "neutral" },
  { key: "working", th: "กำลังทำ", en: "In progress", tone: "info" },
  { key: "review", th: "รอตรวจ", en: "Waiting review", tone: "warning" },
  { key: "approved", th: "อนุมัติ", en: "Approved", tone: "success" },
  { key: "sent", th: "ส่งคอนเทนต์แล้ว", en: "Sent to content", tone: "success" },
];

export function isStudioStatus(v: unknown): v is StudioStatus {
  return typeof v === "string" && STUDIO_STATUSES.some((s) => s.key === v);
}

export function statusInfo(s: string) {
  return STUDIO_STATUSES.find((x) => x.key === s) ?? STUDIO_STATUSES[0];
}

/**
 * เปลี่ยนสถานะได้ไหม — "อนุมัติ" และ "ส่งคอนเทนต์แล้ว" ต้องมีสิทธิ์อนุมัติ
 * ตีกลับจาก อนุมัติ/ส่งแล้ว → สถานะอื่น ต้องมีสิทธิ์อนุมัติด้วย (กันงานที่อนุมัติแล้วถูกแก้เงียบ ๆ)
 */
export function canSetStatus(from: StudioStatus, to: StudioStatus, perms: { approve: boolean }): { ok: true } | { ok: false; error: string } {
  if (from === to) return { ok: true };
  const locked = (s: StudioStatus) => s === "approved" || s === "sent";
  if ((locked(to) || locked(from)) && !perms.approve) return { ok: false, error: tr("ต้องมีสิทธิ์อนุมัติงาน Studio ถึงจะเปลี่ยนสถานะนี้ได้", "You need permission to approve Studio work to set this status") };
  if (to === "sent" && from !== "approved") return { ok: false, error: tr("ต้องอนุมัติก่อน ถึงจะส่งเข้าคอนเทนต์ได้", "It must be approved before sending to Content") };
  return { ok: true };
}

// ─── ขนาดแพลตฟอร์ม ─────────────────────────────────────────────────────────
/** เขตปลอดภัย = ส่วนที่ปุ่ม/ชื่อบัญชีของแอปบัง (สัดส่วน 0–0.45 ของแต่ละด้าน) — รอบ 6 ข้อ 5 */
export type SafeZone = { t: number; r: number; b: number; l: number };
export type StudioSize = { key: string; label: string; w: number; h: number; safe?: SafeZone };

/** เขตปลอดภัยของคลิป/สตอรีแนวตั้ง (TikTok · IG story/Reels): บนชื่อบัญชี ~12% · ล่างคำบรรยาย+ปุ่ม ~20% · ขวาปุ่มไลก์ ~12% */
export const VERTICAL_SAFE: SafeZone = { t: 0.12, r: 0.12, b: 0.2, l: 0.04 };

/** รอบ 6 ข้อ 4: ชุดขนาดแพลตฟอร์มเริ่มต้น (หัวหน้าแก้/เรียง/เอาออกได้ที่ ⚙️ — เก็บ ui_config studio_sizes) */
export const DEFAULT_STUDIO_SIZES: StudioSize[] = [
  { key: "shopee", label: "Shopee 1:1", w: 1080, h: 1080 },
  { key: "lazada", label: "Lazada 1:1", w: 1080, h: 1080 },
  { key: "tiktok", label: "TikTok 9:16", w: 1080, h: 1920, safe: VERTICAL_SAFE },
  { key: "ig_post", label: "IG post 4:5", w: 1080, h: 1350 },
  { key: "ig_story", label: "IG story 9:16", w: 1080, h: 1920, safe: VERTICAL_SAFE },
  { key: "web_banner", label: "เว็บแบนเนอร์", w: 1920, h: 600 },
  { key: "line", label: "LINE", w: 1040, h: 1040 },
];

/** ชื่อขนาดตามภาษา — ชุดตั้งต้นที่เป็นไทยมีคำอังกฤษ · ชื่อที่หัวหน้าตั้งเองแสดงตามที่ตั้ง */
export const studioSizeLabel = (s: { label: string }): string => (s.label === "เว็บแบนเนอร์" ? tr(s.label, "Web banner") : s.label);

const clampSafe = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.min(0.45, Math.max(0, Math.round(v * 1000) / 1000)) : 0; };
/** ตรวจเขตปลอดภัย · ทุกด้าน 0 = ไม่มี (คืน undefined) */
export function cleanSafe(raw: unknown): SafeZone | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const z = { t: clampSafe(r.t), r: clampSafe(r.r), b: clampSafe(r.b), l: clampSafe(r.l) };
  return z.t || z.r || z.b || z.l ? z : undefined;
}
/** เขตปลอดภัยของขนาดนี้ (ไม่มี = ทุกด้าน 0) */
export const safeOf = (s: Pick<StudioSize, "safe">): SafeZone => s.safe ?? { t: 0, r: 0, b: 0, l: 0 };

const SIZE_KEY_RE = /^[a-z0-9_-]{1,40}$/;

/** ตรวจชุดขนาด (ใช้ทั้งตอนแอดมินแก้ชุด และสำเนาขนาดในโปรเจกต์) · ผิด = error ภาษาคน */
export function cleanSizes(raw: unknown, opts: { allowEmpty?: boolean } = {}): { ok: true; sizes: StudioSize[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: tr("รูปแบบขนาดไม่ถูกต้อง", "The size format is not valid") };
  if (raw.length > 30) return { ok: false, error: tr("ขนาดได้ไม่เกิน 30 แบบ", "Up to 30 sizes") };
  const out: StudioSize[] = [];
  const seen = new Set<string>();
  for (const it of raw) {
    const r = (it ?? {}) as Record<string, unknown>;
    const label = String(r.label ?? "").trim().slice(0, 60);
    const w = Math.round(Number(r.w)), h = Math.round(Number(r.h));
    let key = String(r.key ?? "").trim().toLowerCase();
    if (!label) return { ok: false, error: tr("ขนาดทุกแบบต้องมีชื่อ", "Every size needs a name") };
    if (!Number.isFinite(w) || !Number.isFinite(h) || w < 50 || h < 50 || w > 10000 || h > 10000) return { ok: false, error: tr(`ขนาด "${label}" ต้องกว้าง/สูง 50–10000 px`, `Size "${label}" must be 50–10000 px wide and high`) };
    if (!SIZE_KEY_RE.test(key)) key = `s${w}x${h}`;
    let k = key, n = 2;
    while (seen.has(k)) k = `${key}_${n++}`;
    seen.add(k);
    const safe = cleanSafe(r.safe);
    out.push(safe ? { key: k, label, w, h, safe } : { key: k, label, w, h });
  }
  if (!out.length && !opts.allowEmpty) return { ok: false, error: tr("เลือกขนาดอย่างน้อย 1 แบบ", "Pick at least 1 size") };
  return { ok: true, sizes: out };
}

/** ค่าที่อ่านจาก ui_config → ชุดขนาด (ว่าง/เสีย = ค่าเริ่มต้น) */
export function sizesFromConfig(value: unknown): StudioSize[] {
  const list = (value as { sizes?: unknown } | null)?.sizes;
  const r = cleanSizes(list);
  return r.ok ? r.sizes : DEFAULT_STUDIO_SIZES;
}

export function sizeText(s: StudioSize): string {
  return `${studioSizeLabel(s)} ${s.w}×${s.h}`;
}

// ─── ตรวจค่าโปรเจกต์ ───────────────────────────────────────────────────────
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/** ช่องที่ผู้ใช้แก้ได้ (สถานะแยกตรวจด้วย canSetStatus ที่ API) */
export const STUDIO_FIELD_LABELS: Record<string, string> = {
  name: "ชื่อโปรเจกต์", brand_id: "แบรนด์", sizes: "ขนาด", parent_sku_ids: "สินค้า",
  creative_task_id: "ใบงาน Creative", status: "สถานะ", cover_r2_key: "รูปปก", note: "โน้ต",
};

export type StudioPatch = Partial<{
  name: string; brand_id: string | null; sizes: StudioSize[]; parent_sku_ids: string[];
  creative_task_id: string | null; status: StudioStatus; cover_r2_key: string | null; note: string | null;
}>;

/**
 * ตรวจ body จากหน้าเว็บ → patch ที่บันทึกได้
 * partial=false (สร้างใหม่) ต้องมีชื่อ + ขนาด ≥1 · partial=true (แก้) ส่งเฉพาะช่องที่แก้
 */
export function cleanProjectBody(body: Record<string, unknown>, partial: boolean): { ok: true; patch: StudioPatch } | { ok: false; error: string } {
  const p: StudioPatch = {};
  const has = (k: string) => Object.prototype.hasOwnProperty.call(body, k);

  if (has("name") || !partial) {
    const name = String(body.name ?? "").trim();
    if (!name) return { ok: false, error: tr("ใส่ชื่อโปรเจกต์ก่อน", "Enter a project name first") };
    if (name.length > 200) return { ok: false, error: tr("ชื่อโปรเจกต์ยาวเกิน 200 ตัวอักษร", "The project name is longer than 200 characters") };
    p.name = name;
  }
  if (has("brand_id")) {
    const v = body.brand_id;
    if (v === null || v === "") p.brand_id = null;
    else if (isUuid(v)) p.brand_id = v;
    else return { ok: false, error: tr("แบรนด์ไม่ถูกต้อง", "The brand is not valid") };
  }
  if (has("sizes") || !partial) {
    const r = cleanSizes(body.sizes ?? []);
    if (!r.ok) return r;
    p.sizes = r.sizes;
  }
  if (has("parent_sku_ids")) {
    const arr = body.parent_sku_ids;
    if (!Array.isArray(arr)) return { ok: false, error: tr("รายการสินค้าไม่ถูกต้อง", "The product list is not valid") };
    const ids = [...new Set(arr.filter(isUuid))];
    if (ids.length !== arr.length && arr.some((x) => !isUuid(x))) return { ok: false, error: tr("รายการสินค้าไม่ถูกต้อง", "The product list is not valid") };
    if (ids.length > 50) return { ok: false, error: tr("ผูกสินค้าได้ไม่เกิน 50 รุ่นต่อโปรเจกต์", "Up to 50 products can be linked to a project") };
    p.parent_sku_ids = ids;
  }
  if (has("creative_task_id")) {
    const v = body.creative_task_id;
    if (v === null || v === "") p.creative_task_id = null;
    else if (isUuid(v)) p.creative_task_id = v;
    else return { ok: false, error: tr("ใบงาน Creative ไม่ถูกต้อง", "The Creative task is not valid") };
  }
  if (has("status")) {
    if (!isStudioStatus(body.status)) return { ok: false, error: tr("สถานะไม่ถูกต้อง", "The status is not valid") };
    p.status = body.status;
  }
  if (has("cover_r2_key")) {
    const v = body.cover_r2_key;
    if (v === null || v === "") p.cover_r2_key = null;
    else if (typeof v === "string" && v.length <= 400) p.cover_r2_key = v;
    else return { ok: false, error: tr("รูปปกไม่ถูกต้อง", "The cover image is not valid") };
  }
  if (has("note")) {
    const v = body.note == null ? "" : String(body.note).trim();
    if (v.length > 2000) return { ok: false, error: tr("โน้ตยาวเกิน 2000 ตัวอักษร", "The note is longer than 2000 characters") };
    p.note = v || null;
  }
  return { ok: true, patch: p };
}

/** ค่าของโปรเจกต์ใหม่ตอนกด "ทำซ้ำ" — เริ่มเป็นร่าง · ชื่อต่อท้าย (สำเนา) · ไม่ติดผู้อนุมัติเดิม */
export function duplicateBody(src: Record<string, unknown>): Record<string, unknown> {
  const name = `${String(src.name ?? "").trim()} (สำเนา)`.slice(0, 200);
  return {
    name,
    brand_id: src.brand_id ?? null,
    sizes: Array.isArray(src.sizes) ? src.sizes : [],
    parent_sku_ids: Array.isArray(src.parent_sku_ids) ? src.parent_sku_ids : [],
    creative_task_id: src.creative_task_id ?? null,
    cover_r2_key: src.cover_r2_key ?? null,
    note: src.note ?? null,
    status: "draft",
    duplicated_from: src.id ?? null,
  };
}

// ─── ตัวกรองหน้ารายการ ─────────────────────────────────────────────────────
export type StudioListRow = {
  id: string; name: string; brand_id: string | null; brand_name: string | null; status: StudioStatus;
  sizes: StudioSize[]; products: { id: string; code: string; name: string; image_key: string | null }[];
  creative_task: { id: string; task_no: string | null; title: string } | null;
  cover_key: string | null; created_by: string | null; created_by_name: string | null;
  note: string | null; updated_at: string; deleted_at: string | null;
};

export function filterProjects(rows: StudioListRow[], f: { q?: string; brandId?: string; status?: string; mineId?: string | null }): StudioListRow[] {
  const q = (f.q ?? "").trim().toLowerCase();
  return rows.filter((r) => {
    if (f.brandId && r.brand_id !== f.brandId) return false;
    if (f.status && r.status !== f.status) return false;
    if (f.mineId && r.created_by !== f.mineId) return false;
    if (!q) return true;
    const hay = [r.name, r.brand_name, r.creative_task?.task_no, r.creative_task?.title, ...r.products.flatMap((p) => [p.code, p.name])]
      .filter(Boolean).join(" ").toLowerCase();
    return q.split(/\s+/).every((t) => hay.includes(t));
  });
}

// ─── รอบ 7 ข้อ 6: บทเรียน "ทำรูปโปรใน Creative Studio" ในศูนย์เรียนรู้ (erp_help_guides kind=lesson) ───
export const STUDIO_LESSON_ID = "21649cb0-a714-424c-8521-0c3970ef07f8";
/** ลิงก์บทเรียน ตรงขั้นที่เกี่ยว (1–8) */
export const studioLessonHref = (step?: number) => `/misc/learn?lesson=${STUDIO_LESSON_ID}${step ? `&step=${step}` : ""}`;
