/**
 * ดึงค่าธรรมเนียมจริงรายออเดอร์ของ TikTok Shop (server เท่านั้น) — ใช้โดย /api/cron/platform-fees
 * --------------------------------------------------------------------------
 * เจ้าของเลือก 2026-12-05 (สเปกช่องทางขาย ข้อ 3.3 · ข้อเสนอ 2): เขียนรอไว้ เริ่มดึงเองเมื่อแอปได้สิทธิ์การเงิน
 *   ต้องมีสิทธิ์ seller.finance.info (Partner Center › App & Service › แอปของเรา › จัดการ API › Finance → เผยแพร่ แล้วในระบบกด ตัดการเชื่อมต่อ + เชื่อมต่อ TikTok ใหม่)
 *   API: GET /finance/202501/orders/{order_id}/statement_transactions (อ่านอย่างเดียว ไม่แก้อะไรบนร้าน) · แปลงคำตอบ = lib/tiktok-income
 */
import { ttsApi } from "@/lib/tiktok-shop";
import { tiktokDedCat } from "@/lib/order-profit-calc";
import { ttsIncomeOf, type TtsIncome } from "@/lib/tiktok-income";

export const TTS_FINANCE_SCOPE = "seller.finance.info";
/** กุญแจร้านนี้มีสิทธิ์ดูการเงินไหม (ดูจาก granted_scopes ที่ได้ตอนเชื่อมต่อ/ต่ออายุ) */
export const ttsHasFinanceScope = (scopes: readonly string[] | null | undefined): boolean => (scopes ?? []).some((s) => s === TTS_FINANCE_SCOPE || /finance/i.test(s));

export async function ttsOrderIncome(accessToken: string, shopCipher: string, orderId: string): Promise<TtsIncome> {
  const d = await ttsApi("GET", `/finance/202501/orders/${encodeURIComponent(orderId)}/statement_transactions`, accessToken, {
    query: { shop_cipher: shopCipher }, scope: `Finance Information (${TTS_FINANCE_SCOPE})`,
  });
  return ttsIncomeOf(d, tiktokDedCat);
}
