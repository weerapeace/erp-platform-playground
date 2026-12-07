// ============================================================
// 📌 แผนโปรโมท — ตัวเรียก API ฝั่งหน้าเว็บ (แผงแผนในหน้าวางแผน · แถบแผนบนปฏิทินคอนเทนต์ · ลิ้นชักแผน)
// API: /api/content-plan-items* (ตรรกะกลาง lib/content-plan-items-server — ทางเดียวกับเครื่องมือ AI)
// ============================================================
import { apiFetch } from "@/lib/api";
import { invalidateSWR } from "@/lib/swr-lite";
import type { PlanItem } from "@/lib/content-plan-items-server";
import type { ModelSalesStock } from "@/lib/model-sales-stock-server";

export type { PlanItem, ModelSalesStock };
/** คีย์แคชกลางของแผน (ล้างทุกครั้งที่แก้ → แผง/แถบ/ลิ้นชักโหลดใหม่พร้อมกัน) */
export const PLAN_ITEMS_SWR = "content-plan-items";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await apiFetch(url, init?.body ? { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } } : init);
  let j: Record<string, unknown> = {};
  try { j = await r.json(); } catch { /* ไม่มี body */ }
  if (!r.ok || j.error) throw new Error(typeof j.error === "string" && j.error ? j.error : "ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง");
  return j as T;
}
/** แก้แผนแล้ว → แผง/แถบ/ลิ้นชักแผน + ช่องเลือกแคมเปญในโพสต์/งาน โหลดใหม่ */
export const refreshPlans = () => { invalidateSWR(PLAN_ITEMS_SWR); invalidateSWR("creative:campaigns"); };

export function listPlanItems(p: { from: string; to: string; campaigns?: boolean; brandId?: string | null; trash?: boolean }): Promise<{ items: PlanItem[]; today: string }> {
  const q = new URLSearchParams({ from: p.from, to: p.to });
  if (p.campaigns) q.set("campaigns", "1");
  if (p.brandId) q.set("brand_id", p.brandId);
  if (p.trash) q.set("include_inactive", "1");
  return call(`/api/content-plan-items?${q}`);
}
export const getPlanItem = (id: string) => call<{ item: PlanItem }>(`/api/content-plan-items/${id}`).then((j) => j.item);
export const createPlanItem = (body: Record<string, unknown>) => call<{ item: PlanItem | null; id: string }>("/api/content-plan-items", { method: "POST", body: JSON.stringify(body) });
export const updatePlanItem = (id: string, patch: Record<string, unknown>) =>
  call<{ item: PlanItem | null; before: Record<string, unknown>; changed: number }>(`/api/content-plan-items/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
export const deletePlanItem = (id: string) => call<{ ok: true }>(`/api/content-plan-items/${id}`, { method: "DELETE" });
export const restorePlanItem = (id: string) => call<{ item: PlanItem | null }>(`/api/content-plan-items/${id}`, { method: "POST", body: JSON.stringify({ action: "restore" }) });

export type PostSlotPreview = { date: string; time: string; platforms: string[]; title: string };
export type PlanPostsSpec = { per_week: number; platforms?: string[]; weekdays?: number[]; time?: string; share?: boolean; brief?: string; from?: string; to?: string };
export const previewPlanPosts = (id: string, spec: PlanPostsSpec) =>
  call<{ slots: PostSlotPreview[]; skipped: number; capped: boolean }>(`/api/content-plan-items/${id}/posts`, { method: "POST", body: JSON.stringify({ ...spec, dry_run: true }) });
export const createPlanPosts = (id: string, spec: PlanPostsSpec) =>
  call<{ created: { id: string; content_no: string; date: string; platforms: string[] }[]; failed: { date: string; error: string }[]; skipped: number }>(`/api/content-plan-items/${id}/posts`, { method: "POST", body: JSON.stringify(spec) });
export const undoPlanPosts = (id: string, postIds: string[]) =>
  call<{ removed: number }>(`/api/content-plan-items/${id}/posts`, { method: "DELETE", body: JSON.stringify({ post_ids: postIds }) });

export function listPlanModels(p: { from: string; to: string; brandId?: string | null; sort?: "best" | "slow" | "stock"; withoutPlan?: boolean; limit?: number }): Promise<{ rows: ModelSalesStock[]; window_days: number; total_models: number }> {
  const q = new URLSearchParams({ from: p.from, to: p.to, sort: p.sort ?? "best", limit: String(p.limit ?? 12) });
  if (p.brandId) q.set("brand_id", p.brandId);
  if (p.withoutPlan) q.set("without_plan", "1");
  return call(`/api/content-plan-items/models?${q}`);
}
