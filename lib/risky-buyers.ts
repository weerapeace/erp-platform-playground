/**
 * ⚠️ ผู้ซื้อเสี่ยง (แบล็กลิสต์) — กติกากลาง pure (ใช้ได้ทั้งหน้าเว็บ/หลังบ้าน/เทสต์ · ห้าม import "@/...")
 * หน้า /order-ops/risky-buyers · API /api/order-ops/risky-buyers · ตาราง risky_buyers · เทสต์ lib/__tests__/risky-buyers.test.ts
 * เจ้าของเลือก 2026-12-03 (ข้อ C เทียบ BigSeller): แบบ A หน้าใหม่ในพอร์ทัลช่องทางขาย + ข้อเสนอ
 *   1 ระบบเสนอรายชื่อจากประวัติ · 2 สองระดับ เฝ้าระวัง/แบล็กลิสต์ · 3 ป้ายเตือนเด่นในสถานีแพ็ค + เสียง
 *   4 ป้าย + ตัวกรองในศูนย์ออเดอร์ · 5 ปุ่ม "เพิ่มผู้ซื้อเสี่ยง" จากรายละเอียดออเดอร์ / เรื่องปัญหา / สแกนรับคืน
 * ตัวตนผู้ซื้อ = ช่องทาง + ร้าน + ชื่อบัญชีผู้ซื้อ (ตัวเดียวกับรายงานลูกค้า customerKey) · ชื่อที่มี * (ปิดบัง) = ไม่นับ
 * ⚠️ เตือนอย่างเดียว — ไม่ยกเลิกออเดอร์บนร้าน ไม่ส่งอะไรหาผู้ซื้อ
 */

export type RiskLevel = "watch" | "blacklist";
export type RiskRowLevel = RiskLevel | "ignored";

export const RISK_LEVELS: Record<RiskLevel, { label: string; hint: string; tone: "warning" | "danger" }> = {
  watch: { label: "เฝ้าระวัง", hint: "เตือนให้ระวัง (อัดคลิปแพ็คให้ชัด / เช็กของก่อนส่ง)", tone: "warning" },
  blacklist: { label: "แบล็กลิสต์", hint: "เคยสร้างปัญหาหนัก — เช็กกับหัวหน้าก่อนส่ง", tone: "danger" },
};
export const isRiskLevel = (v: unknown): v is RiskLevel => v === "watch" || v === "blacklist";
export const riskLevelLabel = (v: string | null | undefined): string => (isRiskLevel(v) ? RISK_LEVELS[v].label : v === "ignored" ? "ไม่ใช่ (ซ่อน)" : "-");

/** ชื่อบัญชีผู้ซื้อ → คีย์จับคู่ (ตรงกับ name_key ในฐานข้อมูล = lower(trim(customer_name))) */
export const buyerNameKey = (name: string | null | undefined): string => String(name ?? "").trim().toLowerCase();
/** ชื่อที่ร้านปิดบัง (s***a) = จับคนเดิมไม่ได้แม่น → ไม่ใช้ */
export const isMaskedBuyer = (name: string | null | undefined): boolean => !buyerNameKey(name) || String(name).includes("*");

export type BuyerStats = { orders: number; buyer_cancels: number; after_ship_cancels: number; cases: number };

/** เกณฑ์ระบบเสนอ (ข้อเสนอ 1) — ปรับได้ที่นี่ที่เดียว */
export const SUGGEST_RULES = { buyerCancels: 3, afterShipCancels: 1, cases: 2 } as const;

/** เหตุผลที่ระบบเสนอ (ว่าง = ไม่เสนอ) */
export function suggestReasons(s: BuyerStats): string[] {
  const out: string[] = [];
  if (s.after_ship_cancels >= SUGGEST_RULES.afterShipCancels) out.push(`ยกเลิกหลังส่งของ (ไม่รับของ/ตีกลับ) ${s.after_ship_cancels} ครั้ง`);
  if (s.buyer_cancels >= SUGGEST_RULES.buyerCancels) out.push(`ผู้ซื้อกดยกเลิกเอง ${s.buyer_cancels} จาก ${s.orders} ใบ`);
  if (s.cases >= SUGGEST_RULES.cases) out.push(`คืนสินค้า/แจ้งปัญหา ${s.cases} ครั้ง`);
  return out;
}

/** ระดับที่แนะนำ: ไม่รับของหลังส่ง 2 ครั้งขึ้นไป หรือยกเลิกเอง ≥ 5 และเกินครึ่ง = แบล็กลิสต์ · ที่เหลือ = เฝ้าระวัง */
export function suggestLevel(s: BuyerStats): RiskLevel {
  if (s.after_ship_cancels >= 2) return "blacklist";
  if (s.buyer_cancels >= 5 && s.buyer_cancels >= s.orders / 2) return "blacklist";
  return "watch";
}

/** คะแนนเรียงรายการเสนอ (หนักก่อน) */
export const suggestScore = (s: BuyerStats): number => s.after_ship_cancels * 10 + s.cases * 6 + s.buyer_cancels * 2 + (s.orders ? (s.buyer_cancels / s.orders) * 3 : 0);

/** สรุปประวัติสั้น ๆ (คอลัมน์ "ประวัติ" + ข้อความเตือนสถานีแพ็ค) */
export function statsSummary(s: BuyerStats | null | undefined): string {
  if (!s) return "";
  const parts: string[] = [];
  if (s.after_ship_cancels) parts.push(`ไม่รับของ ${s.after_ship_cancels}`);
  if (s.buyer_cancels) parts.push(`ยกเลิกเอง ${s.buyer_cancels}`);
  if (s.cases) parts.push(`คืน/ปัญหา ${s.cases}`);
  return parts.length ? `${parts.join(" · ")} (จาก ${s.orders} ใบ)` : `${s.orders} ใบ ไม่มีประวัติเสีย`;
}

/** ข้อความเตือน (สถานีแพ็ค / หน้าออเดอร์) */
export function riskWarnText(level: RiskLevel, reason: string | null | undefined): string {
  const head = level === "blacklist" ? "ผู้ซื้อนี้อยู่ในแบล็กลิสต์" : "ผู้ซื้อนี้อยู่ในรายชื่อเฝ้าระวัง";
  const tail = level === "blacklist" ? "เช็กกับหัวหน้าก่อนส่ง · อัดคลิปแพ็คให้ชัด" : "อัดคลิปแพ็คให้ชัด · เช็กของให้ครบก่อนปิดกล่อง";
  return `${head}${reason?.trim() ? ` — ${reason.trim()}` : ""} · ${tail}`;
}

/** ล้างค่าเหตุผลที่พิมพ์มา */
export const cleanReason = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null);
