/**
 * คลังของแต่งของสตูดิโอวิดีโอโปรโมท — ส่วน pure (เจ้าของเลือก 2026-12-16 · แบบ A + ข้อเสนอ 1-8)
 *   ชิ้นที่ Claude วาด / แยกชิ้น บันทึกแยกหมวดใหญ่ 5 หมวด (ตามประเภทตอนวาด) + หมวดย่อยตั้งเอง (ชื่อไทย+อังกฤษ)
 *   แสดงในแท็บของแผงซ้ายตามหมวด: ป้ายราคา→ป้าย · สติกเกอร์→สติกเกอร์ · ตัวหนังสือ→ข้อความ · กรอบ/ริบบิ้น + พื้นหลัง→กรอบ+พื้นหลัง
 *   ตาราง erp_promo_video_elements / erp_promo_video_element_cats · API /api/promo-video/library · หน้าจอ app/marketing/promo-video/element-library.tsx
 */
import { EL_LOOPS, type ElLoop, type PromoElement } from "@/lib/promo-video/elements";
import { SVG_ART_KINDS, isSvgArtKind, sanitizeSvg, type SvgArtKind } from "@/lib/promo-video/svg-art";

export const LIB_ITEMS = "erp_promo_video_elements";
export const LIB_CATS = "erp_promo_video_element_cats";
export const LIB_ITEM_SELECT = "id, kind, cat_id, name, name_en, image_key, svg, loop, w, h, scope, source, created_by, created_by_name, updated_at, deleted_at";
export const LIB_CAT_SELECT = "id, kind, name, name_en, sort_order, deleted_at";
export const LIB_MAX_ITEMS = 2000;

export type LibKind = SvgArtKind;
export type LibScope = "team" | "me";
export type LibItem = {
  id: string; kind: LibKind; cat_id: string | null; name: string; name_en: string | null; image_key: string;
  svg: string | null; loop: ElLoop | null; w: number | null; h: number | null; scope: LibScope; source: string | null;
  created_by: string | null; created_by_name: string | null; updated_at: string; deleted_at: string | null;
};
export type LibCat = { id: string; kind: LibKind; name: string; name_en: string | null; sort_order: number; deleted_at: string | null };

/** หมวดใหญ่ → แท็บในแผงซ้าย */
export const LIB_TAB: Record<LibKind, "badge" | "sticker" | "text" | "frame"> = { price: "badge", sticker: "sticker", text: "text", frame: "frame", pattern: "frame" };
export const libKindsOfTab = (tab: string): LibKind[] => (Object.keys(LIB_TAB) as LibKind[]).filter((k) => LIB_TAB[k] === tab);
export const libKindLabel = (k: LibKind): [string, string] => { const x = SVG_ART_KINDS.find((s) => s.key === k)!; return [x.th, x.en]; };

const str = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n > 0 && n <= 1.5 ? Math.round(n * 1000) / 1000 : null; };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ตรวจค่าชิ้นก่อนบันทึก (สร้าง = ต้องมี kind, name, image_key) */
export function cleanLibItem(b: Record<string, unknown>, creating: boolean): { patch: Record<string, unknown>; error?: string } {
  const p: Record<string, unknown> = {};
  if (creating || b.kind !== undefined) { if (!isSvgArtKind(b.kind)) return { patch: p, error: "หมวดไม่ถูกต้อง" }; p.kind = b.kind; }
  if (creating || b.name !== undefined) { const n = str(b.name, 60); if (!n) return { patch: p, error: "ตั้งชื่อชิ้นก่อน" }; p.name = n; }
  if (b.name_en !== undefined) p.name_en = str(b.name_en, 60) || null;
  if (creating || b.image_key !== undefined) { const k = str(b.image_key, 400); if (!k || /^https?:/i.test(k)) return { patch: p, error: "ไม่มีรูปของชิ้นนี้" }; p.image_key = k; }
  if (creating) {
    p.source = ["claude", "split", "gemini"].includes(String(b.source)) ? b.source : null;
  }
  if (b.cat_id !== undefined) p.cat_id = typeof b.cat_id === "string" && UUID_RE.test(b.cat_id) ? b.cat_id : null;
  if (b.svg !== undefined) p.svg = b.svg ? sanitizeSvg(b.svg) : null;
  if (b.loop !== undefined) p.loop = (EL_LOOPS as readonly string[]).includes(String(b.loop)) && b.loop !== "none" ? b.loop : null;
  if (b.w !== undefined) p.w = num(b.w);
  if (b.h !== undefined) p.h = num(b.h);
  if (creating || b.scope !== undefined) p.scope = b.scope === "me" ? "me" : "team";
  return { patch: p };
}

export function cleanLibCat(b: Record<string, unknown>, creating: boolean): { patch: Record<string, unknown>; error?: string } {
  const p: Record<string, unknown> = {};
  if (creating) { if (!isSvgArtKind(b.kind)) return { patch: p, error: "หมวดไม่ถูกต้อง" }; p.kind = b.kind; }
  if (creating || b.name !== undefined) { const n = str(b.name, 40); if (!n) return { patch: p, error: "ตั้งชื่อหมวดย่อยก่อน" }; p.name = n; }
  if (b.name_en !== undefined) p.name_en = str(b.name_en, 40) || null;
  if (b.sort_order !== undefined && Number.isFinite(Number(b.sort_order))) p.sort_order = Math.round(Number(b.sort_order));
  return { patch: p };
}

/** ชิ้นในคลัง → ชิ้นอิสระในฉาก (ใช้ขนาด/ท่าขยับที่บันทึกไว้ · พื้นหลัง = เต็มจอ) */
export function libToElement(it: Pick<LibItem, "kind" | "image_key" | "name" | "loop" | "w" | "h">): Omit<PromoElement, "id"> {
  const full = it.kind === "pattern";
  return {
    kind: "image", image_key: it.image_key, name: it.name.slice(0, 30),
    x: 0.5, y: full ? 0.5 : 0.35, w: full ? 1 : it.w ?? 0.4, h: full ? 1 : it.h ?? 0.25,
    anim: full ? "fade" : "pop", at: full ? 0 : 0.2, ...(it.loop ? { loop: it.loop } : {}),
  };
}

/** ค้นในคลัง (ชื่อไทย/อังกฤษ/หมวดย่อย) */
export function searchLib(items: LibItem[], cats: LibCat[], q: string): LibItem[] {
  const s = q.trim().toLowerCase(); if (!s) return [];
  const catName = new Map(cats.map((c) => [c.id, `${c.name} ${c.name_en ?? ""}`.toLowerCase()]));
  return items.filter((i) => `${i.name} ${i.name_en ?? ""} ${i.cat_id ? catName.get(i.cat_id) ?? "" : ""}`.toLowerCase().includes(s));
}

/** เรียง: ติดดาวก่อน แล้วใหม่สุด */
export const sortLib = (items: LibItem[], starred: readonly string[]) => {
  const st = new Set(starred);
  return [...items].sort((a, b) => Number(st.has(b.id)) - Number(st.has(a.id)) || b.updated_at.localeCompare(a.updated_at));
};
