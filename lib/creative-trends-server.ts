// ============================================================
// ตัวช่วยฝั่ง server ของโมดูลเทรนด์ — ปะรูปปก (ภาพถ่ายกระดาน) + ชื่อแบรนด์ + % ความครบ
// แยกออกจากไฟล์ route เพราะ Next อนุญาตให้ route file export เฉพาะ handler/config
// ใช้ที่: /api/creative-trends (list/create) และ /api/creative-trends/[id]
// ============================================================
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanTrendRefMeta, trendProgress, TREND_MAX_REFS, type TrendChecklist, type TrendRefMeta } from "@/lib/creative-trends-meta";
import { r2ImageUrl } from "@/lib/r2-image";

export type TrendItem = {
  id: string; title: string; summary: string | null; heat: string;
  brand_id: string | null; brand_name: string | null;
  platforms: string[]; tags: string[]; source_url: string | null;
  start_date: string | null; end_date: string | null;
  checklist: TrendChecklist; done: number; total: number; percent: number; missing_core: string[];
  cover_url: string | null; is_active: boolean; updated_at: string;
  /** ฟอร์มช่องจำกัด (2026-12-06): รูปอ้างอิง r2 key สูงสุด 60 · สี hex 3–5 · "เราจะใช้ยังไง" (summary = "คืออะไร" · start_date = เห็นเมื่อ · end_date = ใช้ได้ถึง) */
  ref_images: string[]; colors: string[]; how_to_use: string | null;
  /** หมวด · โน้ต · ลิงก์ที่มา ของแต่ละรูป (key = r2 key) */
  ref_meta: TrendRefMeta;
  /** ยังใช้ได้ (ไม่เก็บเข้ากรุ และยังไม่เลยวัน "ใช้ได้ถึง") */
  is_valid: boolean;
};

/** คอลัมน์ที่ใช้ทุกจุด (list/get/patch/MCP) */
export const TREND_COLS = "id, title, summary, heat, brand_id, platforms, tags, source_url, start_date, end_date, checklist, is_active, updated_at, ref_images, ref_meta, colors, how_to_use";
export { TREND_MAX_REFS };
export const TREND_MAX_COLORS = 5;

/** วันนี้ (เวลาไทย) YYYY-MM-DD */
export function bkkTodayKey(): string { return new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); }

/** ล้างค่าที่ส่งมา: รูป = r2 key ไม่ซ้ำ ≤60 · สี = #rrggbb ไม่ซ้ำ ≤5 */
export function cleanTrendRefs(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return [...new Set(v.map((x) => String(x ?? "").trim()).filter((x) => x && x.length < 500))].slice(0, TREND_MAX_REFS);
}
export function cleanTrendColors(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  const out: string[] = [];
  for (const x of v) {
    let s = String(x ?? "").trim().toLowerCase(); if (!s) continue;
    if (!s.startsWith("#")) s = `#${s}`;
    if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
    if (/^#[0-9a-f]{6}$/.test(s) && !out.includes(s)) out.push(s);
  }
  return out.slice(0, TREND_MAX_COLORS);
}

type Row = Record<string, unknown>;

/** ปะรูปปก (ภาพถ่ายกระดานของเทรนด์นั้น) + ชื่อแบรนด์ + คิด % ความครบ ให้แต่ละเทรนด์ */
export async function decorateTrends(admin: ReturnType<typeof supabaseAdmin>, rows: Row[]): Promise<TrendItem[]> {
  const ids = rows.map((r) => String(r.id));
  const coverById = new Map<string, string>();
  if (ids.length) {
    const { data: sketches } = await admin.from("erp_canvas_sketches")
      .select("entity_id, preview_r2_key").eq("entity_type", "creative_trend").in("entity_id", ids);
    for (const s of ((sketches ?? []) as { entity_id: string; preview_r2_key: string | null }[])) {
      if (s.preview_r2_key) coverById.set(String(s.entity_id), `/api/r2-image?key=${encodeURIComponent(s.preview_r2_key)}`);
    }
  }
  const brandIds = [...new Set(rows.map((r) => r.brand_id).filter(Boolean).map(String))];
  const brandName = new Map<string, string>();
  if (brandIds.length) {
    const { data: bs } = await admin.from("brands").select("id, name").in("id", brandIds);
    for (const b of ((bs ?? []) as { id: string; name: string }[])) brandName.set(String(b.id), b.name);
  }
  const today = bkkTodayKey();
  return rows.map((r) => {
    const refs = Array.isArray(r.ref_images) ? (r.ref_images as string[]) : [];
    const endDate = (r.end_date as string) ?? null;
    const checklist = (r.checklist ?? {}) as TrendChecklist;
    const p = trendProgress(checklist);
    return {
      id: String(r.id), title: String(r.title ?? ""), summary: (r.summary as string) ?? null,
      heat: String(r.heat ?? "rising"),
      brand_id: (r.brand_id as string) ?? null, brand_name: r.brand_id ? (brandName.get(String(r.brand_id)) ?? null) : null,
      platforms: Array.isArray(r.platforms) ? (r.platforms as string[]) : [],
      tags: Array.isArray(r.tags) ? (r.tags as string[]) : [],
      source_url: (r.source_url as string) ?? null,
      start_date: (r.start_date as string) ?? null, end_date: (r.end_date as string) ?? null,
      checklist, done: p.done, total: p.total, percent: p.percent,
      missing_core: p.missingCore.map((c) => c.key),
      // รูปปก = รูปอ้างอิงรูปแรก (ฟอร์มใหม่) · ไม่มี = ภาพถ่ายกระดานเดิม
      cover_url: refs[0] ? r2ImageUrl(refs[0], 800) : (coverById.get(String(r.id)) ?? null),
      is_active: r.is_active !== false, updated_at: String(r.updated_at ?? ""),
      ref_images: refs, ref_meta: cleanTrendRefMeta(r.ref_meta), colors: Array.isArray(r.colors) ? (r.colors as string[]) : [],
      how_to_use: (r.how_to_use as string) ?? null,
      is_valid: r.is_active !== false && (!endDate || endDate >= today),
    };
  });
}
