// ============================================================
// 🎯 ประเภทงาน (วัตถุประสงค์) ของแผนคอนเทนต์ — เจ้าของเลือก 2026-12-15
//   บอกพนักงานว่างานนี้ "ทำเพื่ออะไร" เช่น สินค้าใหม่ · รีสต็อก · ประกาศทั่วไป
//   คนละเรื่องกับ "ชุดประเภท + ช่องทาง" (รีล/รูป → IG/TikTok) และ "แนวคอนเทนต์" (ไลฟ์สไตล์/รีวิว)
//   ที่เก็บรายการ = ui_config JOB_TYPES_KEY (ใช้ร่วมทั้งทีม · แก้/เรียง/ลบแบบเก็บไว้ก่อน)
//   ที่เก็บต่อแผน = erp_creative_content.job_type (รหัส id ของรายการนี้)
//   ชื่อแผนอัตโนมัติขึ้นต้นด้วยประเภทงาน (autoPlanTitle ใน lib/content-plan-presets)
// ============================================================
import { tr } from "@/lib/lang";

export const JOB_TYPES_KEY = "content_job_types";

export type JobTypeGroup = "product" | "promo" | "brand" | "other";

export type JobType = {
  id: string;
  name: string;
  name_en?: string | null;
  group: JobTypeGroup;
  /** สีจุดบนการ์ดปฏิทิน "#rrggbb" */
  color: string;
  sort_order: number;
  deleted_at?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
};

export const JOB_TYPE_GROUPS: { value: JobTypeGroup; label: string; label_en: string }[] = [
  { value: "product", label: "สินค้า", label_en: "Products" },
  { value: "promo", label: "โปรโมท", label_en: "Promotion" },
  { value: "brand", label: "แบรนด์ / ประกาศ", label_en: "Brand / news" },
  { value: "other", label: "อื่น ๆ", label_en: "Other" },
];

/** รหัสประเภท "สินค้าใหม่" — เลือกรุ่นที่ติดป้าย NEW IN แล้วติ๊กให้เอง */
export const JOB_TYPE_NEW_IN = "new_in";

const D = (id: string, name: string, name_en: string, group: JobTypeGroup, color: string): Omit<JobType, "sort_order"> => ({ id, name, name_en, group, color });
export const DEFAULT_JOB_TYPES: JobType[] = [
  D("new_in", "สินค้าใหม่", "New in", "product", "#10b981"),
  D("restock", "รีสต็อก / กลับมาแล้ว", "Restock", "product", "#14b8a6"),
  D("new_color", "สีใหม่ / แบบใหม่", "New color", "product", "#22c55e"),
  D("pre_order", "พรีออเดอร์", "Pre-order", "product", "#0ea5e9"),
  D("best_seller", "ขายดี", "Best seller", "product", "#f59e0b"),
  D("last_chance", "ใกล้หมด / ชิ้นสุดท้าย", "Last chance", "product", "#f97316"),
  D("spotlight", "โปรโมทสินค้า", "Product spotlight", "promo", "#8b5cf6"),
  D("collection", "โปรโมทคอลเลกชัน", "Collection", "promo", "#a855f7"),
  D("sale", "โปรโมชั่น / ลดราคา", "Sale", "promo", "#ef4444"),
  D("seasonal", "แคมเปญเทศกาล", "Seasonal campaign", "promo", "#ec4899"),
  D("bundle", "เซ็ต / ของแถม", "Bundle / gift", "promo", "#d946ef"),
  D("clearance", "เคลียร์สต็อก", "Clearance", "promo", "#dc2626"),
  D("announcement", "ประกาศทั่วไป", "Announcement", "brand", "#64748b"),
  D("shop_banner", "แบนเนอร์หน้าร้าน", "Shop banner", "brand", "#3b82f6"),
  D("live_teaser", "ไลฟ์ล่วงหน้า", "Live teaser", "brand", "#e11d48"),
  D("review", "รีวิวลูกค้า", "Customer review", "brand", "#eab308"),
  D("giveaway", "แจกของ / กิจกรรม", "Giveaway", "brand", "#f43f5e"),
  D("brand_story", "เล่าเรื่องแบรนด์", "Brand story", "brand", "#6366f1"),
].map((x, i) => ({ ...x, sort_order: i }));

const ID_RE = /^[a-z0-9_-]{1,40}$/i;
const COLOR_RE = /^#[0-9a-f]{6}$/i;
const GROUPS = new Set<JobTypeGroup>(["product", "promo", "brand", "other"]);

/** ตรวจ/ทำความสะอาด 1 ประเภท — ผิดรูป = null */
export function cleanJobType(r: unknown): JobType | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const id = String(o.id ?? "").trim();
  const name = String(o.name ?? "").trim().slice(0, 60);
  if (!ID_RE.test(id) || !name) return null;
  return {
    id, name,
    name_en: typeof o.name_en === "string" && o.name_en.trim() ? o.name_en.trim().slice(0, 60) : null,
    group: GROUPS.has(o.group as JobTypeGroup) ? (o.group as JobTypeGroup) : "other",
    color: typeof o.color === "string" && COLOR_RE.test(o.color) ? o.color.toLowerCase() : "#64748b",
    sort_order: Number.isFinite(Number(o.sort_order)) ? Number(o.sort_order) : 0,
    deleted_at: typeof o.deleted_at === "string" ? o.deleted_at : null,
    updated_at: typeof o.updated_at === "string" ? o.updated_at : null,
    updated_by: typeof o.updated_by === "string" ? o.updated_by : null,
  };
}

/** ค่าจาก ui_config → รายการ · ยังไม่เคยบันทึก = 18 ประเภทเริ่มต้น */
export function normalizeJobTypes(raw: unknown): JobType[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : null;
  if (!list) return DEFAULT_JOB_TYPES.map((x) => ({ ...x }));
  const out: JobType[] = [];
  for (const r of list) { const x = cleanJobType(r); if (x && !out.some((y) => y.id === x.id)) out.push(x); }
  return out.sort((a, b) => a.sort_order - b.sort_order);
}

export const activeJobTypes = (list: JobType[]) => list.filter((x) => !x.deleted_at);
export const jobTypeName = (x: Pick<JobType, "name" | "name_en">) => tr(x.name, x.name_en || x.name);
/** หาประเภทจากรหัส (รวมที่ลบไปแล้ว — แผนเก่ายังแสดงชื่อได้) */
export const findJobType = (list: JobType[], id: string | null | undefined) => (id ? list.find((x) => x.id === id) ?? null : null);
/** รหัสใหม่จากชื่ออังกฤษ (ถ้ามี) ไม่งั้นสุ่ม */
export function newJobTypeId(nameEn?: string | null): string {
  const slug = (nameEn ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  return `${slug || "jt"}_${Math.random().toString(36).slice(2, 6)}`;
}
/** ป้ายการตลาดนี้แปลว่า "สินค้าใหม่" ไหม (NEW IN / New in / สินค้าใหม่) */
export const isNewInLabel = (name: string | null | undefined) => !!name && /new\s*-?\s*in|สินค้าใหม่/i.test(name);
