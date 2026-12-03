/**
 * ปิดขาย / ลบสินค้าบนร้านจากระบบ — กติกากลาง (pure · หน้าเว็บกับหลังบ้านใช้ตัวเดียวกัน + เทสต์)
 * เจ้าของเลือก 2026-12-03: 2 ขั้น (ปิดขาย → ลบถาวร พิมพ์ยืนยัน) · ลบหลายรายการได้ · เฉพาะ admin (products.platforms.delete) · ข้อเสนอ 1-5
 *   1 บังคับปิดขายก่อนลบ · 2 เช็กกับร้านก่อนลบ (ออเดอร์ค้าง/โปรโมชัน → ข้าม) · 3 ถังขยะ (สำเนาก่อนลบ) · 4 ปุ่มในลิ้นชัก · 5 TikTok กู้คืน
 * ร้านที่ทำได้ (เอกสารทางการ อ่าน 2026-12-03):
 *   Shopee  ปิด = unlist_item · ลบ = delete_item (ทีละตัว · กู้ไม่ได้)
 *   Lazada  ปิด = /product/deactivate · ลบ = /product/remove sku_id_list ≤ 50 (ครบทุก SKU = ลบทั้งสินค้า · กู้ไม่ได้)
 *   TikTok  ปิด = products/deactivate · ลบ = DELETE /product/202309/products ≤ 20 · กู้ = products/recover (กลับเป็นปิดขาย)
 *   LINE    ซ่อน = display-status/hide · ลบ = DELETE /products/{id} (กู้ไม่ได้)
 * หลังบ้าน: lib/platform-listing-remove-server · API /api/platform-catalog/listing-remove · หน้าเว็บ components/platform-catalog/listing-remove
 */
import { SHOPEE_OPEN_ORDER_STATUSES } from "@/lib/platform-duplicates";

export const REMOVE_PERMISSION = "products.platforms.delete";
export const REMOVE_SHOPS = ["shopee", "lazada", "tiktok", "line_shopping"] as const;
export type RemoveShop = (typeof REMOVE_SHOPS)[number];
export const isRemoveShop = (code: string | null | undefined): code is RemoveShop => !!code && (REMOVE_SHOPS as readonly string[]).includes(code);

export const REMOVE_CAPS: Record<RemoveShop, { name: string; unlistVerb: string; recoverable: boolean }> = {
  shopee: { name: "Shopee", unlistVerb: "ปิดการขาย", recoverable: false },
  lazada: { name: "Lazada", unlistVerb: "ปิดการขาย", recoverable: false },
  tiktok: { name: "TikTok", unlistVerb: "ปิดการขาย", recoverable: true },
  line_shopping: { name: "LINE", unlistVerb: "ซ่อน", recoverable: false },
};

/** สถานะบนร้านแบบรวม — selling เปิดขาย · unlisted ปิด/ซ่อนอยู่ · draft ร่าง · review รอตรวจ · frozen ถูกระงับ · gone ไม่อยู่แล้ว */
export type RemoveState = "selling" | "unlisted" | "draft" | "review" | "frozen" | "gone" | "unknown";
export const REMOVE_STATE_LABEL: Record<RemoveState, string> = {
  selling: "เปิดขาย", unlisted: "ปิดขาย", draft: "ร่าง", review: "รอตรวจ", frozen: "ถูกระงับ", gone: "ไม่อยู่บนร้านแล้ว", unknown: "ไม่รู้สถานะ",
};

const up = (s: unknown) => String(s ?? "").trim().toUpperCase();
export function shopeeRemoveState(status: string | null | undefined): RemoveState {
  const s = up(status);
  if (s === "NORMAL") return "selling";
  if (s === "UNLIST") return "unlisted";
  if (s === "REVIEWING") return "review";
  if (s === "BANNED") return "frozen";
  if (s === "SELLER_DELETE" || s === "SHOPEE_DELETE") return "gone";
  return "unknown";
}
/** Lazada: สินค้าถูกลบ/ระงับดูที่สถานะสินค้า · เปิด/ปิดดูที่ SKU (ทุกตัว inactive = ปิดขาย) */
export function lazadaRemoveState(status: string | null | undefined, skuStatuses: readonly (string | null)[]): RemoveState {
  const s = String(status ?? "").toLowerCase();
  if (s.includes("delete")) return "gone";
  if (s.includes("suspend")) return "frozen";
  if (s.includes("pending")) return "review";
  if (!skuStatuses.length) return s === "inactive" ? "unlisted" : "unknown";
  return skuStatuses.some((x) => String(x ?? "").toLowerCase() !== "inactive") ? "selling" : "unlisted";
}
export function tiktokRemoveState(productStatus: string | null | undefined): RemoveState {
  const s = up(productStatus);
  if (s === "ACTIVATE") return "selling";
  if (s === "SELLER_DEACTIVATED" || s === "PLATFORM_DEACTIVATED") return "unlisted";
  if (s === "DRAFT") return "draft";
  if (s === "PENDING") return "review";
  if (s === "FREEZE") return "frozen";
  if (s === "DELETED") return "gone";
  return "unknown";
}
export const lineRemoveState = (isDisplay: unknown, found = true): RemoveState => (!found ? "gone" : isDisplay === false ? "unlisted" : isDisplay === true ? "selling" : "unknown");

/** ออเดอร์ที่ยังไม่จบ (ข้อ 2) — สถานะใน platform_orders.platform_status ของแต่ละร้าน · LINE ไม่มีข้อมูลออเดอร์ในระบบ */
export const OPEN_ORDER_STATUSES: Record<RemoveShop, readonly string[]> = {
  shopee: SHOPEE_OPEN_ORDER_STATUSES,
  lazada: ["pending", "unpaid", "packed", "ready_to_ship", "ready_to_ship_pending", "repacked", "topack", "toship"],
  tiktok: ["UNPAID", "ON_HOLD", "AWAITING_SHIPMENT", "PARTIALLY_SHIPPING", "AWAITING_COLLECTION"],
  line_shopping: [],
};

export type RemoveTarget = { id: string; title: string | null; externalId: string | null; code: string | null; shop: RemoveShop | null };

/** คำที่ต้องพิมพ์ยืนยันลบถาวร: 1 รายการ = รหัสสินค้า (รหัสรุ่นที่จับคู่ ไม่มี = เลขบนร้าน) · หลายรายการ = จำนวนรายการ */
export function removeConfirmWord(targets: readonly Pick<RemoveTarget, "code" | "externalId">[]): string {
  if (targets.length !== 1) return String(targets.length);
  return (targets[0].code || targets[0].externalId || "").trim();
}
export const removeConfirmOk = (targets: readonly Pick<RemoveTarget, "code" | "externalId">[], typed: string): boolean => {
  const want = removeConfirmWord(targets);
  return !!want && typed.trim().toUpperCase() === want.toUpperCase();
};

/** ขั้น 1 ปิดขาย: ทำได้ไหม · ข้ามตัวที่ปิดอยู่แล้ว */
export function unlistBlockers(state: RemoveState): string[] {
  if (state === "gone") return ["ไม่อยู่บนร้านแล้ว"];
  if (state === "frozen") return ["ร้านระงับสินค้านี้อยู่ — ปิดขายจากระบบไม่ได้"];
  if (state === "review") return ["รอร้านตรวจอยู่ — ปิดขายได้หลังตรวจเสร็จ"];
  return [];
}

/** ขั้น 2 ลบถาวร: เงื่อนไขของสถานะ (ข้อ 1 บังคับปิดขายก่อน) — เช็กออเดอร์ค้าง/โปรโมชันแยก (ต้องดึงข้อมูล) */
export function deleteBlockers(state: RemoveState, opts: { requireUnlisted: boolean }): string[] {
  if (state === "gone") return ["ไม่อยู่บนร้านแล้ว"];
  if (state === "frozen") return ["ร้านระงับสินค้านี้อยู่ — ลบจากระบบไม่ได้ (ลบใน Seller Center)"];
  if (opts.requireUnlisted && state !== "unlisted" && state !== "draft") return [state === "selling" ? "ยังเปิดขายอยู่ — ปิดการขายก่อน (ขั้นที่ 1)" : `สถานะ “${REMOVE_STATE_LABEL[state]}” — ปิดการขายก่อนแล้วค่อยลบ`];
  return [];
}

/** relist = เปิดขายกลับ (ปุ่มย้อนกลับของขั้นปิดขาย) */
export type RemoveAction = "check" | "unlist" | "relist" | "delete" | "recover";
/** ผลรายตัวที่ API ส่งกลับ */
export type RemoveItemResult = {
  listing_id: string;
  ok: boolean;
  /** ไม่ได้ทำเพราะติดเงื่อนไข (ไม่ใช่ร้านปฏิเสธ) */
  skipped?: boolean;
  state?: RemoveState;
  error?: string;
  reasons?: string[];
  warnings?: string[];
};
export type RemoveResponse = { ok: boolean; results: RemoveItemResult[]; done: number; skipped: number; failed: number; error: string | null };

/** สรุปผลเป็นภาษาคน */
export function removeSummary(action: RemoveAction, results: readonly RemoveItemResult[]): string {
  const done = results.filter((r) => r.ok && !r.skipped).length;
  const skipped = results.filter((r) => r.skipped).length;
  const failed = results.filter((r) => !r.ok && !r.skipped).length;
  const verb = action === "unlist" ? "ปิดการขาย" : action === "relist" ? "เปิดขายกลับ" : action === "delete" ? "ลบ" : action === "recover" ? "กู้คืน" : "เช็ก";
  return [`${verb}แล้ว ${done} รายการ`, skipped ? `ข้าม ${skipped}` : "", failed ? `ไม่สำเร็จ ${failed}` : ""].filter(Boolean).join(" · ");
}
