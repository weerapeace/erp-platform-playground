// ============================================================
// 🧩 ชุดสำเร็จรูป "ประเภท + ช่องทาง" ของป๊อปเพิ่มแผน (ปฏิทินคอนเทนต์) — เจ้าของเลือก 2026-12-15
//   เช่น โปรโมทวิดีโอ = Reel/Short → Instagram · TikTok · Facebook · X (+ เวลาโพสต์แนะนำ 19:00)
//   ที่เก็บ = ui_config PLAN_PRESETS_KEY (ใช้ร่วมทั้งทีม · ไม่มีตารางใหม่) · API /api/content-calendar/plan-presets
//   ชุดเริ่มต้น 4 ชุด = ค่าเริ่มเมื่อยังไม่เคยบันทึก — บันทึกครั้งแรกแล้วกลายเป็นแถวแก้/ลบได้ทั้งหมด
//   ลบ = เก็บไว้ก่อน (deleted_at) กู้คืนได้
// ใช้ร่วม: ป๊อป (app/tasks/content-calendar/plan-cards) · API (ตรวจ/บันทึก)
// ============================================================

export const PLAN_PRESETS_KEY = "content_plan_presets";

export type PlanPreset = {
  id: string;
  name: string;
  name_en?: string | null;
  post_types: string[];
  platforms: string[];
  /** เวลาโพสต์แนะนำ "HH:MM" (ว่าง = ใช้เวลาแนะนำของระบบ) */
  time?: string | null;
  /** ประเภทงานที่ชุดนี้ตั้งให้ (lib/content-job-types) — ว่าง = ไม่เปลี่ยนประเภทงานตอนเลือกชุด */
  job_type?: string | null;
  sort_order: number;
  deleted_at?: string | null;
  updated_at?: string | null;
  updated_by?: string | null;
};

export const DEFAULT_PLAN_PRESETS: PlanPreset[] = [
  { id: "video", name: "โปรโมทวิดีโอ", name_en: "Promo video", post_types: ["reel"], platforms: ["instagram", "tiktok", "facebook", "x"], time: "19:00", sort_order: 0 },
  { id: "photo", name: "โพสต์รูปสินค้า", name_en: "Product photo post", post_types: ["image", "album"], platforms: ["facebook", "instagram", "line_oa"], time: null, sort_order: 1 },
  { id: "story", name: "สตอรี่", name_en: "Story", post_types: ["story"], platforms: ["instagram", "facebook"], time: null, sort_order: 2 },
  { id: "live", name: "ไลฟ์ขาย", name_en: "Live selling", post_types: ["live"], platforms: ["tiktok", "facebook", "shopee"], time: null, sort_order: 3 },
];

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const CODE_RE = /^[a-z0-9_-]{1,40}$/i;
const strArr = (v: unknown, max: number) => Array.isArray(v) ? Array.from(new Set(v.filter((x): x is string => typeof x === "string" && CODE_RE.test(x)))).slice(0, max) : [];

/** แปลงค่าจาก ui_config เป็นรายการชุด — ยังไม่เคยบันทึก (null/ว่าง) = ชุดเริ่มต้น */
export function normalizePlanPresets(raw: unknown): PlanPreset[] {
  const list = raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : null;
  if (!list) return DEFAULT_PLAN_PRESETS.map((p) => ({ ...p }));
  const out: PlanPreset[] = [];
  for (const r of list) {
    const p = cleanPreset(r);
    if (p && !out.some((x) => x.id === p.id)) out.push(p);
  }
  return out.sort((a, b) => a.sort_order - b.sort_order);
}

/** ตรวจ/ทำความสะอาด 1 ชุด — ผิดรูป = null */
export function cleanPreset(r: unknown): PlanPreset | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const id = String(o.id ?? "").trim();
  const name = String(o.name ?? "").trim().slice(0, 60);
  if (!id || !/^[a-z0-9_-]{1,40}$/i.test(id) || !name) return null;
  const time = typeof o.time === "string" && TIME_RE.test(o.time) ? o.time : null;
  return {
    id, name, name_en: typeof o.name_en === "string" && o.name_en.trim() ? o.name_en.trim().slice(0, 60) : null,
    post_types: strArr(o.post_types, 6), platforms: strArr(o.platforms, 20), time,
    job_type: typeof o.job_type === "string" && CODE_RE.test(o.job_type) ? o.job_type : null,
    sort_order: Number.isFinite(Number(o.sort_order)) ? Number(o.sort_order) : 0,
    deleted_at: typeof o.deleted_at === "string" ? o.deleted_at : null,
    updated_at: typeof o.updated_at === "string" ? o.updated_at : null,
    updated_by: typeof o.updated_by === "string" ? o.updated_by : null,
  };
}

export const activePresets = (list: PlanPreset[]) => list.filter((p) => !p.deleted_at);

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** ชุดที่ตรงกับประเภท+ช่องทางนี้ (ช่องทางเทียบเฉพาะที่เปิดใช้ — ชุดอาจมีช่องทางที่ปิดไปแล้ว) · ไม่ตรง = null (กำหนดเอง) */
export function matchPreset(list: PlanPreset[], postTypes: string[], platforms: string[], enabled?: string[]): PlanPreset | null {
  if (!postTypes.length && !platforms.length) return null;
  for (const p of activePresets(list)) {
    const plats = enabled ? p.platforms.filter((x) => enabled.includes(x)) : p.platforms;
    if (sameSet(p.post_types, postTypes) && sameSet(plats, platforms)) return p;
  }
  return null;
}

export type TitleProduct = { code: string; name: string };

/** ชื่อแผนอัตโนมัติ = ชื่อชุด/ประเภท + สินค้า (แบบ A: หลายตัว = ตัวแรก + อีก N รุ่น) */
export function autoPlanTitle(head: string, products: TitleProduct[], lang: "th" | "en" = "th"): string {
  const h = head.trim();
  const first = products[0];
  if (!first) return h;
  const p = [first.code, first.name && first.name !== first.code ? first.name : ""].filter(Boolean).join(" ");
  const more = products.length > 1 ? (lang === "en" ? ` + ${products.length - 1} more` : ` + อีก ${products.length - 1} รุ่น`) : "";
  return [h, p + more].filter(Boolean).join(" · ");
}

/** ชื่อสำรองเมื่อไม่ได้เลือกทั้งประเภทงานและสินค้า = ประเภทโพสต์ + วันที่ เช่น "Reel 05/01" (วันที่ "YYYY-MM-DD" · ว่าง = ไม่ใส่) */
export function fallbackPlanTitle(kind: string, date: string, lang: "th" | "en" = "th"): string {
  const m = /^\d{4}-(\d{2})-(\d{2})/.exec(date);
  return [kind.trim() || (lang === "en" ? "Content" : "คอนเทนต์"), m ? `${m[2]}/${m[1]}` : ""].filter(Boolean).join(" ");
}

export const newPresetId = () => `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
