/** 🎭 ตัวเปิดฉากที่เก็บไว้ใช้ซ้ำ (ฝั่งเซิร์ฟเวอร์) — ตาราง studio_scene_openers · กติกา = lib/studio-opener */
import type { SupabaseClient } from "@supabase/supabase-js";
import { OPENERS_TABLE, cleanOpener, type OpenerRow } from "@/lib/studio-opener";

export const cleanOpenerName = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
export async function loadOpeners(admin: SupabaseClient, opts: { ids?: string[]; trash?: boolean } = {}): Promise<OpenerRow[]> {
  let q = admin.from(OPENERS_TABLE).select("id, name, name_en, data, created_by, updated_at, deleted_at");
  if (opts.ids) q = q.in("id", opts.ids); else q = opts.trash ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
  const { data, error } = await q.order("updated_at", { ascending: false }).limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Record<string, unknown>[], uids = [...new Set(rows.map((r) => r.created_by).filter((x): x is string => typeof x === "string"))], users = new Map<string, string | null>();
  if (uids.length) {
    const { data: u } = await admin.from("user_profiles").select("id, display_name, username").in("id", uids);
    for (const x of (u ?? []) as { id: string; display_name: string | null; username: string | null }[]) users.set(x.id, x.display_name || x.username || null);
  }
  return rows.map((r) => ({ id: String(r.id), name: String(r.name ?? ""), name_en: String(r.name_en ?? ""), data: cleanOpener(r.data), created_by_name: users.get(String(r.created_by)) ?? null, updated_at: String(r.updated_at), deleted_at: (r.deleted_at as string | null) ?? null }));
}
