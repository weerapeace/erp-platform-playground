/**
 * 💬 ข้อความลูกค้าในออเดอร์ (platform_orders.raw) — ตัวเล็ก แยกจาก lib/gift-card-design ให้หน้าอื่น (ศูนย์ออเดอร์) import ได้โดยไม่ดึงตัววาดการ์ดทั้งก้อน
 * pure · ใช้ได้ทั้ง server/client · เทสต์อยู่ใน lib/__tests__/gift-card-design.test.ts
 */
type RawLike = { shopee?: { message_to_seller?: unknown }; tiktok?: { buyer_message?: unknown }; lazada?: { remarks?: unknown; gift_message?: unknown }; line_shopping?: { remarkBuyer?: unknown; remarkRecipient?: unknown; isGift?: unknown }; buyer_message?: unknown; note?: unknown; gift_message?: unknown } | null | undefined;
const txt = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
/**
 * ข้อความลูกค้าในออเดอร์ (platform_orders.raw) — Shopee message_to_seller · TikTok buyer_message · Lazada remarks/gift_message
 *   LINE SHOPPING remarkBuyer (+ remarkRecipient = ข้อความถึงผู้รับ ต่อท้าย) · สร้างเอง note
 */
export function buyerNoteOf(raw: unknown): string | null {
  const r = raw as RawLike;
  const ls = r?.line_shopping;
  const line = [txt(ls?.remarkBuyer), txt(ls?.remarkRecipient) ? `ข้อความถึงผู้รับ: ${txt(ls?.remarkRecipient)}` : null].filter(Boolean).join("\n") || null;
  const cands = [r?.shopee?.message_to_seller, r?.tiktok?.buyer_message, r?.lazada?.gift_message, r?.lazada?.remarks, line, r?.gift_message, r?.buyer_message, r?.note];
  for (const c of cands) if (txt(c)) return txt(c);
  return null;
}
/** ลูกค้าติ๊ก "เป็นของขวัญ" ในร้าน (ตอนนี้ LINE SHOPPING isGift) → นับเป็นงานการ์ด/ห่อ แม้ไม่มีข้อความ */
export function isGiftOrder(raw: unknown): boolean {
  const g = (raw as RawLike)?.line_shopping?.isGift;
  return g === true || g === "true";
}

const CARD_RE = /การ์ด|card|อวยพร|ข้อความ(?:แนบ|ถึง)|วันเกิด|birthday|hbd|ครบรอบ|anniversary|valentine|วาเลนไทน์|ขอบคุณ(?:แม่|พ่อ)|congrat|ยินดี(?:ด้วย|กับ)|รับปริญญา|graduat/i;
const WRAP_RE = /ห่อ|ริบบิ้น|ribbon|wrap/i;
/** ปฏิเสธ: "ไม่ใส่การ์ด" "ไม่ต้องห่อ" "no card" = ไม่ได้ขอ */
const NO_RE = /ไม่(?:ต้องการ|ต้อง|เอา|รับ|ขอ)?\s*(?:ใส่|เขียน|แนบ|มี)?\s*(?:การ์ด|ห่อ)|(?:\bno|\bwithout|don'?t)\s+(?:gift\s*)?(?:card|wrap)/gi;
/** "ห่อเป็นของขวัญวันเกิด" = บอกว่าห่อเป็นอะไร ไม่ได้ขอการ์ด (นับเฉพาะตอนมีคำว่าห่อด้วย) */
const GIFT_FOR_RE = /ของขวัญ(?:ใน|สำหรับ)?\s*(?:วันเกิด|(?:วัน)?ครบรอบ|(?:วัน)?วาเลนไทน์|(?:วัน)?รับปริญญา)|(?:birthday|anniversary|valentine'?s?(?:\s+day)?|graduation)\s+(?:gift|present)/gi;
/**
 * 🎁 ลูกค้าขอ "การ์ด" หรือ "ห่อ" (ตัวอ่านเดียวของทั้งระบบ — รายการงานพิเศษ · ฟอร์มคำสั่งพิเศษ · หน้าแพ็ก)
 *   พูดถึงห่ออย่างเดียว = wrap · การ์ดอย่างเดียว = card · ทั้งคู่ = ทั้งสอง · ทั้งคู่ false = ไม่ชัด (เช่น "เป็นของขวัญ") ห้ามเดาว่าเป็นการ์ด
 *   บั๊ก 2026-12-27: "use a gift wrap" รายการขึ้น "ห่อ" แต่ฟอร์มติ๊ก "การ์ดธรรมดา" เพราะอ่านคนละตัว
 */
export function noteGiftWants(note: string | null | undefined): { card: boolean; wrap: boolean } {
  const s = (note ?? "").replace(NO_RE, " ");
  const wrap = WRAP_RE.test(s);
  return { card: CARD_RE.test(wrap ? s.replace(GIFT_FOR_RE, " ") : s), wrap };
}
