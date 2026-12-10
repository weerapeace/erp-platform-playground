/**
 * โปรไฟล์เครื่องตัด/เลเซอร์ ฝั่งเบราว์เซอร์ — หน้า /admin/cut-machines + ตัวเลือกตอนส่งออกไฟล์เครื่องตัด
 *   ส่งออก: const list = await loadCutMachineProfiles(); const p = cutProfileOf(list, เลือก?.id) → buildCutDxf(items, { profile: p }) / buildCutPdf
 *   ไม่มีโปรไฟล์ในระบบ = DEFAULT_CUT_PROFILE (แดง = ตัด · น้ำเงิน = ขีด · ดำ = สลัก)
 */
import { apiFetch } from "@/lib/api";
import { DEFAULT_CUT_PROFILE, cleanCutProfile, type CutProfile } from "./cut-export";

export type CutMachineRow = {
  id: string; name: string; note: string | null; profile: unknown; is_default: boolean; sort: number;
  created_at: string; created_by_name: string | null; updated_at: string; updated_by_name: string | null;
  deleted_at: string | null; deleted_by_name: string | null;
};

const BASE = "/api/vector-files/cut-profiles";
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(url, init);
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error(j.error || "ทำรายการไม่สำเร็จ กรุณาลองใหม่");
  return j.data as T;
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export const loadCutMachineProfiles = (trash = false) => call<CutMachineRow[]>(`${BASE}${trash ? "?trash=1" : ""}`);
export const createCutMachineProfile = (b: { name: string; note?: string | null; profile: CutProfile; is_default?: boolean }) => call<CutMachineRow>(BASE, json("POST", b));
export const updateCutMachineProfile = (id: string, patch: Partial<{ name: string; note: string | null; profile: CutProfile; is_default: boolean; sort: number }>) => call<CutMachineRow>(BASE, json("PATCH", { id, ...patch }));
export const deleteCutMachineProfile = (id: string) => call<{ id: string }>(`${BASE}?id=${id}`, { method: "DELETE" });
export const restoreCutMachineProfile = (id: string) => call<CutMachineRow>(BASE, json("POST", { action: "restore", id }));

/** แถวในฐานข้อมูล → CutProfile ที่ตัวส่งออกใช้ */
export const rowToCutProfile = (r: CutMachineRow): CutProfile => ({ ...cleanCutProfile(r.profile), key: r.id, name: r.name });

/** เลือกโปรไฟล์ตอนส่งออก: id ที่เลือก → ตัวที่ตั้งค่าเริ่ม → ตัวแรก → ค่ามาตรฐานในโค้ด */
export function cutProfileOf(list: CutMachineRow[], id?: string | null): CutProfile {
  const r = (id && list.find((x) => x.id === id)) || list.find((x) => x.is_default) || list[0];
  return r ? rowToCutProfile(r) : DEFAULT_CUT_PROFILE;
}
