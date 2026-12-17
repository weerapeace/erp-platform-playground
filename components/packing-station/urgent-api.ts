"use client";

/** 🔔 เรียก API งานส่งด่วน (/api/packing/urgent) — ใช้ร่วม ป๊อปเตือน (urgent-alarm) + แผงตั้งค่า (urgent-settings) */
import { apiFetch } from "@/lib/api";
import { tr } from "@/lib/lang";
import type { UrgentAlertConfig } from "@/lib/packing-urgent";
/** = TRIAL_FLAG_KEY ใน lib/packing-trial (เขียนตรงนี้ไม่ import เพื่อไม่ให้ป๊อปในกรอบนอกต้องโหลดกติกาแพ็คทั้งก้อน · เทสต์เช็กว่าตรงกัน) */
export const URGENT_TRIAL_FLAG_KEY = "erp.packing.trial";

/**
 * 🧪 โหมดทดลองของสถานีแพ็ค: ป๊อปนี้อยู่กรอบนอก (คนละหน้าเว็บกับสถานี) → ดูธง sessionStorage ที่สถานีตั้งไว้
 * กำลังซ้อม = กดรับทราบแค่ในหน้านี้ (ไม่บันทึก · คนอื่นยังเด้ง) · ออกจากโหมด = ล้างที่รับทราบไว้ ป๊อปกลับมาเหมือนเดิม
 */
const localAcks = new Set<string>();
const trialOn = (): boolean => { try { return sessionStorage.getItem(URGENT_TRIAL_FLAG_KEY) === "1"; } catch { return false; } };

export type UrgentOrder = {
  id: string; order_no: string | null; carrier: string | null; ship_by_at: string | null; ordered_at: string | null;
  platform: string | null; platform_code: string | null; brand: string | null;
  /** image_key = รูปสินค้า (มีเฉพาะรายการในป๊อปเตือน · null = ไม่มีรูป/ยังไม่จับคู่ SKU) */
  items: { sku_code: string | null; name: string | null; qty: number; image_key?: string | null }[]; item_count: number; qty_total: number;
  ack_at: string | null; ack_by_name: string | null;
  /** รับทราบเฉพาะคน: ชื่อทุกคนที่กดแล้ว (ล่าสุดก่อน) · จำนวน · บัญชีนี้กดแล้วหรือยัง */
  ack_names?: string[]; ack_count?: number; me_acked?: boolean;
  /** พิมพ์ล่าสุดเมื่อไหร่ ต่อชนิด (ใบปะหน้า/ใบแพ็ก/ใบหยิบ · ประวัติพิมพ์กลาง) — มีเฉพาะรายการในป๊อปเตือน */
  printed?: Partial<Record<"label" | "pack" | "pick", string>>;
};
export type UrgentResp = { config: UrgentAlertConfig; orders: UrgentOrder[]; acked: UrgentOrder[]; can_manage: boolean; error: string | null };

/** null = ไม่มีสิทธิ์ (เลิกถาม) · undefined = เน็ต/ระบบมีปัญหา (รอบหน้าลองใหม่) */
export async function fetchUrgent(): Promise<UrgentResp | null | undefined> {
  const r = await apiFetch("/api/packing/urgent");
  if (r.status === 401 || r.status === 403) return null;
  const j = await r.json().catch(() => null);
  return r.ok && j ? (j as UrgentResp) : undefined;
}

export async function setUrgentAck(action: "ack" | "unack", ids: string[]): Promise<{ ok: boolean; error?: string; by?: string | null }> {
  const r = await apiFetch("/api/packing/urgent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ids }) });
  const j = await r.json().catch(() => ({}));
  return r.ok ? { ok: true, by: j.by ?? null } : { ok: false, error: j.error || tr("บันทึกไม่สำเร็จ ลองใหม่", "Couldn't save — try again") };
}
