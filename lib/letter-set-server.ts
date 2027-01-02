/** 🔤 คลังชุดตัวอักษร (ฝั่งเซิร์ฟเวอร์) — ตาราง studio_letter_sets · กติกา = lib/letter-set */
import type { SupabaseClient } from "@supabase/supabase-js";
import { LETTER_SETS_TABLE, cleanLetterSet, type LetterSetRow } from "@/lib/letter-set";

export const cleanSetName = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
export async function loadLetterSets(admin: SupabaseClient, opts: { ids?: string[]; trash?: boolean } = {}): Promise<LetterSetRow[]> {
  let q = admin.from(LETTER_SETS_TABLE).select("id, brand_id, name, data, created_by, created_at, updated_at, deleted_at");
  if (opts.ids) q = q.in("id", opts.ids);
  else q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[], uids = [...new Set(rows.map((r) => r.created_by).filter((x): x is string => typeof x === "string"))];
  const users = new Map<string, string | null>();
  if (uids.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", uids);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  return rows.flatMap((r) => {
    const set = cleanLetterSet(r.data);
    return set ? [{ id: String(r.id), brand_id: (r.brand_id as string | null) ?? null, name: String(r.name ?? ""), data: set, created_by_name: users.get(String(r.created_by)) ?? null, created_at: String(r.created_at), updated_at: String(r.updated_at), deleted_at: (r.deleted_at as string | null) ?? null }] : [];
  });
}
