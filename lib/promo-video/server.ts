/**
 * สตูดิโอวิดีโอโปรโมท — ตัวช่วยฝั่ง API (ชื่อตาราง · ตรวจ/ทำความสะอาดข้อมูลก่อนบันทึก)
 */
import { PROMO_ASPECTS, PROMO_MAX_ITEMS, PROMO_MAX_SCENES, type PromoItem, type PromoProject, type PromoSceneData } from "./types";

export const PROJECTS = "erp_promo_video_projects";
export const TEMPLATES = "erp_promo_video_templates";
export const PROJECT_SELECT = "id, name, template_key, aspect, items, texts, options, scenes, note, created_by_name, updated_by_name, created_at, updated_at, deleted_at, deleted_by_name";
export const TEMPLATE_SELECT = "id, key, engine, name, name_en, description, description_en, is_system, sort_order";

const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function toProject(r: Record<string, unknown>): PromoProject {
  return {
    ...(r as unknown as PromoProject),
    items: Array.isArray(r.items) ? (r.items as PromoItem[]) : [],
    texts: isObj(r.texts) ? r.texts : {},
    options: isObj(r.options) ? r.options : {},
    scenes: Array.isArray(r.scenes) ? (r.scenes as PromoSceneData[]) : [],
  } as PromoProject;
}

function cleanItems(v: unknown): PromoItem[] | null {
  if (!Array.isArray(v)) return null;
  const out: PromoItem[] = [];
  for (const x of v.slice(0, PROMO_MAX_ITEMS)) {
    if (!isObj(x) || typeof x.sku_id !== "string") continue;
    out.push({
      sku_id: x.sku_id.slice(0, 64), code: str(x.code, 80), name: str(x.name, 200),
      image_key: typeof x.image_key === "string" ? x.image_key.slice(0, 400) : null,
      color: typeof x.color === "string" ? x.color.slice(0, 60) : null,
    });
  }
  return out;
}
function cleanTexts(v: unknown): Record<string, string> | null {
  if (!isObj(v)) return null;
  const out: Record<string, string> = {};
  for (const k of ["title", "subtitle", "price", "old_price", "cta"]) if (k in v) out[k] = str(v[k], 120);
  return out;
}
function cleanOptions(v: unknown): Record<string, unknown> | null {
  if (!isObj(v)) return null;
  const out: Record<string, unknown> = {};
  const hex = (x: unknown) => (typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x) ? x : undefined);
  if (hex(v.bg)) out.bg = hex(v.bg);
  if (hex(v.accent)) out.accent = hex(v.accent);
  if (typeof v.card === "boolean") out.card = v.card;
  if (v.safe === "tiktok" || v.safe === "reels" || v.safe === "off") out.safe = v.safe;
  if (Array.isArray(v.locks)) out.locks = v.locks.filter((k) => ["title", "price", "cta", "items"].includes(k as string)).slice(0, 4);
  if (isObj(v.layout)) {
    const L: Record<string, unknown> = {};
    for (const k of ["title", "price", "cta", "items"]) {
      const p = v.layout[k];
      if (!isObj(p) || !num01(p.x) || !num01(p.y)) continue;
      L[k] = k === "items" && typeof p.s === "number" && p.s >= 0.5 && p.s <= 1.6 ? { x: p.x, y: p.y, s: p.s } : { x: p.x, y: p.y };
    }
    out.layout = L;
  }
  return out;
}

const num01 = (x: unknown): x is number => typeof x === "number" && isFinite(x) && x >= 0 && x <= 1;
const secs = (x: unknown): number | undefined => (typeof x === "number" && isFinite(x) && x >= 0 && x <= 120 ? Math.round(x * 100) / 100 : undefined);

function cleanScenes(v: unknown): PromoSceneData[] | null {
  if (!Array.isArray(v)) return null;
  const out: PromoSceneData[] = [];
  for (const x of v.slice(0, PROMO_MAX_SCENES)) {
    if (!isObj(x)) continue;
    const key = str(x.template_key, 40);
    if (!/^[a-z0-9_-]+$/.test(key)) continue;
    const sc: PromoSceneData = {
      id: str(x.id, 40) || Math.random().toString(36).slice(2, 10),
      template_key: key,
      item_ids: Array.isArray(x.item_ids) ? x.item_ids.filter((i): i is string => typeof i === "string").map((i) => i.slice(0, 64)).slice(0, PROMO_MAX_ITEMS) : null,
      duration: secs(x.duration) ?? null,
    };
    if (isObj(x.timing)) {
      const t = x.timing; const tm: Record<string, unknown> = {};
      for (const k of ["title", "subtitle", "price", "cta"]) { const s = secs(t[k]); if (s != null) tm[k] = s; }
      if (Array.isArray(t.items)) tm.items = t.items.slice(0, PROMO_MAX_ITEMS).map((s) => secs(s) ?? null);
      sc.timing = tm;
    }
    out.push(sc);
  }
  return out;
}

/** รับเฉพาะช่องที่แก้ได้ · คืน error เป็นภาษาคน */
export function cleanProjectPatch(b: Record<string, unknown>, opts: { creating?: boolean } = {}): { patch: Record<string, unknown>; error?: string } {
  const patch: Record<string, unknown> = {};
  if ("name" in b || opts.creating) {
    const n = str(b.name, 120);
    if (!n) return { patch, error: "กรุณาตั้งชื่องาน" };
    patch.name = n;
  }
  if ("template_key" in b) {
    const k = str(b.template_key, 40);
    if (!/^[a-z0-9_-]+$/.test(k)) return { patch, error: "เทมเพลตไม่ถูกต้อง" };
    patch.template_key = k;
  }
  if ("aspect" in b) {
    if (!PROMO_ASPECTS.includes(b.aspect as never)) return { patch, error: "ขนาดวิดีโอไม่ถูกต้อง" };
    patch.aspect = b.aspect;
  }
  if ("items" in b) { const it = cleanItems(b.items); if (!it) return { patch, error: "รายการสินค้าไม่ถูกต้อง" }; patch.items = it; }
  if ("texts" in b) { const t = cleanTexts(b.texts); if (!t) return { patch, error: "ข้อความไม่ถูกต้อง" }; patch.texts = t; }
  if ("options" in b) { const o = cleanOptions(b.options); if (!o) return { patch, error: "ค่าตั้งไม่ถูกต้อง" }; patch.options = o; }
  if ("scenes" in b) { const sc = cleanScenes(b.scenes); if (!sc) return { patch, error: "ข้อมูลฉากไม่ถูกต้อง" }; patch.scenes = sc; }
  if ("note" in b) patch.note = str(b.note, 2000) || null;
  return { patch };
}

/** ช่องที่ "แก้บ่อย" (ข้อความ/สี) ไม่ลง audit ทุกครั้งที่บันทึกอัตโนมัติ — ลงเฉพาะเมื่อชื่อ/เทมเพลต/ขนาด/สินค้าเปลี่ยน */
export const AUDITED_FIELDS = ["name", "template_key", "aspect", "items", "note"];
/** ฉาก: ลง audit เมื่อ "จำนวนฉาก/เทมเพลตของฉาก/สินค้าในฉาก" เปลี่ยน (ไม่ลงตอนเลื่อนจังหวะ/ยืดเวลา ซึ่งบันทึกถี่) */
export const sceneAuditShape = (s: unknown) => (Array.isArray(s) ? s.map((x) => (isObj(x) ? `${x.template_key}:${Array.isArray(x.item_ids) ? x.item_ids.length : "all"}` : "")).join(",") : "");
