/**
 * ตัวเรียก API ของ "แก้รายการนับ / Parent / ต้องเติม" (ฝั่งหน้าเว็บ) — ใช้ร่วมกันใน count-saved-panel / editor / master-sync / parent-tools
 */
import { apiFetch } from "@/lib/api";
import type { CountDraft, SkuMaster } from "@/lib/count-item-edit";

export type EditBundle = {
  masters: SkuMaster[];
  drafts: CountDraft[];
  new_parents: Record<string, { id: string; code: string; name: string | null }>;
  uom_names: Record<string, string>;
  partner_names: Record<string, string>;
};

export type HistoryRow = {
  id: string; action: string; entity_type: string; created_at: string; actor: string | null;
  changes: { field: string; old: unknown; new: unknown }[]; location_code: string | null;
  can_revert: boolean; reverted: boolean;
};

async function readJson(res: Response) {
  const j = await res.json().catch(() => ({ error: `เซิร์ฟเวอร์ตอบผิดรูปแบบ (${res.status})` }));
  if (!res.ok || j.error) throw new Error(j.error || `ทำรายการไม่สำเร็จ (${res.status})`);
  return j;
}

export async function getEditBundle(countId: string): Promise<EditBundle> {
  return readJson(await apiFetch(`/api/inventory/count/edit?count_id=${encodeURIComponent(countId)}`));
}

/** ข้อมูล SKU หลัก + ร่างในรอบ ของสินค้าที่กำลังนับ (แถบข้อมูลสินค้าใต้รายการ) */
export async function getMasters(countId: string, productIds: string[]): Promise<{ masters: SkuMaster[]; drafts: CountDraft[] }> {
  const q = new URLSearchParams({ count_id: countId, product_ids: productIds.join(",") });
  return readJson(await apiFetch(`/api/inventory/count/edit?${q}`));
}

export async function getHistory(countId: string, item: { product_id?: string | null; new_item_id?: string | null }): Promise<HistoryRow[]> {
  const q = new URLSearchParams({ history: "1", count_id: countId });
  if (item.product_id) q.set("product_id", item.product_id); else if (item.new_item_id) q.set("new_item_id", item.new_item_id);
  const j = await readJson(await apiFetch(`/api/inventory/count/edit?${q}`));
  return j.history as HistoryRow[];
}

export async function postEdit(body: Record<string, unknown>) {
  return readJson(await apiFetch("/api/inventory/count/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

/** POST /api/inventory/count (ไฟล์หลักของหน้านับ) */
export async function postCount(body: Record<string, unknown>) {
  return readJson(await apiFetch("/api/inventory/count", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }));
}

/** PATCH / POST / DELETE ไป API กลางเดิม — คืนข้อความ error ภาษาคน หรือ null */
export async function sendJson(url: string, method: "PATCH" | "POST" | "DELETE", body?: Record<string, unknown>): Promise<{ error: string | null; data?: Record<string, unknown> }> {
  try {
    const res = await apiFetch(url, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.error) return { error: j.error || `บันทึกไม่สำเร็จ (${res.status})` };
    if (Array.isArray(j.skipped_no_permission) && j.skipped_no_permission.length) return { error: `ไม่มีสิทธิ์แก้: ${j.skipped_no_permission.join(", ")}` };
    return { error: null, data: j.data ?? j };
  } catch { return { error: "เน็ตหลุด — ลองใหม่" }; }
}

export const r2img = (key: string, w = 240) => `/api/r2-image?key=${encodeURIComponent(key)}&w=${w}`;
export const fmtQty = (n: number) => Number(n || 0).toLocaleString("th-TH", { maximumFractionDigits: 2 });
