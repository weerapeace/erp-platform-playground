/**
 * ลิงก์ "ทำต่อใน ERP" จากแชต LINE (ผู้ช่วยสั่งงาน) — โทเคนเซ็นด้วย HMAC ไม่ต้องเก็บฐานข้อมูล · server เท่านั้น
 *   ใส่ใน URL เป็น ?va=<token> → ผู้ช่วยในหน้าเว็บ (components/voice-assistant) ถาม GET /api/voice-assistant/link?t= แล้วเปิดฟอร์ม/ตัวช่วยเดิมพร้อมค่า
 *   ผูกกับผู้ใช้คนที่สั่ง (คนอื่นเปิดลิงก์ = ใช้ไม่ได้) · อายุ 1 วัน · ไม่บันทึกอะไรเอง — คนกดบันทึกในฟอร์มเดิม (สิทธิ์ + ประวัติตามปกติ)
 */
import crypto from "crypto";
import type { VoiceSkuDraft } from "@/lib/voice-assistant";

const SECRET = process.env.APPROVAL_TOKEN_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || "dev-approval-secret";
const PURPOSE = "voice-link-v1";

/** สิ่งที่หน้าเว็บทำต่อ (ทุกแบบ = เปิดฟอร์ม/ตัวช่วยเดิม ไม่บันทึกเอง) */
export type VoiceLinkPayload =
  | { k: "sku"; sku: VoiceSkuDraft; tagId: string | null }
  | { k: "new"; href: string; values: Record<string, string> }
  | { k: "shops"; parent: { id: string; code: string; name: string | null; brandId: string | null }; codes: string[];
      source?: { listing_id: string; platform_code: string; platform_name: string } };

const sig = (body: string) => crypto.createHmac("sha256", SECRET).update(`${PURPOSE}.${body}`).digest("base64url").slice(0, 32);

export function signVoiceLink(userId: string, payload: VoiceLinkPayload, ttlHours = 24): string {
  const body = Buffer.from(JSON.stringify({ u: userId, e: Math.floor(Date.now() / 1000) + ttlHours * 3600, p: payload })).toString("base64url");
  return `${body}.${sig(body)}`;
}

/** ถูกต้อง + ยังไม่หมดอายุ + เป็นของผู้ใช้คนนี้ → payload · ไม่งั้น null (ไม่บอกเหตุผลละเอียด) */
export function verifyVoiceLink(token: string, userId: string): VoiceLinkPayload | null {
  try {
    const [body, s] = String(token || "").split(".");
    if (!body || !s || s.length !== 32) return null;
    const a = Buffer.from(sig(body)), b = Buffer.from(s);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const j = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { u?: string; e?: number; p?: VoiceLinkPayload };
    if (!j.p || j.u !== userId || !j.e || j.e < Math.floor(Date.now() / 1000)) return null;
    return j.p;
  } catch { return null; }
}
