/**
 * 🔄 หน้า "ซิงค์สต๊อก" (/master/stock-sync) — กติกาเทียบยอด (pure + เทสต์)
 *   ใช้สูตรเดียวกับหน้าสต๊อกรวม: ยอดฝั่งระบบ = สต๊อกกลาง (มีในคลังออนไลน์ − จองออเดอร์รอส่ง) · lib/online-stock centralStock / gapVsCentral
 *   ส่วนต่าง = ร้านโชว์ − (สต๊อกกลาง − กันไว้) · เกิน MISMATCH_TOLERANCE ชิ้นถึงนับว่า "ไม่ตรง" (เกณฑ์เดียวกับหน้าสต๊อกรวม)
 *   สต๊อกกลางยังไม่ตั้ง = "ยังไม่ตั้งยอดกลาง" (ไม่เอายอดร้านมาเทียบกันเอง · เจ้าของเลือกแบบ A 2026-12-06)
 */
import { gapVsCentral, isRealGap } from "@/lib/online-stock";
import type { Tone } from "@/lib/tone";

export type SyncStatus = "shop_more" | "shop_less" | "duplicate" | "unmatched" | "no_central" | "no_data" | "not_in_channel" | "match" | "combo";

export const SYNC_STATUS: Record<SyncStatus, { label: string; tone: Tone; hint: string }> = {
  shop_more:      { label: "ร้านโชว์มากกว่า",      tone: "danger",  hint: "ร้านโชว์ยอดสูงกว่าของที่มีจริง — เสี่ยงขายเกินแล้วไม่มีของส่ง" },
  shop_less:      { label: "ร้านโชว์น้อยกว่า",     tone: "warning", hint: "ร้านโชว์ยอดต่ำกว่าของที่มีจริง — อาจเสียยอดขาย" },
  duplicate:      { label: "SKU ซ้ำหลายรหัส",     tone: "info",    hint: "รหัสร้านหลายตัวชี้ SKU เดียวกัน — ตรวจว่าตั้งใจไหม" },
  unmatched:      { label: "ยังไม่จับคู่",          tone: "neutral", hint: "รหัสร้านนี้ยังหา SKU ในระบบไม่เจอ — กดจับคู่" },
  no_central:     { label: "ยังไม่ตั้งยอดกลาง",    tone: "neutral", hint: "SKU นี้ยังไม่มียอดในคลังออนไลน์ — ตั้งยอดที่หน้าสต๊อกรวม แท็บเทียบ Zort/BigSeller" },
  no_data:        { label: "ไม่มียอดร้าน",         tone: "neutral", hint: "ยังไม่มียอดจากร้าน/ไฟล์ของรหัสนี้" },
  not_in_channel: { label: "มีในระบบแต่ไม่มีในไฟล์", tone: "info",    hint: "มียอดในคลังแต่ไฟล์จากร้านไม่มีรหัสนี้" },
  match:          { label: "ตรงกัน",              tone: "success", hint: "ต่างกันไม่เกินเกณฑ์" },
  combo:          { label: "สินค้าชุด (ข้าม)",     tone: "neutral", hint: "สินค้าชุดคิดยอดจากชิ้นย่อย — ไม่เทียบตรงนี้" },
};

/** ลำดับในตาราง/ตัวกรอง: เรื่องที่ต้องรีบดูอยู่บน */
export const SYNC_STATUS_ORDER: SyncStatus[] = ["shop_more", "shop_less", "duplicate", "unmatched", "no_central", "not_in_channel", "no_data", "match", "combo"];
/** นับเป็น "ไม่ตรง" บนชิปร้าน */
export const isMismatchStatus = (s: SyncStatus): boolean => s === "shop_more" || s === "shop_less";

export type SyncInput = {
  is_combo: boolean;
  sku_id: string | null;
  /** มีรหัสฝั่งร้าน/ไฟล์ไหม (ไม่มี = SKU มียอดในคลังแต่ร้านไม่มี) */
  has_external: boolean;
  /** รหัสร้านกี่ตัวชี้ SKU นี้ในปลายทางเดียวกัน */
  dup_count: number;
  central: number | null;
  shop: number | null;
  buffer: number;
};

export function classifySync(r: SyncInput): { status: SyncStatus; gap: number | null } {
  if (r.is_combo) return { status: "combo", gap: null };
  if (!r.sku_id) return { status: "unmatched", gap: null };
  if (!r.has_external) return { status: "not_in_channel", gap: null };
  const gap = gapVsCentral(r.central, r.shop, r.buffer);
  if (r.dup_count > 1) return { status: "duplicate", gap };
  if (r.shop == null) return { status: "no_data", gap: null };
  if (r.central == null) return { status: "no_central", gap: null };
  if (!isRealGap(gap)) return { status: "match", gap };
  return { status: gap! > 0 ? "shop_more" : "shop_less", gap };
}

/** เรียงค่าเริ่มต้น: ต่างมากสุดก่อน (ตามค่าสัมบูรณ์) แล้วตามลำดับสถานะ */
export function compareSyncRows<T extends { status: SyncStatus; gap: number | null; code: string }>(a: T, b: T): number {
  const ma = isMismatchStatus(a.status) ? 0 : 1, mb = isMismatchStatus(b.status) ? 0 : 1;
  return (ma - mb)
    || (ma === 0 ? Math.abs(b.gap ?? 0) - Math.abs(a.gap ?? 0) : 0)
    || (SYNC_STATUS_ORDER.indexOf(a.status) - SYNC_STATUS_ORDER.indexOf(b.status))
    || a.code.localeCompare(b.code);
}
