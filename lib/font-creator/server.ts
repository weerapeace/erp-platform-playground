/**
 * สร้างฟอนต์เอง — ตัวช่วยฝั่งเซิร์ฟเวอร์ (ตาราง erp_font_creator_projects / erp_font_creator_glyphs)
 * ใช้ที่: app/api/font-creator/*
 */
import type { supabaseAdmin } from "@/lib/supabase-admin";
import { cleanSets, isKnownChar, type GlyphStatus } from "@/lib/font-creator/glyphs";
import type { FontGlyph, FontProject, GlyphHistory } from "@/lib/font-creator/types";

type Admin = ReturnType<typeof supabaseAdmin>;
export const PROJECTS = "erp_font_creator_projects";
export const GLYPHS = "erp_font_creator_glyphs";
export const PROJECT_SELECT = "id, name, style_desc, style_prompt, style_tags, weight, ref_glyph, sets, test_text, note, created_by_name, updated_by_name, created_at, updated_at, deleted_at, deleted_by_name";
export const GLYPH_SELECT = "ch, status, path, advance, source, ai_options, history, updated_at, updated_by_name";
/** เก็บค่าเดิมย้อนหลังกี่ครั้งต่อตัว */
export const HISTORY_MAX = 20;
/** ความยาว path สูงสุด (กันข้อมูลบวม · ตัวที่ซับซ้อนมากราว 20–40KB) */
export const PATH_MAX = 120_000;

export const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

export function toProject(r: Record<string, unknown>): FontProject {
  return {
    id: String(r.id), name: String(r.name ?? ""), style_desc: (r.style_desc as string | null) ?? null, style_prompt: (r.style_prompt as string | null) ?? null,
    style_tags: Array.isArray(r.style_tags) ? (r.style_tags as string[]) : [], weight: Number(r.weight ?? 400), ref_glyph: (r.ref_glyph as string | null) ?? null,
    sets: cleanSets(r.sets), test_text: (r.test_text as string | null) ?? null, note: (r.note as string | null) ?? null,
    created_by_name: (r.created_by_name as string | null) ?? null, updated_by_name: (r.updated_by_name as string | null) ?? null,
    created_at: String(r.created_at), updated_at: String(r.updated_at),
    deleted_at: (r.deleted_at as string | null) ?? null, deleted_by_name: (r.deleted_by_name as string | null) ?? null,
  };
}

export function toGlyph(r: Record<string, unknown>): FontGlyph {
  const hist = Array.isArray(r.history) ? (r.history as GlyphHistory[]) : [];
  return {
    ch: String(r.ch), status: Math.max(0, Math.min(3, Number(r.status ?? 0))) as GlyphStatus, path: (r.path as string | null) ?? null,
    advance: r.advance == null ? null : Number(r.advance), source: (r.source as string | null) ?? null,
    ai_options: Array.isArray(r.ai_options) ? (r.ai_options as string[]) : [], history_count: hist.length,
    last_why: hist[0]?.why ?? null, updated_at: (r.updated_at as string | null) ?? null, updated_by_name: (r.updated_by_name as string | null) ?? null,
  };
}

/** ข้อมูลโปรเจกต์จากฟอร์ม → แถว (เฉพาะช่องที่ส่งมา) · ผิด = ข้อความ */
export function cleanProjectPatch(b: Record<string, unknown>): { patch: Record<string, unknown>; error?: string } {
  const p: Record<string, unknown> = {};
  const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) || null : null);
  if ("name" in b) { const n = str(b.name, 80); if (!n) return { patch: p, error: "ตั้งชื่อฟอนต์ก่อน" }; p.name = n; }
  if ("style_desc" in b) p.style_desc = str(b.style_desc, 400);
  if ("style_prompt" in b) p.style_prompt = str(b.style_prompt, 600);
  if ("style_tags" in b) p.style_tags = Array.isArray(b.style_tags) ? b.style_tags.map(String).slice(0, 12) : [];
  if ("weight" in b) { const w = Math.round(Number(b.weight) / 100) * 100; if (!(w >= 100 && w <= 900)) return { patch: p, error: "น้ำหนักต้องอยู่ระหว่าง 100–900" }; p.weight = w; }
  if ("ref_glyph" in b) { const g = typeof b.ref_glyph === "string" && isKnownChar(b.ref_glyph) ? b.ref_glyph : null; p.ref_glyph = g; }
  if ("sets" in b) p.sets = cleanSets(b.sets);
  if ("test_text" in b) p.test_text = str(b.test_text, 200);
  if ("note" in b) p.note = str(b.note, 1000);
  return { patch: p };
}

export async function loadProject(admin: Admin, id: string): Promise<FontProject | null> {
  if (!isUuid(id)) return null;
  const { data } = await admin.from(PROJECTS).select(PROJECT_SELECT).eq("id", id).maybeSingle();
  return data ? toProject(data as Record<string, unknown>) : null;
}

export async function loadGlyphRows(admin: Admin, projectId: string, chars?: string[]): Promise<Record<string, unknown>[]> {
  let q = admin.from(GLYPHS).select(GLYPH_SELECT).eq("project_id", projectId);
  if (chars) q = q.in("ch", chars);
  const { data, error } = await q.limit(2000);
  if (error) throw error;
  return (data ?? []) as Record<string, unknown>[];
}

/** แถวเดิม → รายการประวัติ 1 ชิ้น */
export function historyEntry(old: Record<string, unknown> | undefined, by: string | null, why: string): GlyphHistory {
  return {
    at: new Date().toISOString(), by, status: Number(old?.status ?? 0) as GlyphStatus, path: (old?.path as string | null) ?? null,
    advance: old?.advance == null ? null : Number(old.advance), source: (old?.source as string | null) ?? null, why,
  };
}
