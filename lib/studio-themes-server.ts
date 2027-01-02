/** 🎨 ธีมประจำ — อ่านข้อมูลฝั่งเซิร์ฟเวอร์ (/api/studio/themes · /api/studio/psd-jobs) */
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/lib/creative-studio";
import { THEMES_TABLE, cleanTemplateCodes, cleanTheme, mergeTheme, type AppliedTheme, type StudioTheme } from "@/lib/studio-themes";

type Row = Record<string, unknown>;
export function rowToTheme(r: Row): StudioTheme | null {
  const c = cleanTheme(r);
  return c.ok ? { ...c.theme, template_codes: cleanTemplateCodes(r.template_codes), id: r.id as string, created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: typeof r.deleted_at === "string" ? r.deleted_at : null } : null;
}
export async function loadThemes(admin: SupabaseClient, opts: { ids?: string[]; trash?: boolean } = {}): Promise<StudioTheme[]> {
  let q = admin.from(THEMES_TABLE).select("*");
  q = opts.ids ? q.in("id", opts.ids) : q.eq("is_active", !opts.trash);
  const { data, error } = await q.order("kind").order("name").limit(500);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map(rowToTheme).filter((x): x is StudioTheme => !!x);
}
/** เลือกธีมมาเป็น id → สำเนาค่าที่ใช้จริง · ธีมถูกลบ/ผิดชนิด = บอกให้เลือกใหม่ */
export async function resolveJobTheme(admin: SupabaseClient, body: Record<string, unknown>): Promise<{ ok: true; theme: AppliedTheme | null } | { ok: false; error: string }> {
  const brand = body.brand_theme_id || null, fest = body.festival_id || null, ids = [brand, fest].filter(isUuid) as string[];
  if (!brand && !fest) return { ok: true, theme: null };
  const list = ids.length ? (await loadThemes(admin, { ids })).filter((x) => !x.deleted_at) : [];
  const b = list.find((x) => x.id === brand && x.kind === "brand") ?? null, f = list.find((x) => x.id === fest && x.kind === "festival") ?? null;
  if ((brand && !b) || (fest && !f)) return { ok: false, error: "ธีมที่เลือกถูกลบไปแล้ว เลือกธีมใหม่" };
  return { ok: true, theme: mergeTheme(b, f) };
}
