/**
 * 🏪 แต่งหน้าร้าน — ตัวเรียก API ฝั่งหน้าจอ (ของกลาง · ใช้ร่วมกับรายการเวอร์ชันและตัวแต่งร้าน)
 * API: /api/storefront-designs · /api/storefront-designs/[id] — คู่มือ docs/storefront-designer.md
 */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { StorefrontBlock } from "@/lib/storefront-blocks";
import type { PlanUse, StorefrontPlanItem } from "@/lib/storefront-plan";

export type StorefrontListItem = {
  id: string; name: string; name_en: string | null; design_date: string; status: string;
  brand_id: string | null; brand_label: string | null; brand_color: string | null;
  campaign_id: string | null; campaign_label: string | null; campaign_start: string | null; campaign_end: string | null;
  platforms_done: Record<string, boolean>; cover_r2_key: string | null;
  block_count: number; block_kinds: string[]; preview_keys: string[];
  created_by_name: string | null; created_at: string; updated_at: string; deleted_at: string | null;
};

export type StorefrontDesign = {
  id: string; name: string; name_en: string | null; design_date: string; status: string;
  brand_id: string | null; brand_label: string | null;
  campaign_id: string | null; campaign_label: string | null; campaign_start: string | null; campaign_end: string | null;
  blocks: StorefrontBlock[]; platforms_done: Record<string, boolean>;
  note: string | null; cover_r2_key: string | null; created_by_name: string | null;
  updated_at: string; deleted_at: string | null;
};
export type StorefrontHistoryItem = { id: string; name: string | null; saved_by_name: string | null; saved_at: string; block_count: number };

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try { res = await apiFetch(url, init); }
  catch { throw new Error(tr("เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง", "Can't connect — please try again")); }
  const j = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || j.error) throw new Error(j.error || (res.status === 403 ? tr("คุณไม่มีสิทธิ์ทำรายการนี้", "You don't have permission for this") : tr("ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง", "Something went wrong — please try again")));
  return j;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const listStorefronts = async (trash = false) => (await call<{ data: StorefrontListItem[] }>(`/api/storefront-designs${trash ? "?trash=1" : ""}`)).data;
export const getStorefront = (id: string) => call<{ data: StorefrontDesign; history: StorefrontHistoryItem[] }>(`/api/storefront-designs/${id}`);
export const createStorefront = async (body: { copy_from?: string; blank?: boolean; blocks?: StorefrontBlock[]; name?: string; name_en?: string; brand_id?: string | null; campaign_id?: string | null }) =>
  (await call<{ id: string }>("/api/storefront-designs", json("POST", body))).id;
export const updateStorefront = (id: string, patch: Partial<Omit<StorefrontDesign, "id">> & { restore?: boolean; restore_history_id?: string }) =>
  call<{ ok: boolean; updated_at?: string }>(`/api/storefront-designs/${id}`, json("PATCH", patch));
export const deleteStorefront = (id: string) => call<{ ok: boolean }>(`/api/storefront-designs/${id}`, { method: "DELETE" });

/** แผนคอนเทนต์ที่ดึงมาเป็นบล็อกได้ (แท็บ "จากแผน") */
export const listStorefrontPlans = async (brandId?: string | null) =>
  (await call<{ data: StorefrontPlanItem[] }>(`/api/storefront-designs/plan-items${brandId ? `?brand_id=${brandId}` : ""}`)).data ?? [];
/** แผนนี้ถูกใช้ในหน้าร้านเวอร์ชันไหนแล้ว */
export const storefrontsOfPlan = async (contentId: string) =>
  (await call<{ used_in?: PlanUse[] }>(`/api/storefront-designs/plan-items?content_id=${contentId}`)).used_in ?? [];

/** ชื่อเวอร์ชันตามภาษา (อังกฤษว่าง = ใช้ไทย) */
export const storefrontName = (t: (th: string, en: string) => string, x: { name: string; name_en: string | null }) =>
  t(x.name || tr("(ไม่มีชื่อ)", "(untitled)"), x.name_en || x.name || "(untitled)");
