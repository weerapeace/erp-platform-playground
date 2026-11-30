/**
 * 🚚 นัดส่ง / พร้อมส่ง (arrange shipment) จากศูนย์ออเดอร์ — กติกากลาง (pure · ใช้ได้ทั้ง server/client · มีเทสต์) — 2026-11-30
 *
 *   ทำอะไร: บอกว่าออเดอร์ไหนกด "พร้อมส่ง" ได้ (ตามร้าน + สถานะบนร้าน) · แปลเหตุผล/ข้อผิดพลาดเป็นภาษาคน ·
 *           เลือกที่อยู่รับ/รอบรับค่าเริ่ม · ชนิดข้อมูลที่ API กับหน้าจอใช้ร่วมกัน
 *   ใครใช้: API /api/platform-orders/arrange (+ ตัวนัดส่งต่อร้าน app/api/platform-orders/arrange/adapters.ts)
 *           ป๊อป components/ship-arrange · ศูนย์ออเดอร์ (แท็บ "รอนัดส่ง/รอพิมพ์ใบปะหน้า") · สถานีแพ็ค (แพ็คเสร็จ → นัดส่ง)
 *   ⚠️ นัดส่ง = ร้านแจ้งขนส่งทันที ย้อนจากระบบไม่ได้ (ยกเลิกได้ที่ Seller Centre เท่านั้น) → ต้องยืนยันทุกครั้ง + ลง audit
 *   ⚠️ ออเดอร์จากเมล (source=email) = ยอดขายที่ส่งไปแล้วนอกระบบ → กดไม่ได้เด็ดขาด · การนัดส่งไม่ตัดสต๊อก
 *   เพิ่มร้าน (TikTok/Lazada): ตั้ง enabled=true + เขียนตัวนัดส่งใน adapters.ts — หน้าจอไม่ต้องแก้ · คู่มือ docs/ship-arrange.md
 */

export type ArrangeMethod = "pickup" | "dropoff";

export type ArrangeSourceMeta = {
  name: string;
  /** นัดส่งจากระบบได้แล้วหรือยัง (ทำทีละร้าน — เจ้าของเลือก 2026-11-30: Shopee ก่อน แล้ว TikTok → Lazada) */
  enabled: boolean;   // 2026-11-30: Shopee + TikTok + Lazada เปิดแล้ว
  /** สถานะบนร้านที่ "รอนัดส่ง" */
  need: string[];
  /** สถานะบนร้านที่ "นัดส่งแล้ว ยังไม่ส่งมอบ" (พิมพ์ใบปะหน้าได้) */
  done: string[];
  sellerCenter: string;
};

export const ARRANGE_SOURCES: Record<string, ArrangeSourceMeta> = {
  shopee_api: { name: "Shopee", enabled: true, need: ["READY_TO_SHIP"], done: ["PROCESSED", "RETRY_SHIP"], sellerCenter: "https://seller.shopee.co.th/portal/sale/order" },
  tiktok_api: { name: "TikTok", enabled: true, need: ["AWAITING_SHIPMENT"], done: ["AWAITING_COLLECTION"], sellerCenter: "https://seller-th.tiktok.com/order" },
  lazada_api: { name: "Lazada", enabled: true, need: ["pending", "topack", "repacked", "packed"], done: ["ready_to_ship", "ready_to_ship_pending", "toship"], sellerCenter: "https://sellercenter.lazada.co.th/apps/order/list" },
};
/** สถานะบนร้านทั้งหมดที่ "รอนัดส่ง" / "นัดแล้ว" (ใช้กรองแท็บในศูนย์ออเดอร์) */
export const ARRANGE_NEED_PS: string[] = [...new Set(Object.values(ARRANGE_SOURCES).flatMap((m) => m.need))];
export const ARRANGE_DONE_PS: string[] = [...new Set(Object.values(ARRANGE_SOURCES).flatMap((m) => m.done))];

/** ส่งไปนัดทีละกี่ใบต่อคำขอ (ใบละ ~2 คำสั่ง Shopee · ไม่ให้เกินเวลาเซิร์ฟเวอร์ 60 วิ) */
export const ARRANGE_BATCH = 10;
/** เลือกเกินกี่ใบต้องพิมพ์คำยืนยัน */
export const ARRANGE_TYPE_CONFIRM_AT = 20;
export const ARRANGE_CONFIRM_WORD = "พร้อมส่ง";

/** โหมดทดลอง (source=demo) = ทำตัวเหมือน Shopee แต่ไม่ส่งอะไรขึ้นร้าน */
export function arrangeSourceOf(r: { source?: string | null; platform_status?: string | null }): string | null {
  const s = String(r.source ?? "");
  if (s === "demo") return r.platform_status ? "shopee_api" : null;
  return ARRANGE_SOURCES[s] ? s : null;
}

export type ArrangeRowLite = { id: string; order_no?: string | null; source?: string | null; status?: string | null; platform_status?: string | null };

/** สถานะ "รอนัดส่ง" ของร้านนี้ไหม (ไม่สนว่าระบบนัดได้แล้วหรือยัง) */
export function awaitingArrange(r: ArrangeRowLite): boolean {
  const src = arrangeSourceOf(r);
  if (!src || r.status === "cancelled") return false;
  return ARRANGE_SOURCES[src].need.includes(String(r.platform_status ?? ""));
}
/** รอนัดส่ง และร้านนี้กดพร้อมส่งจากระบบได้แล้ว (โชว์ปุ่มในแถว/การ์ด) */
export function canArrangeNow(r: ArrangeRowLite): boolean {
  return awaitingArrange(r) && !!ARRANGE_SOURCES[arrangeSourceOf(r) ?? ""]?.enabled;
}
export function arrangedNotShipped(r: ArrangeRowLite): boolean {
  const src = arrangeSourceOf(r);
  if (!src || r.status === "cancelled") return false;
  return ARRANGE_SOURCES[src].done.includes(String(r.platform_status ?? ""));
}

/** เหตุผลที่กด "พร้อมส่ง" ไม่ได้ (null = กดได้) — ภาษาคน + บอกทางไปต่อ */
export function arrangeBlockReason(r: ArrangeRowLite): string | null {
  const s = String(r.source ?? "");
  if (s === "email") return "ออเดอร์จากเมล — ร้านส่งไปแล้วนอกระบบ กดพร้อมส่งไม่ได้";
  const src = arrangeSourceOf(r);
  if (!src) return "ออเดอร์ช่องทางนี้ไม่ได้ส่งผ่านขนส่งของแพลตฟอร์ม (ใช้ปุ่ม “จัดส่ง” แทน)";
  const meta = ARRANGE_SOURCES[src];
  if (r.status === "cancelled") return "ออเดอร์ถูกยกเลิกแล้ว";
  const ps = String(r.platform_status ?? "");
  if (meta.done.includes(ps)) return "นัดส่งแล้ว — พิมพ์ใบปะหน้าได้เลย";
  if (!meta.need.includes(ps)) {
    if (/^unpaid$/i.test(ps) || ps === "ON_HOLD") return "ลูกค้ายังไม่ชำระเงิน / ยังยกเลิกได้ — รอก่อน";
    return `สถานะบนร้าน “${ps || "ไม่ทราบ"}” นัดส่งไม่ได้แล้ว (ส่งไป/ยกเลิก/คืนของ)`;
  }
  if (!meta.enabled) return `${meta.name} ยังกดพร้อมส่งจากระบบไม่ได้ (กำลังทำ) — กดที่ ${meta.name} Seller Center ไปก่อน`;
  return null;
}

/** error ของแพลตฟอร์มตอนนัดส่ง → ภาษาคน */
export function arrangeFailureText(code: string | null | undefined, message?: string | null): string {
  const both = `${code ?? ""} ${message ?? ""}`;
  if (/being allocated|allocate/i.test(both)) return "Shopee กำลังจัดขนส่งให้ออเดอร์นี้ — รอ 1–2 นาทีแล้วลองใหม่";
  // Lazada (Fulfillment V2 · pack / rts)
  if (/E1003_3PL_ALLOCATION_FAIL|\b1003\b|NOT_AVAILABLE_NTFS_3PL|700016/.test(both)) return "Lazada หาขนส่งให้ออเดอร์นี้ไม่ได้ — ลองใหม่อีกครั้ง หรือกดที่ Seller Center";
  if (/700026|FO_ITEM_NOT_ALLOW_TO_PACK|700000|PACKAGE_STATUS_NOT_ALLOW/.test(both)) return "สถานะออเดอร์บน Lazada นัดส่งไม่ได้แล้ว (อาจกดไปแล้วใน Seller Center) — กดดึงออเดอร์ใหม่";
  if (/600002|already cancel/i.test(both)) return "ออเดอร์/กล่องถูกยกเลิกแล้ว";
  if (/700031|ITEM_NOT_READY_TO_FULFILL/.test(both)) return "สินค้ายังไม่พร้อมจัดส่ง (ลูกค้ายังไม่ชำระ/รอตรวจ) — รอก่อน";
  if (code === "rts_after_pack") return message || "แพ็กแล้วแต่กดพร้อมส่งไม่สำเร็จ — กดพร้อมส่งอีกครั้ง (ระบบไม่แพ็กซ้ำ)";
  // TikTok (รหัสตัวเลข · เอกสาร Ship Package 202309)
  if (/11006021|21023046/.test(both)) return "ออเดอร์นี้นัดส่ง/ส่งไปแล้ว — กดดึงออเดอร์ใหม่";
  if (/11021009/.test(both)) return "TikTok ไม่มีขนส่งรับออเดอร์นี้ (น้ำหนัก/ที่อยู่) — จัดการที่ TikTok Seller Center";
  if (/1102101[0-3]/.test(both)) return "ที่อยู่ลูกค้าไม่ถูกต้อง — ให้ลูกค้าแก้ที่อยู่ หรือยกเลิกที่ Seller Center (ไม่เสียค่าปรับ)";
  if (/1102101[4-7]/.test(both)) return "สินค้าใหญ่/หนักเกินขนส่งรับ — จัดการที่ TikTok Seller Center";
  if (/11006013|11006014/.test(both)) return "ต้องแยกกล่องก่อนส่ง (สินค้าหมวดโทรศัพท์) — จัดการที่ TikTok Seller Center";
  if (/105005|access scope/i.test(both)) return "แอป TikTok ยังไม่ได้เปิดสิทธิ์จัดส่ง — เปิด Fulfillment Basic ใน Partner Center แล้วเชื่อมต่อใหม่";
  if (/error_cutoff_time|pickup time/i.test(both)) return "รอบรับที่เลือกหมดเวลาแล้ว — เลือกรอบใหม่แล้วลองอีกครั้ง";
  if (/address_not_found|ADDRESS_NOT_SUPPORT|address_not_supported|error_address|address is invalid/i.test(both)) return "ที่อยู่รับของไม่ถูกต้อง/ไม่รองรับ — ตรวจที่อยู่ร้านใน Seller Centre";
  if (/default_warehouse_not_set/i.test(both)) return "ร้านยังไม่ได้ตั้งคลังสินค้าใน Seller Centre";
  if (/reselect the delivery convenience store/i.test(both)) return "รอลูกค้าเลือกสาขารับของใหม่ก่อน";
  if (/Logistic status is not supported|status.*not support|order_status|already|shipped/i.test(both)) return "สถานะออเดอร์นัดส่งไม่ได้แล้ว (อาจนัดไปแล้วใน Seller Centre) — กดดึงออเดอร์ใหม่";
  if (/category_prohibited|contraband/i.test(both)) return "มีสินค้าต้องห้ามในออเดอร์ — จัดการที่ Seller Centre";
  if (/error_expired|order is expired/i.test(both)) return "ออเดอร์หมดอายุแล้ว";
  if (/COD/i.test(both)) return "พื้นที่ปลายทางไม่รองรับเก็บเงินปลายทาง — จัดการที่ Seller Centre";
  if (/error_connection|error_core_server|error_other|system error|try again/i.test(both)) return "ระบบขนส่งของร้านขัดข้องชั่วคราว — ลองใหม่อีกครั้ง";
  if (code === "no_package") return "ไม่พบเลขกล่อง (package) ของออเดอร์ — กดดึงออเดอร์ใหม่";
  if (code === "multi_package") return "ออเดอร์นี้แยกหลายกล่อง — กดที่ Seller Center";
  if (code === "no_method") return "ออเดอร์นี้ไม่มีวิธีส่งที่เลือก — เปลี่ยนวิธี (นัดรับ/ไปส่งเอง) แล้วลองใหม่";
  if (code === "no_address") return "ไม่พบที่อยู่รับของของร้าน — ตั้งที่อยู่รับใน Seller Centre";
  if (code === "no_branch") return "ไม่พบจุดรับพัสดุให้เลือก — ใช้วิธีนัดรับ หรือกดที่ Seller Centre";
  if (code === "needs_input") return "ขนส่งนี้ต้องกรอกข้อมูลเพิ่ม (เช่น เลขพัสดุเอง) — กดที่ Seller Centre";
  if (code === "token") return message || "การเชื่อมต่อร้านมีปัญหา — เชื่อมต่อร้านใหม่";
  return message || "นัดส่งไม่สำเร็จ";
}

/* ───────── ตัวเลือกวิธีส่ง (API ส่งให้ป๊อป) ───────── */
export type ArrangeAddress = { id: string; text: string; flags: string[] };
export type ArrangeDate = { date: string; label: string; recommended: boolean };
export type ArrangeGroup = {
  /** source|brand_id|platform_id */
  key: string;
  source: string;
  name: string;
  shop: string | null;
  order_ids: string[];
  methods: {
    pickup: { addresses: ArrangeAddress[]; dates: ArrangeDate[] } | null;
    dropoff: { branches: { id: string; text: string }[] } | null;
  };
  /** ดึงตัวเลือกไม่ได้ (เช่น กุญแจหมด) — ทั้งกลุ่มกดไม่ได้ */
  error: string | null;
  /** หมายเหตุใต้ร้าน (เช่น TikTok เลือกรอบรับให้เอง) */
  note?: string | null;
  demo?: boolean;
};
export type ArrangeChoice = { method: ArrangeMethod; address_id?: string; date?: string; branch_id?: string };
export type ArrangeBlocked = { id: string; order_no: string | null; reason: string };
export type ArrangeResult = { id: string; order_no: string | null; ok: boolean; reason?: string; code?: string; tracking_no?: string | null; method?: ArrangeMethod; slot?: string | null; package_no?: string | null; carrier?: string | null; demo?: boolean };

/** กลุ่มร้าน = แหล่ง × แบรนด์ × แพลตฟอร์ม (ตัวเลือกวิธีส่ง/ที่อยู่รับเป็นของร้าน) */
export const groupKeyOf = (r: { source?: string | null; brand_id?: string | null; platform_id?: string | null }) =>
  `${r.source ?? ""}|${r.brand_id ?? ""}|${r.platform_id ?? ""}`;

/* ───────── วันที่/รอบ (เวลาไทย) ───────── */
const BKK = 7 * 3600_000;
/** วินาที (เวลา Unix) → "YYYY-MM-DD" ตามเวลาไทย */
export function bkkDateOf(sec: number): string { return new Date(sec * 1000 + BKK).toISOString().slice(0, 10); }
const TH_DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "YYYY-MM-DD" → "วันนี้ / พรุ่งนี้ / จ. 2 ธ.ค." */
export function arrangeDateLabel(date: string, now = Date.now()): string {
  const today = new Date(now + BKK).toISOString().slice(0, 10);
  const tomorrow = new Date(now + BKK + 86_400_000).toISOString().slice(0, 10);
  if (date === today) return "วันนี้";
  if (date === tomorrow) return "พรุ่งนี้";
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return date;
  return `${TH_DOW[d.getUTCDay()]} ${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]}`;
}

export type SlotLite = { id: string; date: number | null; recommended: boolean };
/**
 * เลือกรอบรับให้ 1 ออเดอร์: วันที่ผู้ใช้เลือก (รอบแนะนำในวันนั้นก่อน) → รอบที่ร้านแนะนำ → รอบแรกสุด · ไม่มีรอบ = null (ร้านเลือกให้เอง)
 * ขนส่งแต่ละเจ้ามีรอบต่างกัน → เลือกต่อออเดอร์ ไม่ใช้ id รอบเดียวทั้งชุด
 */
export function pickSlot<T extends SlotLite>(slots: T[], wantDate?: string | null): T | null {
  if (!slots.length) return null;
  const sorted = [...slots].sort((a, b) => (a.date ?? 0) - (b.date ?? 0));
  if (wantDate) {
    const same = sorted.filter((s) => s.date != null && bkkDateOf(s.date) === wantDate);
    if (same.length) return same.find((s) => s.recommended) ?? same[0];
  }
  return sorted.find((s) => s.recommended) ?? sorted[0];
}

/** ที่อยู่รับค่าเริ่ม: ที่ผู้ใช้จำไว้ (ถ้ายังมี) → ที่ติดป้าย pickup_address → default_address → อันแรก */
export function defaultAddressId(list: ArrangeAddress[], remembered?: string | null): string | null {
  if (remembered && list.some((a) => a.id === remembered)) return remembered;
  return (list.find((a) => a.flags.includes("pickup_address")) ?? list.find((a) => a.flags.includes("default_address")) ?? list[0])?.id ?? null;
}

/** รวมวันที่จากหลายออเดอร์ (ตัวอย่างในกลุ่ม) → รายการวันให้เลือก (วันแนะนำ = มีรอบ recommended) */
export function mergeDates(slotLists: SlotLite[][], now = Date.now()): ArrangeDate[] {
  const m = new Map<string, boolean>();
  for (const list of slotLists) for (const s of list) {
    if (s.date == null) continue;
    const d = bkkDateOf(s.date);
    m.set(d, (m.get(d) ?? false) || s.recommended);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, recommended]) => ({ date, label: arrangeDateLabel(date, now), recommended }));
}

/** ค่าเริ่มของป๊อป: วิธีที่จำไว้ (ถ้ากลุ่มนี้ใช้ได้) → นัดรับ → ไปส่งเอง */
export function defaultChoice(g: ArrangeGroup, remembered?: Partial<ArrangeChoice> | null): ArrangeChoice | null {
  const can = (m: ArrangeMethod) => (m === "pickup" ? !!g.methods.pickup : !!g.methods.dropoff);
  const method: ArrangeMethod | null = remembered?.method && can(remembered.method) ? remembered.method : can("pickup") ? "pickup" : can("dropoff") ? "dropoff" : null;
  if (!method) return null;
  if (method === "pickup") return { method, address_id: defaultAddressId(g.methods.pickup!.addresses, remembered?.address_id) ?? undefined, date: "" };
  const branches = g.methods.dropoff!.branches;
  const branch = remembered?.branch_id && branches.some((b) => b.id === remembered.branch_id) ? remembered.branch_id : branches[0]?.id;
  return { method, ...(branch ? { branch_id: branch } : {}) };
}

/** ลิงก์หน้าพิมพ์ใบปะหน้าจริง */
export const labelPrintUrl = (ids: string[]) => `/print/platform-orders?${new URLSearchParams({ kind: "label", ids: ids.join(",") })}`;

/** ที่จำวิธีส่งต่อร้าน (ต่อเครื่อง · เจ้าของเลือกข้อ 1) — key = กลุ่มร้าน */
export const ARRANGE_PREF_KEY = "ship-arrange.pref.v1";
export const ARRANGE_METHOD_LABEL: Record<ArrangeMethod, string> = { pickup: "นัดรับถึงร้าน", dropoff: "ไปส่งเองที่จุดรับ" };
