/**
 * ผู้ช่วยเสียง — ด่าน "ใครใช้ได้" (ฝั่งเซิร์ฟเวอร์) · ใช้ทั้ง /api/voice-assistant/command และ /transcribe
 *
 * ช่วงทดลอง (เจ้าของสั่งเริ่ม 2026-11-27): ค่าเริ่ม = เฉพาะแอดมิน (คนที่มีสิทธิ์ admin.paid_services)
 * เปิดให้คนอื่น = ศูนย์ AI (/admin/paid-services) → "ผู้ช่วยเสียง — เข้าใจคำสั่ง" → ใครใช้ได้ = เฉพาะที่เลือก → เลือกบทบาท/คน
 * (กติกาเดียวกับฟีเจอร์ AI อื่น: ตั้ง "เฉพาะที่เลือก" = รายชื่อตัดสิน · "ทุกคน" = ต้องมีสิทธิ์พื้นฐาน ซึ่งของผู้ช่วยเสียง = แอดมิน)
 */
import { apiCan } from "@/lib/api-auth";
import { aiTranscribe, featureAccess, pickedProvider, type UseCtx } from "@/lib/paid-services-server";
import { supabaseAdmin } from "@/lib/supabase-admin";
import { normalizeVoiceSettings, VOICE_SETTINGS_KEY, type VoiceSettings } from "@/lib/voice-assistant";

export const VOICE_FEATURE_KEY = "ai.voice_assistant";

export async function voiceAllowed(request: Request, userId: string): Promise<boolean> {
  return featureAccess(VOICE_FEATURE_KEY, { request, userId }, await apiCan(request, "admin.paid_services"));
}


/** ค่าตั้งผู้ช่วยเสียง (หน้า /admin/voice-assistant) — ยังไม่เคยตั้ง/อ่านไม่ได้ = ค่าเริ่มต้น (ทุกคำสั่งเปิด · โหมดเปิดฟอร์ม) */
export async function loadVoiceSettings(): Promise<VoiceSettings> {
  try {
    const { data } = await supabaseAdmin().from("ui_config").select("value").eq("key", VOICE_SETTINGS_KEY).maybeSingle();
    return normalizeVoiceSettings((data as { value?: unknown } | null)?.value ?? null);
  } catch {
    return normalizeVoiceSettings(null);
  }
}

/** ด่าน "ใครใช้ได้" แบบรู้แค่ id ผู้ใช้ (ข้อความ LINE ไม่มีการล็อกอินผ่านเบราว์เซอร์) — กฎเดียวกับ voiceAllowed */
export async function voiceAllowedForUser(userId: string, canManageAi: boolean): Promise<boolean> {
  return featureAccess(VOICE_FEATURE_KEY, { userId }, canManageAi);
}

/** ตัวอย่างประโยคจริง (ไทยปนอังกฤษ) — บอกตัวถอดเสียงว่าเขียนชื่อ/รหัสอังกฤษเป็นตัวอังกฤษ ตัวเลขเป็นเลขอารบิก */
const VOICE_STT_CONTEXT = "ผู้ใช้พูดคำสั่งงานในระบบหลังร้านเป็นภาษาไทย ปนชื่อสินค้าและรหัสภาษาอังกฤษ เช่น: เปิด PO-2026-0018. ลงสินค้า Ma tote ทุกร้าน. Ma tote ลงร้านไหนแล้ว. ก๊อปไปร้าน Lazada. หาสินค้าที่ชื่อมีคำว่า tote. สร้างลูกค้าใหม่ ชื่อร้านเจริญผล เบอร์ 081 234 5678. เพิ่ม SKU กระเป๋าผ้า สีดำ ราคา 120 บาท. ทำรายละเอียดสินค้า. เปิดหน้าใบสั่งซื้อ. เปิดหน้าปฏิทินคอนเทนต์. ไปหน้าสต็อก. Shopee, TikTok, LINE.";

// บริบทช่วยฟัง (ตัวอย่างประโยค + ชื่อแบรนด์) — แคช 5 นาที
let vocabCache: { at: number; text: string } | null = null;
export async function voiceSttContext(): Promise<string> {
  if (vocabCache && Date.now() - vocabCache.at < 300_000) return vocabCache.text;
  const admin = supabaseAdmin();
  const brands = await admin.from("brands").select("name").limit(40);
  const names = [...new Set(((brands.data ?? []) as { name?: string }[]).map((r) => String(r.name ?? "").trim()).filter(Boolean))];
  const text = (VOICE_STT_CONTEXT + (names.length ? ` ชื่อแบรนด์: ${names.join(", ")}.` : "")).slice(0, 600);
  vocabCache = { at: Date.now(), text };
  return text;
}


/** ถอดเสียงคำสั่ง (ปุ่มไมค์ + ข้อความเสียงใน LINE) — ด่านกลาง ai.voice_listen · รุ่นตามศูนย์ AI · ส่งบริบทสั้น (ตัวอย่างประโยค + แบรนด์) */
export async function transcribeVoiceAudio(audio: Blob, filename: string, secondsHint: number, ctx: UseCtx) {
  const [model, prompt] = await Promise.all([pickedProvider("ai.voice_listen"), voiceSttContext().catch(() => "")]);
  return aiTranscribe("ai.voice_listen", audio, filename, { prompt, model: model ?? "gpt-4o-transcribe", secondsHint }, ctx);
}
