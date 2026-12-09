/**
 * ถังขยะ Vector Editor — ฝั่งเบราว์เซอร์ (รวมของที่ลบจากหลายที่ไว้หน้าเดียว)
 *   ไฟล์งาน   → /api/vector-files (lib/vector-editor/client) · กู้ = vector.edit · ลบถาวร = vector.manage
 *   ฟอนต์แบรนด์ → /api/studio/fonts?trash=1 · กู้ = PATCH { restore:true } · ไม่มีลบถาวร (การ์ด/งานเก่ายังโหลดไฟล์ฟอนต์อยู่)
 *   โปรเจกต์สร้างฟอนต์ → ยังไม่มีข้อมูลถังขยะ (เซสชันสร้างฟอนต์เพิ่มทีหลัง) — หน้าเตรียมตัวกรองไว้แล้ว
 * ทุกการกู้/ลบ ลงประวัติที่ API ฝั่งเซิร์ฟเวอร์ (writeAudit)
 */
import { apiFetch } from "@/lib/api";
import type { BrandFont } from "@/lib/creative-studio-type";

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await apiFetch(url, init);
  const j = (await r.json().catch(() => ({}))) as { data?: T; error?: string | null };
  if (!r.ok || j.error) throw new Error(j.error || `ทำรายการไม่สำเร็จ (${r.status})`);
  return j.data as T;
}

export const listTrashFonts = () => call<BrandFont[]>("/api/studio/fonts?trash=1");
export const restoreBrandFont = (id: string) =>
  call<BrandFont>(`/api/studio/fonts/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restore: true }) });
export const trashBrandFont = (id: string) => call<BrandFont>(`/api/studio/fonts/${id}`, { method: "DELETE" });
