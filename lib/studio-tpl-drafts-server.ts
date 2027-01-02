/** 🗂 ดราฟต์ย่อยของเทมเพลต Photoshop — อ่านฝั่งเซิร์ฟเวอร์ · ใช้กับ /api/studio/tpl-drafts เท่านั้น */
import type { SupabaseClient } from "@supabase/supabase-js";
import { userNames } from "@/lib/studio-psd-templates-server";
import { TPL_DRAFTS_TABLE, type TplDraftRow } from "@/lib/studio-tpl-drafts";

type Row = Record<string, unknown>;
const LIST = "id, template_code, name, thumb, rev, created_by, updated_by, updated_at, deleted_at";
export async function loadTplDrafts(admin: SupabaseClient, opts: { id?: string; code?: string; trash?: boolean }): Promise<TplDraftRow[]> {
  let q = admin.from(TPL_DRAFTS_TABLE).select(LIST);
  if (opts.id) q = q.eq("id", opts.id); else q = q.eq("template_code", opts.code ?? "").eq("is_active", !opts.trash);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as unknown as Row[], u = await userNames(admin, [...new Set(rows.flatMap((r) => [r.created_by, r.updated_by]).filter((x): x is string => typeof x === "string"))]);
  return rows.map((r) => ({ id: String(r.id), template_code: String(r.template_code), name: String(r.name), thumb: typeof r.thumb === "string" ? r.thumb : null, rev: Number(r.rev) || 1, created_by_name: u.get(String(r.created_by)) || null, updated_by_name: u.get(String(r.updated_by)) || null, updated_at: String(r.updated_at), deleted_at: typeof r.deleted_at === "string" ? r.deleted_at : null }));
}
/** จำนวนดราฟต์ต่อรหัสเทมเพลต (ป้ายบนการ์ด) */
export async function countTplDrafts(admin: SupabaseClient): Promise<Record<string, number>> {
  const { data, error } = await admin.from(TPL_DRAFTS_TABLE).select("template_code").eq("is_active", true).limit(1000);
  if (error) throw new Error(error.message);
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { template_code: string }[]) out[r.template_code] = (out[r.template_code] ?? 0) + 1;
  return out;
}
