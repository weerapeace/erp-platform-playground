/**
 * สตูดิโอวิดีโอโปรโมท — ตัวช่วยฝั่ง API (ชื่อตาราง · ตรวจ/ทำความสะอาดข้อมูลก่อนบันทึก)
 */
import { cleanSceneFx, isCatalogKey } from "./motion-catalog";
import { cleanElements } from "./elements";
import { cleanReveal } from "@/lib/studio-reveal";
import { cleanScene } from "@/lib/studio-scene";
import { PROMO_ASPECTS, PROMO_MAX_ITEMS, PROMO_MAX_SCENES, type PromoItem, type PromoProject, type PromoSceneData } from "./types";

export const PROJECTS = "erp_promo_video_projects";
export const TEMPLATES = "erp_promo_video_templates";
export const PROJECT_SELECT = "id, name, template_key, aspect, items, texts, options, scenes, note, album_id, caption, created_by_name, updated_by_name, created_at, updated_at, deleted_at, deleted_by_name";
export const MOTIONS = "erp_promo_video_motions";
export const MOTION_SELECT = "id, name, name_en, base, params, sort_order, created_by_name, updated_at, deleted_at";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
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
      cutout_key: typeof x.cutout_key === "string" && x.cutout_key ? x.cutout_key.slice(0, 400) : null,
    });
  }
  return out;
}
function cleanTexts(v: unknown): Record<string, string> | null {
  if (!isObj(v)) return null;
  const out: Record<string, string> = {};
  for (const k of ["title", "subtitle", "price", "old_price", "cta", "brand", "hl1", "hl2", "hl3"]) if (k in v) out[k] = str(v[k], 120);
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
  if (Array.isArray(v.sizes)) out.sizes = PROMO_ASPECTS.filter((a) => (v.sizes as unknown[]).includes(a));
  if (typeof v.autoAlbum === "boolean") out.autoAlbum = v.autoAlbum;
  if (v.brandId === null || isUuid(v.brandId)) out.brandId = v.brandId;
  if (v.festival === null || (typeof v.festival === "string" && /^[a-z0-9_-]{1,30}$/.test(v.festival))) out.festival = v.festival;
  if (isObj(v.reveal)) out.reveal = cleanReveal(v.reveal);
  if (isObj(v.scene)) out.scene = cleanScene(v.scene);
  if (v.sfx === null) out.sfx = null;
  else if (isObj(v.sfx)) out.sfx = { on: v.sfx.on === true, volume: typeof v.sfx.volume === "number" && isFinite(v.sfx.volume) ? Math.max(0, Math.min(1, v.sfx.volume)) : 0.6 };
  if (v.music === null) out.music = null;
  else if (isObj(v.music) && typeof v.music.key === "string" && v.music.key) {
    const m = v.music; const key = v.music.key as string; const n = (x: unknown, a: number, b: number, d: number) => (typeof x === "number" && isFinite(x) ? Math.max(a, Math.min(b, x)) : d);
    out.music = {
      key: key.slice(0, 400), name: str(m.name, 120) || "music", volume: n(m.volume, 0, 1, 0.8), offset: n(m.offset, 0, 600, 0), duration: n(m.duration, 0, 600, 0),
      bpm: typeof m.bpm === "number" && m.bpm >= 40 && m.bpm <= 240 ? Math.round(m.bpm * 10) / 10 : null,
      beats: Array.isArray(m.beats) ? m.beats.filter((b): b is number => typeof b === "number" && isFinite(b) && b >= 0).slice(0, 600).map((b) => Math.round(b * 1000) / 1000) : [],
    };
  }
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
    if (typeof x.motion === "string" && /^(c:[0-9a-f-]{36}|[a-z_]{2,20})$/.test(x.motion)) sc.motion = x.motion;
    const fx = cleanSceneFx(x.fx); if (fx) sc.fx = fx;
    const els = cleanElements(x.elements); if (els?.length) sc.elements = els;
    if (isObj(x.item_fx)) {   // ท่าเข้า/ออกรายชิ้น (lib/promo-video/item-fx.ts)
      const keyOk = (k: unknown): k is string => typeof k === "string" && /^(c:[0-9a-f-]{36}|[a-z_]{2,20})$/.test(k);
      const ifx: Record<string, { in?: string; out?: string; out_at?: number }> = {};
      for (const [sku, v] of Object.entries(x.item_fx).slice(0, PROMO_MAX_ITEMS * 2)) {
        if (!isObj(v) || sku.length > 64) continue;
        const o: { in?: string; out?: string; out_at?: number } = {};
        if (keyOk(v.in)) o.in = v.in;
        if (keyOk(v.out)) o.out = v.out;
        const at = secs(v.out_at); if (at != null) o.out_at = at;
        if (Object.keys(o).length) ifx[sku] = o;
      }
      if (Object.keys(ifx).length) sc.item_fx = ifx;
    }
    if (isObj(x.timing)) {
      const t = x.timing; const tm: Record<string, unknown> = {};
      for (const k of ["title", "subtitle", "price", "cta", "out", "loop", "deco"]) { const s = secs(t[k]); if (s != null) tm[k] = s; }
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
  if ("caption" in b) patch.caption = str(b.caption, 5000) || null;
  if ("album_id" in b) {
    if (b.album_id !== null && !isUuid(b.album_id)) return { patch, error: "อัลบั้มไม่ถูกต้อง" };
    patch.album_id = b.album_id;
  }
  return { patch };
}

/** ช่องที่ "แก้บ่อย" (ข้อความ/สี) ไม่ลง audit ทุกครั้งที่บันทึกอัตโนมัติ — ลงเฉพาะเมื่อชื่อ/เทมเพลต/ขนาด/สินค้าเปลี่ยน */
export const AUDITED_FIELDS = ["name", "template_key", "aspect", "items", "note", "album_id"];
/** ฉาก: ลง audit เมื่อ "จำนวนฉาก/เทมเพลตของฉาก/สินค้าในฉาก" เปลี่ยน (ไม่ลงตอนเลื่อนจังหวะ/ยืดเวลา ซึ่งบันทึกถี่) */
export const sceneAuditShape = (s: unknown) => (Array.isArray(s) ? s.map((x) => (isObj(x) ? `${x.template_key}:${Array.isArray(x.item_ids) ? x.item_ids.length : "all"}` : "")).join(",") : "");

/** ท่าเคลื่อนไหวที่ผู้ใช้บันทึก — ตรวจก่อนบันทึก */
export function cleanMotionPatch(b: Record<string, unknown>, creating = false): { patch: Record<string, unknown>; error?: string } {
  const patch: Record<string, unknown> = {};
  if ("name" in b || creating) { const n = str(b.name, 60); if (!n) return { patch, error: "กรุณาตั้งชื่อท่า" }; patch.name = n; }
  if ("name_en" in b) patch.name_en = str(b.name_en, 60) || null;
  if ("base" in b || creating) {
    const k = str(b.base, 20);
    if (!isCatalogKey(k)) return { patch, error: "ท่าตั้งต้นไม่ถูกต้อง" };
    patch.base = k;
  }
  if ("params" in b) {
    const p = isObj(b.params) ? b.params : {};
    const n = (x: unknown, a: number, c: number, d: number) => (typeof x === "number" && isFinite(x) ? Math.max(a, Math.min(c, Math.round(x * 100) / 100)) : d);
    patch.params = { speed: n(p.speed, 0.4, 2.5, 1), overshoot: n(p.overshoot, 0, 2.5, 1), dir: ["up", "down", "left", "right"].includes(p.dir as string) ? p.dir : "up" };
  }
  if ("sort_order" in b && typeof b.sort_order === "number") patch.sort_order = Math.round(b.sort_order);
  return { patch };
}

/* ───────── สไตล์ท่าประจำแบรนด์ (ข้อเสนอข้อ 7) — ui_config ───────── */
export const BRAND_STYLE_KEY = "promo_video_brand_styles";
export type BrandMotionStyle = { motion: string | null; fx: import("./motion-catalog").PromoSceneFx | null; note?: string; updated_at?: string; updated_by_name?: string | null };
type UiAdmin = ReturnType<typeof import("@/lib/supabase-admin").supabaseAdmin>;
export async function loadBrandStyles(admin: UiAdmin): Promise<Record<string, BrandMotionStyle>> {
  const { data, error } = await admin.from("ui_config").select("value").eq("key", BRAND_STYLE_KEY).maybeSingle();
  if (error) throw new Error("load brand styles");
  const v = (data as { value?: unknown } | null)?.value;
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, BrandMotionStyle>) : {};
}
/** ตรวจสไตล์ที่ส่งมา (ท่าต้องอยู่ในคลัง · ท่าของฉัน c:uuid ไม่รับ เพราะลบได้ภายหลัง) */
export function cleanBrandStyle(v: unknown): BrandMotionStyle | null {
  if (!v || typeof v !== "object") return null;
  const x = v as Record<string, unknown>;
  const motion = typeof x.motion === "string" && isCatalogKey(x.motion) ? x.motion : null;
  const fx = cleanSceneFx(x.fx, false) ?? null;
  if (!motion && !fx) return null;
  const note = typeof x.note === "string" ? x.note.trim().slice(0, 200) : "";
  return { motion, fx, ...(note ? { note } : {}) };
}
export async function loadBrandStyle(admin: UiAdmin, brandId: string | null): Promise<BrandMotionStyle | null> {
  if (!brandId) return null;
  return (await loadBrandStyles(admin).catch(() => ({} as Record<string, BrandMotionStyle>)))[brandId] ?? null;
}
