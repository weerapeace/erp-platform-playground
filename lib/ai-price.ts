/**
 * ป้ายราคาปุ่ม AI (ของกลาง) — ส่วน pure ใช้ได้ทั้งหน้าจอและเซิร์ฟเวอร์
 *
 * เจ้าของสั่ง 2026-12-14: "ทุกปุ่มที่กดให้ AI ทำผ่าน API ต้องโชว์ราคาให้แอดมินเห็นทุกครั้ง · ทำเป็นของกลาง" (แบบ A + ข้อ 1-6)
 *   แอดมิน (สิทธิ์ admin.paid_services) เห็น ~ราคาต่อครั้ง + รุ่น · ชี้/แตะป้าย = ยอดฟีเจอร์นี้เดือนนี้ · กดเสร็จ = แจ้งมุมจอราคาจริงครั้งนั้น
 *   พนักงานไม่เห็นเงิน — เห็นแค่ "ใช้ได้อีก N ครั้ง" เมื่อมีโควตา/งบแบบหยุด (กฎเดิม 2026-11-16)
 *   งานที่วิ่งบน Claude = "เครดิต Claude" (สีม่วง) แยกจากเงินบาท (สีส้ม)
 *
 * หน้าจอ: components/ai-price-tag (AiPriceTag · useAiPrice · useAiCostNotice) · API: /api/ai/price · เซิร์ฟเวอร์: lib/ai-price-server
 * ราคาคิดจากศูนย์ AI ที่เดียว (lib/paid-services perCallThb + จำนวนคำเฉลี่ยใช้จริง) — ห้ามคิดราคาเองในหน้า
 * คู่มือ docs/ai-price-tag.md · เทสต์กันลืม lib/__tests__/ai-price-tag.test.ts
 */
import { AI_MODEL_CHOICES } from "@/lib/ai-caption-models";

/** ข้อมูลป้ายราคาของ 1 ฟีเจอร์ (key ในทะเบียน lib/paid-services) สำหรับคนที่กำลังดู */
export type AiPriceInfo = {
  key: string;
  /** รุ่นที่จะใช้ (ทุกคนเห็นได้ — ไม่ใช่ตัวเลขเงิน) */
  model?: string | null;
  /** ผู้ดูแลเปิดฟีเจอร์นี้อยู่ไหม (ศูนย์ AI) */
  on: boolean;
  /** คนนี้ใช้ได้ไหม (ศูนย์ AI → ใครใช้ได้) */
  access: boolean;
  /** ใช้ได้อีกกี่ครั้ง (null = ไม่จำกัด) · shared = ตัวจำกัดคืองบรวมของทีม */
  remaining: number | null;
  limit: number | null;
  shared: boolean;
  /** ราคา — ส่งมาเฉพาะคนมีสิทธิ์ admin.paid_services */
  cost?: AiPriceCost;
};
export type AiPriceCost = {
  /** รุ่นที่จะใช้จริง (null = ยังไม่รู้ ใช้ราคารุ่นถูกสุดประมาณ) */
  model: string | null;
  /** วิ่งบน Claude = จ่ายจากเครดิต Claude ไม่ใช่เงินบาท */
  credit: boolean;
  /** ราคาประมาณต่อครั้ง (บาท หรือมูลค่าเครดิตเป็นบาท) */
  per_call_thb: number;
  /** history = เฉลี่ยจากที่ใช้จริง 90 วัน · estimate = ยังไม่เคยใช้ ประมาณจากทะเบียน */
  source: "history" | "estimate";
  /** ยอดฟีเจอร์นี้เดือนนี้ (ทั้งทีม · นับเครดิต Claude ด้วย) */
  month_calls: number;
  month_thb: number;
};
/** ราคาจริงของรอบที่เพิ่งกด (อ่านจากบันทึกการใช้ paid_service_usage) */
export type AiLastCost = { calls: number; thb: number; credit: boolean; model: string | null };

/** ฟีเจอร์ที่ต้องมีป้ายราคา = งาน GPT/Claude (ai_chat) ในทะเบียน */
export const AI_PRICE_KIND = "ai_chat";

/** เงินแบบสั้น: ฿0.058 · ฿1.25 · <฿0.001 */
export function formatAiThb(v: number): string {
  if (!Number.isFinite(v) || v <= 0) return "฿0";
  if (v < 0.001) return "<฿0.001";
  if (v < 0.1) return `฿${v.toFixed(3)}`;
  if (v < 1000) return `฿${v.toFixed(2)}`;
  return `฿${Math.round(v).toLocaleString("en-US")}`;
}

/** ชื่อรุ่นแบบสั้นบนป้าย: "Claude Sonnet 5.5 (แนะนำ)" → "Sonnet 5.5" · "gpt-5.4-mini (รุ่นใหม่)" → "gpt-5.4-mini" */
export function shortModelLabel(model: string | null | undefined): string {
  if (!model) return "";
  const m = AI_MODEL_CHOICES.find((x) => x.id === model);
  const label = (m?.label_en ?? m?.label ?? model).replace(/\s*\(.*\)\s*$/, "").trim();
  return label.replace(/^Claude\s+/i, "");
}

/**
 * ฟีเจอร์ AI ที่ "ยังไม่ได้ใส่ป้ายราคา" (แบบ A ที่เจ้าของเลือก = ทยอยใส่ทีละกลุ่ม)
 *   ใส่ป้ายให้ปุ่มของฟีเจอร์ไหนแล้ว → เอา key ออกจากรายการนี้ (เทสต์จะเตือนถ้าลืมเอาออก)
 *   ฟีเจอร์ AI ใหม่ห้ามเพิ่มที่นี่ — ต้องวาง <AiPriceTag k="…" /> ข้างปุ่มเลย (เทสต์บังคับ)
 */
export const AI_PRICE_TAG_PENDING: readonly string[] = [
  "ai.voice_assistant", "ai.caption", "ai.mass_plan", "ai.marketing_weekly", "ai.brand_profile",
  "ai.tag_setup", "ai.desc_highlights", "ai.swatch_read", "ai.studio_read_image", "ai.studio_copy", "ai.studio_copy_sets", "ai.count_voice_fill",
  "ai.attr_fill", "ai.seller_bill", "ai.seller_bill_image", "ai.delivery_bill", "ai.design_line", "ai.design_idea", "ai.order_capture",
  "ai.gift_card", "ai.review_reply", "ai.review_issues", "ai.work_log", "ai.bag_draft", "ai.pattern_label", "ai.note_dims", "ai.bom_draft_chat",
  "ai.bom_draft_note", "ai.pattern_coach", "ai.team_split", "cf.mail_read", "ai.loan_schedule_ocr", "ai.statement_ocr", "ai.change_request",
  "ai.book_library", "ai.book_photo", "ai.book_cover_web", "ai.subscription_lookup",
];

/** ฟีเจอร์ AI ที่ไม่มีปุ่มให้คนกด (ทำเองอัตโนมัติ เช่น ตั้งเวลา/LINE) — ไม่ต้องมีป้าย · ใส่พร้อมเหตุผลในคอมเมนต์ */
export const AI_PRICE_NO_BUTTON: readonly string[] = [];
