/**
 * ทะเบียนกลาง "AI และ API ที่เสียเงิน" (ไฟล์ pure ใช้ได้ทั้งหน้าจอ + API + เทสต์) — หน้า /admin/paid-services
 *
 * ทุกจุดในโค้ดที่เรียก AI / บริการเสียเงิน ต้องลงทะเบียนที่นี่ และเรียกผ่านด่านกลาง lib/paid-services-server:
 *   GPT (OpenAI)      → aiChat("<key>", …)          แทนการยิง OpenAI ตรง
 *   Cloudflare AI     → getAiFor("<key>")           แทน getAi()
 *   อื่น ๆ (สลิป/LINE/อีเมล) → serviceOn("<key>") ก่อนเรียก + logServiceUse("<key>", …)
 * เทสต์ lib/__tests__/paid-services-guard.test.ts ไล่ตรวจโค้ดทั้งระบบ — เรียกตรง / ใช้ key ที่ไม่ลงทะเบียน / files ไม่ตรง = เทสต์ไม่ผ่าน
 *
 * เพิ่มจุดใหม่: (1) เพิ่มแถวใน PAID_SERVICES (key ไม่ซ้ำ · files = ไฟล์ที่เรียกจริง) (2) เรียกผ่านด่านกลางด้วย key นั้น
 * ค่าที่แอดมินเปลี่ยน (เปิด/ปิด · โมเดล) เก็บในตาราง paid_service_settings · ไม่มีแถว = ค่าเริ่มต้น (เปิด · โมเดลเดิมของระบบ)
 */
import { AI_MODEL_CHOICES, reasoningExtraOut, type ReasoningEffort } from "@/lib/ai-caption-models";

export type PaidProvider = "openai" | "cloudflare" | "easyslip" | "line" | "email" | "shippop" | "google" | "freepik";
/** ai_chat = เลือกโมเดลได้ + คิดเงินตามคำ · ai_ocr = AI ฟรีตามโควตา · per_call = คิดต่อครั้ง/ตามโควตา · locked = ปิดไม่ได้ (โชว์อย่างเดียว) */
export type PaidKind = "ai_chat" | "ai_ocr" | "per_call" | "locked";

export type PaidService = {
  key: string;
  th: string; en: string;
  /** หมวดงาน (หัวข้อในตาราง) */
  group: string;
  /** ใช้ที่หน้าไหน (ภาษาคน) */
  usedAt: string;
  provider: PaidProvider;
  kind: PaidKind;
  /** ปิดแล้วเกิดอะไร (โชว์ในหน้า) */
  offBehavior: string;
  /** ราคาโดยประมาณ (ภาษาคน) */
  costHint: string;
  /** ไฟล์ที่เรียกจริง — เทสต์ตรวจว่าไฟล์มีอยู่และอ้าง key นี้ */
  files: string[];
  /** จำนวนคำต่อครั้งโดยประมาณ (ใช้คิด "ราคาต่อครั้ง" ตอนยังไม่มีประวัติการใช้) — ไม่ใส่ = ค่ากลาง DEFAULT_CALL_TOKENS */
  costProfile?: CallTokens;
  /** ใช้หลายที่ → เปิด-ปิดรายที่ได้ (เจ้าของขอ 2026-11-06) · ไฟล์ของแต่ละที่ต้องส่ง place: "<key>" (เทสต์ตรวจ) */
  places?: PaidPlace[];
  /** เปลี่ยนผู้ให้บริการได้ (ตัวแรก = ค่าเริ่ม) · ค่าที่เลือกเก็บ paid_service_settings.provider */
  providerChoices?: ProviderChoice[];
  /**
   * รุ่นที่ใช้เมื่อไม่ได้ตั้งเฉพาะ (เฉพาะ ai_chat · เจ้าของเลือกแบบ B 2026-11-27)
   *   "main" = งานเขียน/คิด → ทำตาม "รุ่นหลักของทั้งระบบ" (ui_config ai_main_model)
   *   "read" = งานอ่านบิล/รูป/เอกสาร → ทำตาม "รุ่นงานอ่าน" (ui_config ai_read_model · เจ้าของเลือก 2026-12-13) · ยังไม่ตั้ง = รุ่นที่ฟีเจอร์ส่งมาในโค้ด
   *   ไม่ใส่ = งานแปล/งานง่าย → ใช้รุ่นที่ฟีเจอร์ส่งมาในโค้ด (เหมาะกับงาน · คุมค่าใช้จ่าย)
   */
  modelTier?: "main" | "read";
};

/** ฟีเจอร์นี้ทำตามรุ่นหลักไหม (เมื่อยังไม่ได้ตั้งเฉพาะ) */
export const followsMain = (s: Pick<PaidService, "kind" | "modelTier"> | null | undefined) => !!s && s.kind === "ai_chat" && s.modelTier === "main";
/** ฟีเจอร์นี้ทำตาม "รุ่นงานอ่าน" ไหม (เมื่อยังไม่ได้ตั้งเฉพาะ · รุ่นงานอ่านว่าง = ใช้รุ่นในโค้ดเหมือนเดิม) */
export const followsRead = (s: Pick<PaidService, "kind" | "modelTier"> | null | undefined) => !!s && s.kind === "ai_chat" && s.modelTier === "read";
/** รุ่นของงานนี้มาจากไหน — own = ตั้งเฉพาะที่ศูนย์ AI · main = ตามรุ่นหลัก · read = ตามรุ่นงานอ่าน · fixed = รุ่นที่เหมาะกับงานนี้ (ในโค้ด) */
export type ModelSource = "own" | "main" | "read" | "fixed";
export const modelSource = (s: Pick<PaidService, "kind" | "modelTier">, ownModel: string | null | undefined, readModel?: string | null): ModelSource =>
  (ownModel ? "own" : followsMain(s) ? "main" : followsRead(s) && readModel ? "read" : "fixed");
export const MODEL_SOURCE_LABEL: Record<ModelSource, string> = { own: "ตั้งเฉพาะ", main: "ตามรุ่นหลัก", read: "ตามรุ่นงานอ่าน", fixed: "รุ่นที่เหมาะกับงานนี้" };
export const MODEL_SOURCE_LABEL_EN: Record<ModelSource, string> = { own: "Set here", main: "Main model", read: "Reading model", fixed: "Job's own model" };

/** ตัวเลือกผู้ให้บริการ — provider = ใช้หาว่าตั้งรหัสแล้วหรือยัง / แท็บ · id = ค่าที่เก็บ */
export type ProviderChoice = { id: string; th: string; provider: PaidProvider };
const OCR_CHOICES: ProviderChoice[] = [
  { id: "openai", th: "GPT (OpenAI) — อ่านภาษาไทยแม่นกว่า · ~0.02 บาท/รูป", provider: "openai" },
  { id: "cloudflare", th: "Cloudflare AI — ฟรีตามโควตา (ต้องตั้งรหัส Cloudflare)", provider: "cloudflare" },
];
/**
 * รุ่นถอดเสียงของผู้ช่วยเสียง (เลือกในศูนย์ได้ · ตัวแรก = ค่าเริ่ม) — id = ชื่อรุ่น OpenAI · thbPerMin = ราคา/นาทีของเสียง (36 บาท/USD · ราคา ณ 2026-11)
 * ใช้คิดค่าใช้จ่ายใน aiTranscribe ด้วย (รุ่นที่ไม่อยู่ในรายการ = ราคา whisper)
 */
export const TRANSCRIBE_CHOICES: (ProviderChoice & { thbPerMin: number })[] = [
  { id: "gpt-4o-transcribe", th: "gpt-4o-transcribe — แม่นสุด · ~0.02 บาท/คำสั่ง", provider: "openai", thbPerMin: 0.216 },
  { id: "gpt-transcribe", th: "gpt-transcribe — รุ่นใหม่ · ~0.013 บาท/คำสั่ง", provider: "openai", thbPerMin: 0.162 },
  { id: "gpt-4o-mini-transcribe", th: "gpt-4o-mini-transcribe — ถูกสุด · ~0.01 บาท/คำสั่ง", provider: "openai", thbPerMin: 0.108 },
  { id: "whisper-1", th: "whisper-1 — รุ่นเก่า · ~0.02 บาท/คำสั่ง", provider: "openai", thbPerMin: 0.216 },
];
/** ผู้ให้บริการที่ใช้อยู่ — ที่เลือกไว้ (ถ้ายังมีในตัวเลือก) → ตัวแรก · ไม่มีตัวเลือก = null */
export function effectiveChoice(svc: PaidService, picked: string | null | undefined): ProviderChoice | null {
  if (!svc.providerChoices?.length) return null;
  return svc.providerChoices.find((c) => c.id === picked) ?? svc.providerChoices[0];
}

/** "ที่ที่ใช้" ของบริการหนึ่ง — ค่าตั้งเก็บใน paid_service_settings key "<service>@<place>" · บันทึกการใช้ key เดียวกัน */
/** model = รุ่นที่เหมาะกับที่นี้ (แอดมินตั้งรุ่นทั้งบริการ/รายที่ในศูนย์ AI = ชนะ) */
export type PaidPlace = { key: string; th: string; files: string[]; model?: string };
/** รุ่นตั้งต้นของ "ที่" นี้ในทะเบียน — ไม่ได้ระบุ = null */
export const placeDefaultModel = (key: string, place?: string | null): string | null =>
  (place ? paidService(key)?.places?.find((p) => p.key === place)?.model : null) ?? null;
/** ที่ที่ไม่ได้ระบุ (โค้ดเก่า / ยังไม่ติดป้าย) */
export const OTHER_PLACE = "other";

export const PROVIDER_LABEL: Record<PaidProvider, string> = {
  openai: "OpenAI (GPT)", cloudflare: "Cloudflare AI", easyslip: "EasySlip", line: "LINE", email: "อีเมล", shippop: "Shippop", google: "Google Gemini", freepik: "Freepik",
};

const GPT_COST = "คิดตามจำนวนคำ · ดูราคาตามโมเดลที่เลือก";
const GPT_OFF = "ปุ่มนี้ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · กรอกเองได้ตามปกติ";

export const PAID_SERVICES: PaidService[] = [
  // ── ทั่วทั้งระบบ
  { key: "ai.translate", th: "แปลภาษา ไทย ↔ อังกฤษ", en: "Translate TH ↔ EN", group: "ทั่วทั้งระบบ",
    usedAt: "ตั๋วงาน · เว็บร้าน · สินค้า · ชื่อฟิลด์/แท็ก · คอนเทนต์ · จัดซื้อ", provider: "openai", kind: "ai_chat",
    offBehavior: "ยังแปลได้ — สลับไปใช้ตัวแปลฟรี (Cloudflare / Google) ซึ่งแปลตรงตัวกว่า", costHint: GPT_COST, files: ["app/api/ai/translate/route.ts"],
    places: [
      { key: "ticket", th: "ตั๋วงาน Pattern", files: ["app/design/pattern-tickets/create-modal.tsx", "app/design/pattern-tickets/ticket-drawer.tsx", "app/design/pattern-tickets/type-settings.tsx"] },
      { key: "website", th: "เว็บร้าน (ตัวจัดหน้าเว็บ · ศูนย์แปล · ข้อมูลเว็บ)", files: ["components/bilingual-field.tsx", "components/translation-table.tsx", "components/website-builder.tsx", "components/website-info-panel.tsx", "components/website-translation-center.tsx"] },
      { key: "product", th: "สินค้า (รายละเอียด · วัสดุ · ส่วนแทรก)", files: ["components/ai-product-detail/draft-editor.tsx", "components/detail-insert.tsx", "components/product-materials/material-view.tsx"] },
      { key: "fields", th: "ชื่อฟิลด์ / ตั้งค่าโมดูล / แท็ก", files: ["components/master-crud/studio-panel.tsx", "components/relation-multi/color-translate.tsx", "components/tag-organizer/index.tsx"] },
      { key: "form", th: "ฟอร์มข้อมูล (ปุ่มแปลรายช่อง · แปลทั้งหมด) — ตั้งต้นใช้ Claude Haiku", files: ["lib/field-translate-client.ts"], model: "claude-haiku-5-5" },
      { key: "listing", th: "ร่างลงร้าน (ชื่อ · รายละเอียด) — ตั้งต้นใช้ Claude Haiku", files: ["lib/field-translate-client.ts"], model: "claude-haiku-5-5" },
      { key: "content", th: "คอนเทนต์ (โน้ตบรีฟ · กระดานวาด)", files: ["app/tasks/content/content-brief.tsx", "components/canvas-sketch/index.tsx"] },
      { key: "purchasing", th: "จัดซื้อ (ใบสั่งซื้อ)", files: ["app/purchasing/orders/page.tsx"] },
      { key: "color", th: "ทะเบียนสี (ชื่อสีภาษาอังกฤษ)", files: ["components/color-swatch-manager/index.tsx"] },
      { key: OTHER_PLACE, th: "อื่น ๆ (ไม่ได้ระบุที่มา)", files: [] },
    ] },
  { key: "cf.translate", th: "แปลภาษา (ตัวสำรองฟรี)", en: "Translate (free fallback)", group: "ทั่วทั้งระบบ",
    usedAt: "ใช้เมื่อ GPT ปิด/ล่ม", provider: "cloudflare", kind: "ai_ocr",
    offBehavior: "ข้ามไปใช้ Google แปลฟรีแทน", costHint: "ฟรีตามโควตา (ทำงานเมื่อตั้งรหัส Cloudflare ไว้)", files: ["app/api/ai/translate/route.ts"] },
  // ผู้ช่วยเสียง (ปุ่มไมค์มุมจอ · components/voice-assistant) — 1 คำสั่ง = ฟัง 1 ครั้ง + เข้าใจ 1 ครั้ง
  { key: "ai.voice_listen", th: "ผู้ช่วยเสียง — ฟังเสียงเป็นข้อความ", en: "Voice assistant — speech to text", group: "ทั่วทั้งระบบ",
    usedAt: "ปุ่มไมค์มุมจอ (ทุกหน้า) — กดค้างแล้วพูด", provider: "openai", kind: "per_call",
    offBehavior: "สลับไปใช้ตัวฟังฟรีของเบราว์เซอร์ (Chrome/Edge/Safari) · เบราว์เซอร์ที่ไม่มีให้พิมพ์แทน",
    costHint: "~0.01–0.02 บาท/คำสั่ง (พูด ~5 วินาที · ตามรุ่นที่เลือก)", files: ["app/api/voice-assistant/transcribe/route.ts"], providerChoices: TRANSCRIBE_CHOICES },
  { key: "ai.voice_assistant", th: "ผู้ช่วยเสียง — เข้าใจคำสั่ง (เปิดหน้า · เพิ่ม SKU · ทำรายละเอียดสินค้า · ตั้งคำสั่งที่ /admin/voice-assistant)", en: "Voice assistant — understand commands", group: "ทั่วทั้งระบบ",
    usedAt: "ปุ่มไมค์มุมจอ (ทุกหน้า) + ปุ่ม \"สั่งด้วยเสียง\" และ \"จัดด้วย AI\" (หน้าต่างนำเข้า md) บนกระดานแผนผัง — ปิดฟีเจอร์นี้ = ปุ่มไมค์ซ่อน · ช่วงทดลอง \"ทุกคน\" = เฉพาะแอดมิน → เปิดให้คนอื่นที่ \"ใครใช้ได้ → เฉพาะที่เลือก\"", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มไมค์มุมจอ + ปุ่มสั่งด้วยเสียง/จัดด้วย AI บนกระดานซ่อน (นำเข้า md แบบแปลงในเครื่องยังใช้ได้) · ทำงานผ่านเมนูได้ตามปกติ",
    costHint: "~0.03 บาท/คำสั่ง (gpt-6-luna) · ~0.5 บาท (รุ่นใหญ่)", files: ["app/api/voice-assistant/command/route.ts", "app/api/voice-assistant/board/route.ts"], costProfile: { in: 4500, out: 300 } },
  // ── คอนเทนต์ / การตลาด
  { key: "ai.caption", modelTier: "main", th: "เขียนแคปชั่น AI", en: "AI captions", group: "คอนเทนต์ / การตลาด",
    usedAt: "คอนเทนต์ (ทีละช่อง / ทั้งใบ) · อัลบั้มคอนเทนต์", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST,
    files: ["app/api/ai/caption/route.ts", "app/api/ai/caption-all/route.ts", "app/api/ai/caption-options/route.ts", "app/api/ai/caption-draft/route.ts", "app/api/content-albums/[id]/ai-caption/route.ts"],
    places: [
      { key: "single", th: "คอนเทนต์ — เขียนทีละช่อง", files: ["app/api/ai/caption/route.ts"] },
      { key: "all", th: "คอนเทนต์ — เขียนทั้งใบ (ทุกแพลตฟอร์ม)", files: ["app/api/ai/caption-all/route.ts"] },
      { key: "album", th: "อัลบั้มคอนเทนต์", files: ["app/api/content-albums/[id]/ai-caption/route.ts"] },
      { key: "options", th: "คอนเทนต์ — เขียนหลายแบบให้เลือก", files: ["app/api/ai/caption-options/route.ts"] },
      { key: "draft", th: "คอนเทนต์ — ให้ AI ร่าง (ตั้งค่าต่อแบรนด์ · สร้างแฮชแท็ก · ย่อ · หลายโพสต์)", files: ["lib/caption-draft-server.ts"] },
    ] },
  { key: "ai.mass_plan", modelTier: "main", th: "วางแผนคอนเทนต์ทั้งชุด", en: "Mass content plan", group: "คอนเทนต์ / การตลาด",
    usedAt: "แผนคอนเทนต์ (ร่างทีละหลายโพสต์ · หาไอเดียรายวัน)", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST, files: ["app/api/ai/mass-plan/route.ts", "app/api/ai/mass-ideas/route.ts"] },
  { key: "ai.photo_describe", modelTier: "read", th: "อ่านรูปเก็บคำบรรยาย (วางแผนแบบ Mass)", en: "Photo description reader (mass plan)", group: "คอนเทนต์ / การตลาด",
    usedAt: "ปฏิทินคอนเทนต์ → วางแผนแบบ Mass → แผ่นรวมรูป → ปุ่ม AI อ่านรูป (1 รูป = 1 ครั้ง · รูปที่อ่านแล้วใช้คำเดิมฟรี · อ่านใหม่ทีละรูปได้)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI อ่านรูป ขึ้นข้อความว่าผู้ดูแลปิดไว้ · แผ่นรวมรูปมีเลข/วางคำตอบจาก prompt ใช้ได้ตามปกติ", costHint: "ประมาณ 0.05–0.2 บาท/รูป (รุ่นอ่านรูป)", files: ["app/api/marketing/photo-describe/route.ts", "lib/marketing/photo-describe-server.ts"], costProfile: { in: 1400, out: 160 } },
  { key: "ai.promo_video", modelTier: "main", th: "สตูดิโอวิดีโอโปรโมท (AI ร่างคลิป · ตรวจคลิป · แคปชัน)", en: "Promo video studio (AI draft · check · caption)", group: "คอนเทนต์ / การตลาด",
    usedAt: "สตูดิโอวิดีโอโปรโมท (/marketing/promo-video) — ทำคลิปจากประโยคเดียว · AI ตรวจคลิปก่อนส่งออก (ส่งภาพ 3-4 เฟรม) · หัวข้อ + แคปชันตามโทนแบรนด์", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI ในสตูดิโอขึ้นข้อความว่าผู้ดูแลปิดไว้ · ทำคลิปเอง/ตรวจแบบไม่ใช้ AI ได้ตามปกติ", costHint: GPT_COST, files: ["app/api/promo-video/ai/route.ts"],
    places: [
      { key: "draft", th: "ทำคลิปจากประโยคเดียว", files: ["app/api/promo-video/ai/route.ts"] },
      { key: "check", th: "AI ตรวจคลิปก่อนส่งออก", files: ["app/api/promo-video/ai/route.ts"] },
      { key: "caption", th: "หัวข้อ + แคปชันตามโทนแบรนด์", files: ["app/api/promo-video/ai/route.ts"] },
    ] },
  { key: "ai.promo_svg_art", th: "สตูดิโอวิดีโอ — Claude วาดป้าย/สติกเกอร์ (ภาพเส้น · แบบสวย)", en: "Promo video — Claude draws stickers/badges (vector · best)", group: "คอนเทนต์ / การตลาด",
    usedAt: "สตูดิโอวิดีโอโปรโมท → แผงซ้าย แท็บ สร้าง → Claude วาด (คุณภาพ: สวย) · 1 ครั้ง = 1–4 แบบ หรือแก้แบบที่เลือก · ตั้งต้นใช้ Claude Opus (เครดิต Claude)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม Claude วาด ขึ้นข้อความว่าผู้ดูแลปิดไว้ · ใช้โหมด Gemini / ChatGPT (คัดลอก prompt ไปวาดเอง ฟรี) หรือของแต่งสำเร็จรูปได้ตามปกติ",
    costHint: "ประมาณ 1.5–3 บาท/แบบ (Claude Opus · ครั้งละ 4 แบบ ≈ 6–10 บาท · จ่ายจากเครดิต Claude)", files: ["app/api/promo-video/svg-art/route.ts"], costProfile: { in: 1800, out: 9000 } },
  { key: "ai.promo_svg_art_cheap", th: "สตูดิโอวิดีโอ — Claude วาดป้าย/สติกเกอร์ (ภาพเส้น · แบบประหยัด)", en: "Promo video — Claude draws stickers/badges (vector · economy)", group: "คอนเทนต์ / การตลาด",
    usedAt: "สตูดิโอวิดีโอโปรโมท → แผงซ้าย แท็บ สร้าง → Claude วาด (คุณภาพ: ประหยัด) · ตั้งต้นใช้ Claude Haiku (เร็ว ถูกมาก · สวยน้อยกว่า)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มคุณภาพ ประหยัด ขึ้นข้อความว่าผู้ดูแลปิดไว้ · ใช้แบบสวย หรือโหมด Gemini / ChatGPT ได้ตามปกติ",
    costHint: "ประมาณ 0.05–0.2 บาท/แบบ (Claude Haiku · จ่ายจากเครดิต Claude)", files: ["app/api/promo-video/svg-art/route.ts"], costProfile: { in: 1800, out: 7000 } },
  { key: "ai.storefront_plan", modelTier: "main", th: "AI จัดหน้าร้าน (เลือกสินค้าหลัก + เลย์เอาต์)", en: "Storefront AI (key products + layout)", group: "คอนเทนต์ / การตลาด",
    usedAt: "แต่งหน้าร้าน (/tasks/storefront) → แท็บ AI → ให้ AI ร่าง · ไม่ส่งรูป ≈ 1–2 บาท/ครั้ง · ผลเป็นร่างให้ติ๊กก่อนใส่", provider: "openai", kind: "ai_chat",
    offBehavior: "แท็บ AI ขึ้นข้อความว่าผู้ดูแลปิดไว้ · แต่งหน้าร้านเองได้ตามปกติ", costHint: GPT_COST, files: ["app/api/ai/storefront-plan/route.ts"] },
  { key: "ai.marketing_weekly", modelTier: "main", th: "สรุปการตลาดรายสัปดาห์ (AI)", en: "Weekly marketing summary (AI)", group: "คอนเทนต์ / การตลาด",
    usedAt: "หน้าภาพรวมการตลาด → แท็บสรุปสัปดาห์ (บทสรุป + สิ่งที่ควรทำ + สรุปรีวิว · ทุกวันจันทร์ 08:30 อัตโนมัติ 1 ใบ + กดสร้างเอง) ≈ 1–3 บาท/ใบ", provider: "openai", kind: "ai_chat",
    offBehavior: "ใบสรุปยังสร้างได้ — มีแต่ตัวเลข ไม่มีบทสรุปจาก AI (พิมพ์เองได้)", costHint: GPT_COST, files: ["lib/marketing-weekly-server.ts"] },
  { key: "ai.brand_profile", modelTier: "main", th: "ร่างโปรไฟล์แบรนด์", en: "Brand profile draft", group: "คอนเทนต์ / การตลาด",
    usedAt: "การ์ดแบรนด์", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST, files: ["app/api/ai/brand-profile-draft/route.ts"] },
  { key: "ai.product_detail", modelTier: "main", th: "เขียนรายละเอียดสินค้า", en: "Product description writer", group: "สินค้า / เว็บร้าน",
    usedAt: "หน้าสินค้า (รายละเอียดสำหรับเว็บ/แพลตฟอร์ม)", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST, files: ["app/api/ai/product-detail/route.ts"] },
  { key: "ai.tag_setup", th: "ช่วยตั้งค่าประเภทสินค้า (แท็ก + กฎ)", en: "Product-type setup helper", group: "สินค้า / เว็บร้าน",
    usedAt: "ป๊อป ✨ AI ร่างรายละเอียดสินค้า → สร้างแท็ก / ⚙ ตั้งค่าประเภทนี้ → ✨ ให้ AI ช่วยคิด (รุ่นถูก gpt-4o-mini ข้อความล้วน)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม ✨ ให้ AI ช่วยคิด ขึ้นข้อความว่าผู้ดูแลปิดไว้ · กรอกเองได้ตามปกติ", costHint: GPT_COST, files: ["app/api/ai/tag-setup/route.ts"] },
  { key: "ai.desc_highlights", modelTier: "main", th: "คิดจุดเด่นสินค้าจากรูป (7 ข้อ)", en: "Product highlights from photos", group: "สินค้า / เว็บร้าน",
    usedAt: "หน้าสินค้า → ＋ แทรก (Description) → ขั้นจุดเด่น → ✨ AI ดูรูป · ตรวจ Description เดิมว่าตรงรูปไหม", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม ✨ AI ในขั้นจุดเด่นขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · ติ๊กข้อความสำเร็จรูป / พิมพ์เองได้ตามปกติ",
    costHint: "ประมาณ 0.1–0.4 บาท/ครั้ง (ดูรูปไม่เกิน 6 รูป · ขึ้นกับรุ่น) · จำกัดจำนวนครั้งต่อคนได้", files: ["app/api/ai/desc-highlights/route.ts"], costProfile: { in: 19300, out: 900 } },
  { key: "ai.shop_reference", modelTier: "read", th: "จัดผังจากรูป", en: "Room photo layout", group: "สินค้า / เว็บร้าน",
    usedAt: "จัดร้าน → จัดผังจากรูป", provider: "openai", kind: "ai_chat",
    offBehavior: "จัดวางเองได้ตามเดิม", costHint: "คิดตามโมเดลและโทเคนต่อภาพ", files: ["app/api/shop-planner/reference/route.ts"] },
  { key: "ai.swatch_read", modelTier: "read", th: "อ่านแผงผ้าจากรูป (หาชิ้นสี + ตั้งรหัส)", en: "Swatch board reader", group: "สินค้า / เว็บร้าน",
    usedAt: "หน้า SKU → แท็บ Swatch (แผงผ้า) → ปุ่ม อ่านจากรูป (1 รูป = 1 ครั้ง)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม อ่านจากรูป ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · ตีกรอบชิ้นเอง / แบ่งกรอบเท่า ๆ กัน ใช้ได้ตามปกติ",
    costHint: "ประมาณ 0.2 บาท/รูป (gpt-4.1-mini) · 0.5–0.7 บาท (gpt-5.4-mini)", files: ["app/api/sku-swatches/ai-read/route.ts"] },
  { key: "ai.studio_read_image", modelTier: "read", th: "Studio — AI อ่านรูปตัวอย่าง (สี · กล่องจัดวาง · ฟอนต์)", en: "Creative Studio reference reader", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → โปรเจกต์ → แท็บ รูปตัวอย่าง → ปุ่ม AI อ่านรูป (1 รูป = 1 ครั้ง · รูปเดิมที่อ่านแล้วใช้ผลเดิมฟรี) · Creative Studio → ชุดทดสอบเอฟเฟกต์ 50 แบบ → ปุ่ม AI อ่าน / อ่านที่ยังไม่อ่าน (โชว์ราคารวมก่อนกด)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI อ่านรูป ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · ใส่สี / วาดกล่องจัดวาง / เลือกฟอนต์เอง ใช้ได้ตามปกติ",
    costHint: "ประมาณ 0.2 บาท/รูป (gpt-4.1-mini) · จำกัดจำนวนครั้งต่อคนได้", files: ["app/api/studio/references/[refId]/read/route.ts", "app/api/studio/effects/[caseNo]/read/route.ts"], costProfile: { in: 3600, out: 900 } },
  { key: "ai.studio_type_art", th: "Studio — สร้างตัวหนังสือศิลป์ (รูป AI พื้นใส)", en: "Creative Studio AI lettering image", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → โปรเจกต์ → แท็บ ตัวหนังสือ → ปุ่ม สร้าง 4 แบบ (GPT Image · ครั้งละ 1–4 รูป · มีเพดานต่อโปรเจกต์)", provider: "openai", kind: "per_call",
    offBehavior: "ปุ่มสลับเป็น \"โหมด prompt\" ให้เอง — คัดลอก prompt ไปวางใน ChatGPT / Gemini ของเราเอง แล้ววางรูปที่ได้กลับ (ฟรี) · ฟอนต์ใกล้เคียงใช้ได้ตามปกติ",
    costHint: "ประมาณ 1.5 บาท/รูปจัตุรัส · 2.3 บาท/รูปแนวนอน (gpt-image-1 คุณภาพกลาง) · ครั้งละ 4 รูป ≈ 6–9 บาท", files: ["app/api/studio/[id]/type/route.ts"] },
  { key: "ai.studio_element_art", th: "Studio — สร้างป้าย/สติกเกอร์ (รูป AI พื้นใส)", en: "Creative Studio AI sticker / element image", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → โปรเจกต์ → รูปตัวอย่าง → กล่องป้าย/สติกเกอร์ → ปุ่ม ให้ AI สร้าง (GPT Image · จัตุรัสพื้นใส · ครั้งละ 1–4 รูป)", provider: "openai", kind: "per_call",
    offBehavior: "ปุ่มสลับเป็น \"โหมด prompt\" ให้เอง — คัดลอก prompt ไปวางใน ChatGPT ของเราเอง แล้ววางรูปกลับ (ฟรี) · ปุ่ม หาใน Freepik / ลากไฟล์เอง ใช้ได้ตามปกติ",
    costHint: "ประมาณ 1.5 บาท/รูป (gpt-image-1 คุณภาพกลาง จัตุรัส)", files: ["app/api/studio/[id]/type/route.ts"] },
  { key: "ai.design_library_side", th: "Design Library — AI สร้างรูปกระเป๋าแต่ละด้าน (หน้า/หลัง/ข้าง)", en: "Design Library AI side-view image", group: "ผลิต / งานทีม",
    usedAt: "Design Library → หน้าสูตร → แท็บ ขนาดและช่อง → ขั้น 1 วาดกรอบ → ปุ่ม AI สร้างรูปด้านนี้ (GPT Image · ส่งรูปด้านหน้าเป็นต้นแบบ · ครั้งละ 1 รูป)", provider: "openai", kind: "per_call",
    offBehavior: "ปุ่มสลับเป็น \"โหมด prompt\" ให้เอง — คัดลอก prompt + รูปด้านหน้า ไปวางใน ChatGPT ของเราเอง แล้ววางรูปที่ได้กลับ (ฟรี) · อัปรูปเอง/ลากวาง ใช้ได้ตามปกติ",
    costHint: "ประมาณ 2 บาท/รูป (gpt-image-1 คุณภาพกลาง จัตุรัส + อ่านรูปต้นแบบ)", files: ["app/api/design-library/ai-side/route.ts"] },
  { key: "ai.bag_model_photo", th: "สตูดิโอแพทเทิร์น — AI สร้างรูปนางแบบถือกระเป๋า", en: "Pattern Studio AI model photo", group: "ผลิต / งานทีม",
    usedAt: "สตูดิโอแพทเทิร์น → แพทเทิร์นทรงกล่องซิปรอบ → แต่งพรีเมียม 3D → แท็บ ถ่ายภาพ → ปุ่ม สร้างรูปนางแบบ (GPT Image · ส่งภาพ 3D เป็นต้นแบบ · ครั้งละ 1 รูป)", provider: "openai", kind: "per_call",
    offBehavior: "ปุ่มแจ้งว่าใช้ไม่ได้ · ภาพ 3D กับหุ่นและภาพ 4 มุม ใช้ได้ตามปกติ (ฟรี)",
    costHint: "ประมาณ 3 บาท/รูป (gpt-image-1 คุณภาพกลาง แนวตั้ง + อ่านภาพ 3D 3 มุม)", files: ["app/api/pattern-projects/[id]/look-photo/route.ts"] },
  { key: "ai.fabric_lay_customer", th: "แผนวางผ้า (ลิงก์ลูกค้า) — AI สร้างรูปกระเป๋าในเว็บ", en: "Fabric lay customer AI bag image", group: "ผลิต / งานทีม",
    usedAt: "ลิงก์ลูกค้า /lay/… → แผนวาง → ปุ่ม ให้ AI → สร้างรูปในเว็บเลย (GPT Image · ส่งรูปจัดวางเป็นต้นแบบ · ครั้งละ 1 รูป · โควตาต่อลิงก์ตั้งที่แท็บ ลิงก์ลูกค้า · เพดานรวมทุกลิงก์ 60 รูป/วัน)", provider: "openai", kind: "per_call",
    offBehavior: "ปุ่มสร้างในเว็บหายไป เหลือเช็กลิสต์คัดลอกไป ChatGPT ของลูกค้าเอง แล้วอัปรูปกลับ (ฟรี)",
    costHint: "ประมาณ 3 บาท/รูป (gpt-image-1 คุณภาพกลาง จัตุรัส + อ่านรูปต้นแบบหลายรูป)", files: ["app/api/lay/[slug]/plans/[id]/ai/route.ts"] },
  { key: "ai.font_glyph_draft", th: "สร้างฟอนต์เอง — AI ร่างตัวอักษร 4 แบบ", en: "Font creator AI glyph drafts", group: "ผลิต / งานทีม",
    usedAt: "ออกแบบ → Vector Editor → สร้างฟอนต์เอง → เลือกตัวอักษร → ปุ่ม สร้าง 4 แบบ (GPT Image · 1 ครั้ง = 4 รูป · เพดานค่าเริ่ม 10 ครั้ง/คน/เดือน ถ้ายังไม่ได้ตั้งโควตาที่นี่)", provider: "openai", kind: "per_call",
    offBehavior: "ปุ่ม สร้าง 4 แบบ ขึ้นข้อความแจ้ง · คัดลอก prompt ไปวาดใน ChatGPT แล้ววางรูปกลับ / อัปรูปเอง ใช้ได้ตามปกติ (ฟรี)",
    costHint: "ประมาณ 6 บาท/ครั้ง (4 รูป × 1.5 บาท · gpt-image-1 คุณภาพกลาง จัตุรัส)", files: ["app/api/font-creator/[id]/ai/route.ts"] },
  { key: "ai.studio_copy", modelTier: "main", th: "Studio — AI คิดข้อความในกล่องจากรูป (หัวข้อ/ปุ่ม/ข้อความ)", en: "Creative Studio AI box copy", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → โปรเจกต์ → รูปตัวอย่าง → กล่องข้อความ → ปุ่ม AI คิดให้จากรูป (1 ครั้ง = 3 แบบให้เลือก)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มสลับเป็น \"โหมด prompt\" ให้เอง — คัดลอก prompt ไปถาม ChatGPT แล้ววางคำตอบกลับ · พิมพ์ข้อความเองได้ตามปกติ",
    costHint: "ประมาณ 0.1–0.3 บาท/ครั้ง (ดูรูปตัวอย่าง 1 รูป ความละเอียดต่ำ)", files: ["app/api/studio/references/[refId]/copy/route.ts"], costProfile: { in: 1500, out: 300 } },
  { key: "ai.studio_words", th: "Studio — AI คิดคำโปรใหม่ให้เทมเพลต Photoshop", en: "Creative Studio AI promo words", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → เทมเพลต → หมวดคำ → คลังคำ → ปุ่ม AI คิดคำใหม่ (1 ครั้ง = 6 ชุด · ไม่ส่งรูป)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มขึ้นข้อความแจ้ง · ใช้คำในคลังคำ หรือพิมพ์เองได้ตามปกติ",
    costHint: "ประมาณ 0.1–0.2 บาท/ครั้ง (ข้อความล้วน · ตั้งต้นใช้ Claude Haiku)", files: ["app/api/studio/psd-words/ai/route.ts"], costProfile: { in: 750, out: 900 },
    places: [{ key: "bank", th: "คลังคำของเทมเพลต — ตั้งต้นใช้ Claude Haiku", files: ["app/api/studio/psd-words/ai/route.ts"], model: "claude-haiku-5-5" }] },
  { key: "ai.studio_copy_sets", modelTier: "main", th: "Studio — AI เขียนข้อความทั้งแบนเนอร์ (หลายชุดพร้อมกัน)", en: "Creative Studio AI banner copy sets", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → โปรเจกต์ → แบบร่าง → ปุ่ม AI เขียนข้อความทั้งแบนเนอร์ (1 ครั้ง = 3–10 ชุด ทุกกล่อง · ทุกขนาดได้ · ไม่ส่งรูป)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มสลับเป็น \"โหมด prompt\" ให้เอง — คัดลอก prompt ไปถาม ChatGPT แล้ววางคำตอบกลับ · ใช้ชุดจากคลังข้อความ / พิมพ์เองได้ตามปกติ",
    costHint: "ประมาณ 0.2–0.6 บาท/ครั้ง (ข้อความล้วน · ขึ้นกับจำนวนชุดและจำนวนขนาด)", files: ["app/api/studio/drafts/[draftId]/copy-sets/route.ts"], costProfile: { in: 2500, out: 1500 } },
  { key: "freepik.search", th: "Studio — ค้น + ดาวน์โหลดไอคอน/สติกเกอร์จาก Freepik (API)", en: "Freepik icon search & download", group: "คอนเทนต์ / การตลาด",
    usedAt: "จัดการงาน → Creative Studio → กล่องป้าย/สติกเกอร์ → ค้นใน Freepik · แท็บแบบร่าง → Freepik → PS (ส่งเข้า Photoshop ตรง ไม่เก็บไฟล์ · คิดตอนแผงวาง) (ต้องสมัคร Freepik API + ใส่ FREEPIK_API_KEY ก่อน)", provider: "freepik", kind: "per_call",
    offBehavior: "ใช้ปุ่ม \"หาใน Freepik\" — เปิดหน้าค้นหาบนเว็บ Freepik (ฟรี) แล้วลากไฟล์ที่โหลดมาใส่เอง",
    costHint: "ตามแพ็กเกจ Freepik API ที่สมัคร (คิดต่อการดาวน์โหลด) · ไฟล์ฟรีต้องใส่เครดิตผู้สร้าง", files: ["app/api/studio/freepik/route.ts", "app/api/studio/freepik/sends/route.ts", "app/api/studio/freepik/sends/[sendId]/route.ts", "lib/creative-studio-freepik-server.ts"] },
  { key: "ai.product_photo_read", modelTier: "read", th: "AI อ่านรูปสินค้าเติมข้อมูล (สี · วัสดุ · จุดเด่น · ขนาด · น้ำหนัก)", en: "Read product photos to fill fields", group: "สินค้า / เว็บร้าน",
    usedAt: "หน้านับสต๊อก → สินค้าใหม่ / หน้ารอรูปสินค้าใหม่ → ปุ่ม \"AI อ่านรูป\" (รูปสินค้า + รายละเอียด + ขนาด ≤6 รูป = 1 ครั้ง) · ค่าที่ได้เป็นสีฟ้า \"AI เดา\" ให้คนยืนยันก่อนบันทึก", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI อ่านรูป ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · กรอกช่องเองได้ตามปกติ",
    costHint: "ประมาณ 0.3–0.8 บาท/ครั้ง (3 รูป · gpt-4.1-mini)", files: ["lib/product-photo-read-server.ts"], costProfile: { in: 3500, out: 300 } },
  { key: "ai.count_voice_fill", th: "AI แยกคำพูดลงช่อง ฟอร์มสินค้าใหม่ (หน้านับสต๊อก)", en: "Voice-to-fields for new product (stock count)", group: "สินค้า / เว็บร้าน",
    usedAt: "หน้านับสต๊อก → สินค้าใหม่ → ปุ่มไมค์ (กดค้างพูด) → แยกลงช่อง ประเภท/ขนาด/วงใน/สี/ราคา ให้ตรวจก่อนบันทึก", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มไมค์ยังใช้ได้ — ใช้ตัวแยกคำแบบฟรีในเครื่อง (จับคำว่า ขนาด/วงใน/สี/ราคา) แม่นน้อยกว่า",
    costHint: "ประมาณ 0.01–0.05 บาท/ครั้ง (ข้อความสั้น)", files: ["app/api/inventory/count/new-product/route.ts"], costProfile: { in: 1200, out: 200 } },
  { key: "ai.attr_fill", modelTier: "main", th: "AI เติมช่องคุณลักษณะสินค้า (ลงร้านค้าออนไลน์)", en: "AI attribute fill (marketplace listing)", group: "สินค้า / เว็บร้าน",
    usedAt: "ตัวช่วยลงสินค้า → แท็บ Shopee → ช่องของหมวด → ปุ่ม ให้ AI ช่วยเติม (1 ครั้ง = 1 สินค้า · อ่านชื่อ + รายละเอียด + รูป ≤ 3)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม ให้ AI ช่วยเติม ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · ปุ่ม แนะนำจากชื่อ/รายละเอียด (ฟรี) และกรอกเองใช้ได้ตามปกติ",
    costHint: "ประมาณ 0.05–0.3 บาท/ครั้ง (ขึ้นกับจำนวนช่อง/รูป และโมเดล)", files: ["app/api/ai/attr-fill/route.ts"] },
  { key: "ai.avatar_part_name", modelTier: "main", th: "AI ตั้งชื่อชิ้นส่วนตัวละคร", en: "AI avatar part naming", group: "อื่น ๆ",
    usedAt: "คลังชิ้นส่วนตัวละคร /profile/avatar-parts → คิวหลายรูป → ปุ่ม AI ตั้งชื่อ (1 ครั้ง = 1 รูปเล็ก · ทั้งคิว = รูปละครั้ง)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI ตั้งชื่อขึ้นข้อความว่าปิดอยู่ · ตั้งชื่อเอง หรือวางรายชื่อจาก ChatGPT ได้ตามปกติ",
    costHint: "ประมาณ 0.01–0.05 บาท/รูป (รูปเล็ก + คำตอบสั้น)", files: ["app/api/avatar-parts/ai-name/route.ts"], costProfile: { in: 600, out: 60 } },
  // ── จัดซื้อ / บิล
  { key: "ai.seller_bill", modelTier: "read", th: "อ่านบิลร้านจีน + จับคู่สินค้า", en: "China seller bill reader", group: "จัดซื้อ / บิล",
    usedAt: "จับคู่บิลจีน · รับบิลเข้าใบสำคัญจ่าย", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST,
    files: ["lib/seller-bill.ts", "lib/seller-bill-intake.ts"] },
  { key: "ai.seller_bill_image", modelTier: "read", th: "เทียบรูปสินค้าในบิลกับรูป SKU (บิลไม่มีรหัส)", en: "Seller bill image matching", group: "จัดซื้อ / บิล",
    usedAt: "อ่านบิลร้านจีน / หน้าคำสั่งซื้อ Taobao → แถวที่จับคู่ด้วยราคา/จำนวน/ชื่อไม่ได้ ให้ AI ดูรูปบิลเทียบรูป SKU ในใบสั่งซื้อที่ค้าง (≤ 20 รูป) อัตโนมัติ · ทุกแถวเจอแล้ว = ไม่เรียก",
    provider: "openai", kind: "ai_chat",
    offBehavior: "จับคู่ด้วยราคา/จำนวน/ชื่อ/คู่ที่เคยจำไว้ตามปกติ (ฟรี) · แถวที่ไม่เจอเลือกเองในป๊อปจับคู่",
    costHint: "ประมาณ 0.1–0.3 บาท/บิล (gpt-4.1-mini · รูป SKU ย่อ 256px) · ไม่เสียถ้าทุกแถวจับคู่ได้แล้ว",
    files: ["lib/seller-bill-image-match.ts"] },
  { key: "ai.delivery_bill", modelTier: "read", th: "อ่านใบส่งของ", en: "Delivery note reader", group: "จัดซื้อ / บิล",
    usedAt: "รับของเข้า (อ่านใบส่งของจากรูป)", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST, files: ["lib/delivery-bill.ts"] },
  // ── LINE
  { key: "ai.design_line", th: "รับงานออกแบบจากไลน์", en: "Design requests from LINE", group: "LINE",
    usedAt: "กล่องงานออกแบบจากไลน์ (สรุปข้อความ)", provider: "openai", kind: "ai_chat",
    offBehavior: "งานจากไลน์ยังเข้ากล่องตามปกติ แต่ไม่มีสรุปอัตโนมัติ", costHint: GPT_COST, files: ["lib/design-line-inbox.ts"] },
  { key: "ai.design_idea", modelTier: "read", th: "ตั้งชื่อไอเดียจากรูปในไลน์", en: "Name LINE ideas from images", group: "LINE",
    usedAt: "กลุ่มไลน์ส่งไอเดีย → กล่องรอคัด (เฉพาะชุดที่มีแต่รูป)", provider: "openai", kind: "ai_chat",
    offBehavior: "ไอเดียจากไลน์ยังเข้ากล่องรอคัดตามปกติ แต่ชื่อเป็น \"ไอเดียจาก <คนส่ง>\" ให้แก้เอง", costHint: GPT_COST, files: ["lib/design-idea-line.ts"] },
  { key: "ai.order_capture", th: "รับคำสั่งซื้อจากไลน์", en: "Orders from LINE", group: "LINE",
    usedAt: "คำสั่งซื้อจากไลน์ (อ่านรายการ)", provider: "openai", kind: "ai_chat",
    offBehavior: "คำสั่งซื้อยังเข้าระบบ แต่ต้องกรอกรายการเอง", costHint: GPT_COST, files: ["lib/order-capture.ts"] },
  // ── ออเดอร์ออนไลน์
  { key: "ai.gift_card", modelTier: "main", th: "AI เรียบเรียงข้อความการ์ดของขวัญ", en: "AI gift card message", group: "ออเดอร์ออนไลน์",
    usedAt: "หน้าคำสั่งพิเศษ & การ์ด › เขียนการ์ด (/order-ops/gift-cards/edit)", provider: "openai", kind: "ai_chat",
    offBehavior: GPT_OFF, costHint: GPT_COST, files: ["app/api/order-gift-cards/route.ts"] },
  { key: "ai.review_reply", modelTier: "main", th: "AI ร่างคำตอบรีวิวสินค้า", en: "AI review reply draft", group: "ออเดอร์ออนไลน์",
    usedAt: "หน้ารีวิวสินค้า (/order-ops/reviews) › ปุ่ม AI ร่างให้ — ร่างอย่างเดียว คนกดส่งเอง", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI ร่างให้ขึ้นข้อความว่าผู้ดูแลปิดไว้ · ใช้แม่แบบ/พิมพ์เองได้ตามปกติ", costHint: GPT_COST,
    files: ["lib/review-center-server.ts"], costProfile: { in: 900, out: 250 } },
  { key: "ai.review_issues", modelTier: "main", th: "AI สรุปปัญหาที่ลูกค้าบ่นจากรีวิว", en: "AI review complaint tags", group: "ออเดอร์ออนไลน์",
    usedAt: "หน้ารีวิวสินค้า › แท็บ ลูกค้าบ่นอะไร › ปุ่ม AI อ่านรีวิวใหม่ (รอบละ ≤ 40 รีวิว · อ่านแต่ละรีวิวครั้งเดียว)", provider: "openai", kind: "ai_chat",
    offBehavior: "อ่านรีวิวใหม่ไม่ได้ · ป้ายปัญหาที่อ่านไว้แล้วยังอยู่ · จดปัญหาของสินค้าเองได้ตามปกติ", costHint: "ประมาณ 0.3–1 บาท/รอบ (40 รีวิว · ขึ้นกับรุ่น)",
    files: ["lib/review-center-server.ts"], costProfile: { in: 6000, out: 1500 } },
  { key: "ai.chat_capture", modelTier: "read", th: "AI อ่านรูปแคปแชท → คำสั่งพิเศษ (สลักชื่อ · การ์ด · ห่อ)", en: "Chat screenshot → special order reader", group: "ออเดอร์ออนไลน์",
    usedAt: "แอปปุ่มลัดแคปแชท / วางรูปแชทในหน้าคำสั่งพิเศษ & การ์ด (/order-ops/instructions) — 1 ครั้งต่อการอ่าน 1 ชุด (ชุดละ ≤ 6 รูป · เพิ่มรูปแล้วอ่านใหม่ = อีกครั้ง)", provider: "openai", kind: "ai_chat",
    offBehavior: "รูปแชทยังส่งเข้าและแนบกับคำสั่งได้ตามปกติ แต่ไม่เติมช่องให้ — พนักงานกรอกเองโดยดูรูปข้างฟอร์ม",
    costHint: "ประมาณ 0.2–0.6 บาท/ชุด (gpt-4.1-mini · รูปละเอียดสูง · ขึ้นกับจำนวนรูป)",
    files: ["lib/chat-capture-server.ts"], costProfile: { in: 3500, out: 400 } },
  // ── ผลิต / งานทีม
  { key: "ai.work_log", modelTier: "read", th: "อ่านใบจดผลงาน", en: "Work log reader", group: "ผลิต / งานทีม",
    usedAt: "ใบจดผลงาน (อ่านลายมือจากรูป)", provider: "openai", kind: "ai_chat",
    offBehavior: "อัปรูปได้ตามปกติ แต่ต้องกรอกตัวเลขเอง", costHint: GPT_COST, files: ["lib/work-log-server.ts"] },
  { key: "ai.bag_draft", th: "ร่างแพทเทิร์นจากรูปกระเป๋า", en: "Bag pattern draft from a photo", group: "ผลิต / งานทีม",
    usedAt: "สตูดิโอแพทเทิร์น → แกะจากรูป → รูปกระเป๋าสำเร็จ (AI ประมาณสัดส่วน)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มนี้ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · ใส่ขนาดเองในตัวสร้างจากแม่แบบได้ตามปกติ · ลอกเส้นจากรูปแพทเทิร์นกระดาษไม่ใช้ AI ใช้ได้ต่อ", costHint: GPT_COST,
    files: ["app/api/pattern-projects/ai-draft/route.ts"] },
  { key: "ai.bag_reverse", modelTier: "read", th: "ดูรูปกระเป๋าแล้วตั้งต้นแบบ 3 มิติ", en: "Start a 3D bag from a photo", group: "ผลิต / งานทีม",
    usedAt: "แกะแบบจากกระเป๋าจริง → จากรูปถ่าย → ให้ AI ดูผิว ช่อง และอะไหล่", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มนี้ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · วัดสัดส่วนกับสีจากรูปและเลือกแม่แบบเองได้ตามปกติ", costHint: GPT_COST,
    files: ["app/api/pattern-projects/bag-photo/route.ts"] },
  { key: "ai.pattern_label", modelTier: "read", th: "อ่านตัวเขียนบนชิ้นแพทเทิร์น", en: "Pattern piece handwriting reader", group: "ผลิต / งานทีม",
    usedAt: "สตูดิโอแพทเทิร์น → แกะจากรูป → ทำให้ตรง → อ่านตัวเขียนด้วย AI (เติมชื่อ/ขนาด/จำนวน ให้ผู้ใช้ตรวจก่อนกด)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มนี้ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · รูปชิ้นขยายให้อ่านเอง + พิมพ์ชื่อ/ขนาด/จำนวนเองได้ตามปกติ", costHint: GPT_COST,
    files: ["app/api/pattern-projects/read-label/route.ts"] },
  { key: "ai.note_dims", modelTier: "read", th: "อ่านโน้ตขนาดชิ้นวัสดุ", en: "Material size note reader", group: "ผลิต / งานทีม",
    usedAt: "ใบงานออกแบบ → ตีราคา → อ่านจากรูปโน้ต (AI อ่านลายมือช่าง → ตารางยืนยันก่อนเพิ่มบรรทัด)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มนี้ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · เพิ่มวัตถุดิบเอง / วาดชิ้นวัสดุ ได้ตามปกติ", costHint: GPT_COST,
    files: ["app/api/design-sheets/read-note/route.ts"] },
  { key: "ai.bom_draft_chat", th: "ร่างสูตร BOM ด้วยการพิมพ์สั่ง", en: "BOM draft by chat", group: "ผลิต / งานทีม",
    usedAt: "ป๊อปขอแก้สูตร (BOM) → ✨ ร่างด้วย AI → พิมพ์สั่ง (AI เข้าใจคำสั่ง แล้วระบบค้นวัตถุดิบในคลังให้เลือก · ผลเข้าคิวรออนุมัติ)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มร่างด้วย AI ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · แก้สูตรเองในตัวแก้ / พิมพ์ชื่อเอง ได้ตามปกติ", costHint: GPT_COST,
    files: ["app/api/bom/ai-draft/route.ts"], costProfile: { in: 2500, out: 600 } },
  { key: "ai.bom_draft_note", modelTier: "read", th: "อ่านโน้ตวัสดุช่างจากรูป (ร่างสูตร BOM)", en: "BOM draft from handwritten note", group: "ผลิต / งานทีม",
    usedAt: "ป๊อปขอแก้สูตร (BOM) → ✨ ร่างด้วย AI → ถ่ายรูปโน้ต (อ่านชื่อ จำนวน หน่วย + ความมั่นใจ · ผลเข้าคิวรออนุมัติ)", provider: "openai", kind: "ai_chat",
    offBehavior: "แท็บถ่ายรูปโน้ตขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · พิมพ์สั่ง / แก้สูตรเองได้ตามปกติ", costHint: GPT_COST,
    files: ["app/api/bom/ai-draft/route.ts"], costProfile: { in: 3000, out: 800 } },
  { key: "ai.pattern_coach", modelTier: "main", th: "โค้ช AI แพทเทิร์นกระเป๋า", en: "Bag pattern AI coach", group: "ผลิต / งานทีม",
    usedAt: "สตูดิโอแพทเทิร์น → โค้ช → ถามโค้ช AI (ผู้ใช้เห็นข้อความก่อนส่ง · ไม่มีรูป)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มถาม AI ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · โค้ชในเครื่อง (ฟรี) ยังใช้ได้ตามปกติ", costHint: GPT_COST,
    files: ["app/api/pattern-projects/ai-coach/route.ts"] },
  { key: "ai.team_split", modelTier: "main", th: "แบ่งงานทีมด้วย AI", en: "Team plan AI split", group: "ผลิต / งานทีม",
    usedAt: "แผนทีม", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST, files: ["app/api/team-plan/ai-split/route.ts"] },
  { key: "ai.transcribe", th: "ถอดเสียงคลิปเป็นซับ (Whisper)", en: "Clip transcription (Whisper)", group: "คอนเทนต์ / การตลาด",
    usedAt: "โปรแกรม Louis Subtitle (ใส่ซับคลิป) — เมื่อเลือกถอดเสียงผ่าน ERP", provider: "openai", kind: "per_call",
    offBehavior: "โปรแกรมใช้ตัวถอดเสียงในเครื่องแทน (ฟรี ช้ากว่าเล็กน้อย)", costHint: "~0.22 บาท/นาทีของคลิป",
    files: ["app/api/subtitle/transcribe/route.ts"] },
  // ── การเงิน
  // key ขึ้นต้น cf. คงไว้ (ประวัติการใช้ผูก key นี้) — ผู้ให้บริการเปลี่ยนได้ที่ providerChoices (ค่าเริ่ม GPT · เจ้าของเลือก 2026-11-06 เพราะ Cloudflare ยังไม่ตั้งรหัสบน Vercel)
  { key: "cf.slip_ocr", th: "อ่านสลิปโอนเงิน (AI อ่านรูป)", en: "Transfer slip reader", group: "การเงิน",
    usedAt: "จ่ายเงินจีน + ยืนยันการจ่ายจากสลิป (อ่านยอด/บัญชี/วันที่จากสลิป)", provider: "openai", kind: "ai_ocr",
    offBehavior: "อัปสลิปได้ตามปกติ แต่ต้องกรอกยอดเอง", costHint: "GPT ~0.02 บาท/รูป · Cloudflare ฟรีตามโควตา",
    files: ["app/api/china-pay/ocr-slip/route.ts", "app/api/china-pay/ocr-slip-extract/route.ts", "lib/payconfirm-actions-server.ts"], providerChoices: OCR_CHOICES },
  { key: "cf.mail_read", th: "อ่านเมลแจ้งโอนจากธนาคาร (AI อ่านข้อความ)", en: "Bank transfer email reader", group: "การเงิน",
    usedAt: "ยืนยันการจ่ายจากสลิป → ดึงเมล (เฉพาะเมลที่ตัวอ่านธรรมดาหายอดไม่เจอ)", provider: "openai", kind: "ai_chat",
    offBehavior: "ดึงเมลได้ตามปกติ เมลที่อ่านยอดไม่ได้ไปแท็บหาคู่ไม่เจอ ให้กรอกยอดเอง", costHint: GPT_COST, files: ["lib/payconfirm-mail-server.ts"] },
  { key: "cf.receipt_ocr", th: "อ่านใบเสร็จผ่อน/สินเชื่อ (AI อ่านรูป)", en: "Loan receipt reader", group: "การเงิน",
    usedAt: "สินเชื่อ / ผ่อนชำระ", provider: "openai", kind: "ai_ocr",
    offBehavior: "อัปใบเสร็จได้ตามปกติ แต่ต้องกรอกเอง", costHint: "GPT ~0.02 บาท/รูป · Cloudflare ฟรีตามโควตา", files: ["app/api/loan-payment/read-receipt/route.ts"], providerChoices: OCR_CHOICES },
  { key: "ai.loan_schedule_ocr", modelTier: "read", th: "อ่านตารางผ่อนจากรูป (AI)", en: "Loan schedule reader", group: "การเงิน",
    usedAt: "หน้าหนี้ / สัญญาเงินกู้ — ปุ่ม นำเข้าตารางผ่อนจากรูป/ไฟล์", provider: "openai", kind: "ai_chat",
    offBehavior: "นำเข้าจาก Excel / วางตารางได้ตามปกติ แต่อ่านรูปไม่ได้", costHint: "GPT ~0.05 บาท/รูป", files: ["app/api/loan-schedule/read-image/route.ts"] },
  { key: "ai.statement_ocr", modelTier: "read", th: "อ่านสเตทเมนต์ธนาคารจาก PDF/รูป (AI)", en: "Bank statement reader", group: "การเงิน",
    usedAt: "กระแสเงินสด → ตรวจตามสเตทเมนต์ — ปุ่ม โหลดสเตทเมนต์ใหม่ (ไฟล์ PDF / รูป)", provider: "openai", kind: "ai_chat",
    offBehavior: "โหลดไฟล์ Excel / CSV ได้ตามปกติ แต่อ่าน PDF/รูปไม่ได้", costHint: "GPT ~0.05 บาท/หน้า", files: ["app/api/reconcile/read-file/route.ts"] },
  // ── อื่น ๆ
  { key: "ai.change_request", modelTier: "main", th: "เรียบเรียงคำขอแก้แอป", en: "Polish app change requests", group: "อื่น ๆ",
    usedAt: "กล่อง \"ขอเพิ่ม\" ในหน้าจัดการ Discord / LINE — ปุ่ม \"ให้ AI เรียบเรียง\"", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST,
    files: ["app/api/app-changes/polish/route.ts"] },
  { key: "ai.book_library", th: "หาปก / อ่านอีเมลหนังสือ", en: "Book library helper", group: "อื่น ๆ",
    usedAt: "ห้องสมุดหนังสือ", provider: "openai", kind: "ai_chat", offBehavior: GPT_OFF, costHint: GPT_COST,
    files: ["lib/book-cover-search.ts", "app/api/book-library/parse-email/route.ts"] },
  { key: "ai.book_photo", modelTier: "read", th: "โยนรูปให้ AI — อ่านชื่อหนังสือจากรูปปก/สัน", en: "Book photo reader", group: "อื่น ๆ",
    usedAt: "คลังหนังสือ → ปุ่ม โยนรูปให้ AI (1 รูป = 1 ครั้ง · ได้ร่างให้ตรวจก่อนบันทึก)", provider: "openai", kind: "ai_chat",
    offBehavior: "ใช้โหมด prompt (ฟรี) แทน — คัดลอกคำสั่ง+รูปไปถาม ChatGPT แล้ววางผลกลับเป็นร่างเหมือนกัน · กรอกเอง/เพิ่มทั้งชุด ได้ตามปกติ",
    costHint: "ประมาณ 0.05 บาท/รูปปก · ~0.2 บาท/รูปชั้นหลายสิบเล่ม (gpt-4.1-mini)", files: ["app/api/book-library/read-photo/route.ts"], costProfile: { in: 2500, out: 1500 } },
  { key: "ai.stuff_identify", modelTier: "read", th: "AI ดูรูปบอกว่าของชิ้นนี้คืออะไร (แอปของของฉัน)", en: "Identify an item from its photo (My stuff)", group: "อื่น ๆ",
    usedAt: "งานอื่นๆ → ของของฉัน → ฟอร์มของ → ปุ่ม AI ดูรูป (รูปของชิ้นนั้น ≤3 รูป = 1 ครั้ง · ได้ชื่อไทย/อังกฤษให้ตรวจก่อนบันทึก)", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่ม AI ดูรูป ขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · พิมพ์ชื่อเอง หรือส่งรูปให้ผู้ช่วยในแชตดูแทนได้ (ฟรี)",
    costHint: "ประมาณ 0.1–0.5 บาท/ครั้ง (≤3 รูป · gpt-4.1-mini)", files: ["app/api/stuff/identify/route.ts"], costProfile: { in: 2500, out: 200 } },
  { key: "ai.book_cover_web", th: "หาปกหนังสือฉบับไทยจากร้านหนังสือ (AI ค้นเว็บ)", en: "Thai book cover web search", group: "อื่น ๆ",
    usedAt: "คลังหนังสือ → หาปกที่ขาด / หาปกทั้งชุด / ปุ่มหาจากร้านไทยในหน้าโยนรูป (ถามจำนวนเล่ม+ราคาก่อนเริ่มทุกครั้ง)", provider: "openai", kind: "ai_chat",
    offBehavior: "หาปกได้แค่จาก Google Books (ฟรี · มีการ์ตูนไทยน้อย) · ถ่ายรูปปกเอง/อัปปกเองได้ตามปกติ",
    costHint: "~0.5 บาท/เล่ม (ค่าค้นเว็บ 0.36 บาท + คำ)", files: ["lib/book-cover-search.ts"] },
  { key: "ai.subscription_lookup", th: "หาแพ็กเกจ / ราคาแอปจากเว็บ (AI ค้นเว็บ)", en: "App plan lookup (web search)", group: "อื่น ๆ",
    usedAt: "App Subscription — พิมพ์ชื่อแอปแล้วกด \"หาข้อมูลจากเว็บ\"", provider: "openai", kind: "ai_chat",
    offBehavior: "ปุ่มหาจากเว็บขึ้นข้อความ \"ผู้ดูแลปิดฟีเจอร์นี้ไว้\" · เลือกจากคลังแพ็กเกจ / กรอกเองได้ตามปกติ",
    costHint: "~0.5 บาท/ครั้ง (ค่าค้นเว็บ ~0.36 บาท + คำ) · ค้นแอปละครั้ง ครั้งต่อไปใช้คลังฟรี",
    files: ["lib/subscription-catalog-server.ts"] },
  // ── เว็บร้าน / แจ้งเตือน (บริการคิดต่อครั้ง)
  { key: "easyslip.verify", th: "ตรวจสลิปลูกค้าอัตโนมัติ", en: "Customer slip check", group: "เว็บร้าน",
    usedAt: "ชำระเงินเว็บร้าน (เมื่อร้านติ๊ก \"ตรวจสลิปอัตโนมัติ\")", provider: "easyslip", kind: "per_call",
    offBehavior: "ลูกค้ายังส่งสลิปได้ — พนักงานตรวจเองเหมือนตอนไม่ได้ตั้ง EasySlip", costHint: "คิดต่อสลิปตามแพ็กเกจ EasySlip", files: ["lib/website-payments-server.ts"] },
  { key: "shippop.shipping", th: "สร้างเลขพัสดุ (Shippop)", en: "Shipping labels (Shippop)", group: "เว็บร้าน",
    usedAt: "ส่งของออเดอร์เว็บร้าน · ศูนย์ออเดอร์ออนไลน์ › จัดส่ง (กุญแจทดลอง = ระบบทดลอง ไม่เสียเงิน · กุญแจจริงต้องตั้ง SHIPPOP_ORDER_CENTER_LIVE=1 ก่อน) · ยอดที่บันทึก = ค่าส่งจริงต่อพัสดุ (ทดลอง = ฿0)", provider: "shippop", kind: "locked",
    offBehavior: "ปิดไม่ได้ — ถ้าปิด ลูกค้าเว็บร้านจะสร้างเลขพัสดุไม่ได้", costHint: "ตามค่าส่งจริงของแต่ละพัสดุ", files: ["lib/shippop.ts", "lib/shipping/cost.ts", "app/api/platform-orders/ship/route.ts"] },
  { key: "line.push", th: "ส่งข้อความ LINE (แจ้งเตือน)", en: "LINE push messages", group: "แจ้งเตือน",
    usedAt: "แจ้งเตือนเข้ากลุ่ม/คนทุกระบบ (ผ่านศูนย์ LINE)", provider: "line", kind: "per_call",
    offBehavior: "หยุดส่ง LINE ทุกระบบ (ตอบกลับในแชทยังใช้ได้) · ปิดรายเรื่องได้ที่ศูนย์ LINE", costHint: "ฟรี 300 ข้อความ/เดือน · เกินต้องอัปเกรดแพ็กเกจ LINE OA", files: ["lib/line-send.ts"] },
  { key: "email.send", th: "ส่งอีเมล", en: "Email sending", group: "แจ้งเตือน",
    usedAt: "อีเมลรายงาน · แจ้งลูกค้าเว็บร้าน", provider: "email", kind: "per_call",
    offBehavior: "หยุดส่งอีเมลทุกระบบ", costHint: "Resend ฟรี 3,000 ฉบับ/เดือน · Gmail ฟรี ~500 ฉบับ/วัน", files: ["lib/email.ts"],
    providerChoices: [
      { id: "auto", th: "อัตโนมัติ (Resend ก่อน · ไม่ได้ตั้งใช้ Gmail)", provider: "email" },
      { id: "resend", th: "Resend (โดเมนบริษัท)", provider: "email" },
      { id: "gmail", th: "Gmail", provider: "email" },
    ] },
  // ── ผลิต: สแกนหาอะไหล่ด้วยรูป (เจ้าของสั่ง 2026-12-03) — ลายนิ้วมือรูป (Gemini Embedding 2) + ค้นใน pgvector
  { key: "ai.image_search", th: "สแกนหาอะไหล่/วัตถุดิบด้วยรูป", en: "Find parts by photo", group: "ผลิต / งานทีม",
    usedAt: "ปุ่มกล้องในตัวเลือกวัตถุดิบ (BOM · ใบงาน) · หน้าสแกนอะไหล่ · ทำลายนิ้วมือรูปอะไหล่ในคลัง", provider: "google", kind: "per_call",
    offBehavior: "ปุ่มกล้องขึ้นว่ายังไม่พร้อม · ค้นด้วยการพิมพ์รหัส/ชื่อได้ตามปกติ", costHint: "~0.005 บาท/รูป (ทั้งตอนค้นและตอนเก็บรูปเข้าคลัง)",
    files: ["lib/image-embed-server.ts"] },
];

export const paidService = (key: string): PaidService | null => PAID_SERVICES.find((s) => s.key === key) ?? null;
/** ที่ที่ใช้ที่ถูกต้องของบริการนี้ · ไม่มีในทะเบียน = "other" (ถ้าบริการนี้มีหลายที่) · บริการไม่มีหลายที่ = null */
export function resolvePlace(serviceKey: string, place: unknown): string | null {
  const svc = paidService(serviceKey);
  if (!svc?.places?.length) return null;
  const p = typeof place === "string" ? place.trim() : "";
  return svc.places.some((x) => x.key === p) ? p : OTHER_PLACE;
}
/** key ที่ใช้เก็บค่าตั้ง/บันทึกการใช้ของ "ที่" — "ai.translate@ticket" */
export const placeKey = (serviceKey: string, place: string | null | undefined) => (place ? `${serviceKey}@${place}` : serviceKey);
export const splitPlaceKey = (k: string): { key: string; place: string | null } => { const i = k.indexOf("@"); return i < 0 ? { key: k, place: null } : { key: k.slice(0, i), place: k.slice(i + 1) }; };
/** ปิด/เปลี่ยนได้ไหม (locked = โชว์อย่างเดียว) */
export const canToggle = (s: PaidService) => s.kind !== "locked";
export const canPickModel = (s: PaidService) => s.kind === "ai_chat";

/** โมเดลที่เลือกได้ (ใช้ชุดเดียวกับหน้ารายละเอียดสินค้า) · "" = ค่าเดิมของระบบ */
export const PAID_MODEL_CHOICES = AI_MODEL_CHOICES;
export const isValidModel = (m: string) => !m || PAID_MODEL_CHOICES.some((x) => x.id === m);

/** ค่าค้นเว็บต่อครั้ง (บาท) ของ aiWebSearch — OpenAI คิด $10 / 1,000 ครั้ง (ราคา ณ 2026-11 · อัตรา ~36 บาท/ดอลลาร์ เท่าตารางโมเดล) */
export const WEB_SEARCH_CALL_THB = 0.36;

/** ค่าใช้จ่ายประมาณ (บาท) จากจำนวน token · โมเดลไม่อยู่ในรายการ = ใช้ราคา gpt-4o-mini */
export function estimateCostThb(model: string | null | undefined, tokensIn: number, tokensOut: number): number {
  const m = PAID_MODEL_CHOICES.find((x) => x.id === model) ?? PAID_MODEL_CHOICES[0];
  return Math.round(((tokensIn * m.inPerM + tokensOut * m.outPerM) / 1e6) * 10000) / 10000;
}

/** ข้อความเมื่อแอดมินปิดไว้ (โชว์ให้ผู้ใช้) */
export const serviceOffMessage = (key: string) => `ผู้ดูแลปิดฟีเจอร์ "${paidService(key)?.th ?? key}" ไว้ (ศูนย์ AI / API ที่เสียเงิน)`;

/** ต้นเดือนนี้ตามเวลาไทย (ISO) — ใช้สรุปยอด "เดือนนี้" */
export function monthStartBangkokIso(now = new Date()): string {
  const bkk = new Date(now.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), 1) - 7 * 3600_000).toISOString();
}

/* ── งบต่อเดือน (เฟส 2) ── เก็บใน ui_config key PAID_BUDGET_KEY · นับเฉพาะ GPT (ที่มีค่าใช้จ่ายวัดได้)
 *   monthly_thb = null → ไม่จำกัด (ค่าเริ่ม) · warn_pct = แจ้งเตือนเมื่อใช้ถึง % นี้ · over_action = เกินงบแล้วทำอะไร
 *   stop = หยุด GPT ทุกฟีเจอร์ (แปลภาษาสลับตัวฟรีเอง) · warn = แจ้งเตือนอย่างเดียว ใช้ต่อได้
 */
export const PAID_BUDGET_KEY = "paid_services_budget";
export const PAID_BUDGET_ALERT_KEY = "paid_services_budget_alerts";
export type BudgetOverAction = "stop" | "warn";
/** per_service = งบรายฟีเจอร์ (บาท/เดือน · เฉพาะ GPT) เช่น { "ai.caption": 100 } — ใช้ warn_pct / over_action เดียวกับงบรวม · ไม่มี = ไม่จำกัดรายฟีเจอร์ */
/** per_user_default = งบต่อคน (บาท/เดือน · ทุกคนที่ไม่ได้ตั้งแยก · null = ไม่จำกัด)
 *  per_user = ตั้งรายคน { <user_id>: บาท | null } — null = ไม่จำกัด (เช่น ผู้ดูแล) · ไม่มีในนี้ = ใช้ค่าเริ่มต่อคน
 *  งานที่ไม่มีคนกด (LINE · งานตั้งเวลา) ไม่นับงบของใคร */
export type PaidBudget = {
  monthly_thb: number | null; warn_pct: number; over_action: BudgetOverAction; per_service: Record<string, number>;
  per_user_default: number | null; per_user: Record<string, number | null>;
  /** โควตาต่อคนต่อเดือน รายฟีเจอร์ (เจ้าของขอ 2026-11-15/16) { "<service key>": { unit, per_user_default, per_user } }
   *  unit "count" = จำนวนครั้ง · "thb" = บาท (พนักงานเห็นเป็น "ใช้ได้อีก N ครั้ง" — แปลงจากราคาต่อครั้ง)
   *  นับเฉพาะครั้งที่สำเร็จ (มีค่าใช้จ่าย) ของคนที่กด · ครบ = ฟีเจอร์นั้นหยุดสำหรับคนนั้นจนวันที่ 1 (ไม่ขึ้นกับ over_action) · ไม่มี = ไม่จำกัด */
  count_quota: Record<string, CountQuota>;
};
/** unit = หน่วยของค่า (ครั้ง / บาท) · per_user_default = ต่อคนต่อเดือน (null = ไม่จำกัด) · per_user = ตั้งรายคน { <user_id>: ค่า | null (ไม่จำกัด) } */
export type QuotaUnit = "count" | "thb";
export type CountQuota = { unit: QuotaUnit; per_user_default: number | null; per_user: Record<string, number | null> };
export const DEFAULT_BUDGET: PaidBudget = { monthly_thb: null, warn_pct: 80, over_action: "stop", per_service: {}, per_user_default: null, per_user: {}, count_quota: {} };

export function cleanBudget(v: unknown): PaidBudget {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const m = Number(r.monthly_thb);
  const w = Math.round(Number(r.warn_pct));
  return {
    monthly_thb: r.monthly_thb === null || r.monthly_thb === "" || !Number.isFinite(m) || m <= 0 ? null : Math.round(m * 100) / 100,
    warn_pct: Number.isFinite(w) && w >= 10 && w <= 100 ? w : DEFAULT_BUDGET.warn_pct,
    over_action: r.over_action === "warn" ? "warn" : "stop",
    per_service: cleanPerService(r.per_service),
    per_user_default: positiveOrNull(r.per_user_default),
    per_user: cleanPerUser(r.per_user),
    count_quota: cleanCountQuota(r.count_quota),
  };
}

/** ค่าโควตา: ครั้ง = จำนวนเต็ม > 0 · บาท = > 0 ปัด 2 ตำแหน่ง */
const quotaOrNull = (v: unknown, unit: QuotaUnit): number | null => {
  const x = Number(v);
  if (v === null || v === "" || v === undefined || !Number.isFinite(x) || x <= 0) return null;
  return unit === "count" ? Math.min(Math.floor(x), 100_000) || null : Math.min(Math.round(x * 100) / 100, 1_000_000);
};
/** โควตาต่อคน — รับเฉพาะ key GPT ในทะเบียน · รายคน null = ไม่จำกัด · ไม่มีค่าเลย = ตัดทิ้ง · ไม่ระบุหน่วย = ครั้ง (ค่าเดิมก่อนมีหน่วย) */
function cleanCountQuota(v: unknown): Record<string, CountQuota> {
  const out: Record<string, CountQuota> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (paidService(k)?.kind !== "ai_chat" || !raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const unit: QuotaUnit = r.unit === "thb" ? "thb" : "count";
    const per: Record<string, number | null> = {};
    if (r.per_user && typeof r.per_user === "object") {
      for (const [uid, n] of Object.entries(r.per_user as Record<string, unknown>)) {
        if (!UUID_RE.test(uid)) continue;
        if (n === null || n === "unlimited" || Number(n) === 0) { per[uid.toLowerCase()] = null; continue; }
        const c = quotaOrNull(n, unit);
        if (c !== null) per[uid.toLowerCase()] = c;
      }
    }
    const def = quotaOrNull(r.per_user_default, unit);
    // หน่วยบาทเก็บไว้แม้ยังไม่ใส่ค่า (จำว่าผู้ดูแลเลือกหน่วยบาท)
    if (def !== null || Object.keys(per).length || unit === "thb") out[k] = { unit, per_user_default: def, per_user: per };
  }
  return out;
}
/** โควตาของคนนี้ในฟีเจอร์นี้ (ค่าในหน่วยของโควตา) — null = ไม่จำกัด (ไม่มีคนกด / ไม่ได้ตั้ง / ตั้งไม่จำกัด) */
export function countCap(b: PaidBudget, key: string, userId: string | null | undefined): number | null {
  const q = b.count_quota?.[splitPlaceKey(key).key];
  if (!q || !userId) return null;
  const k = userId.toLowerCase();
  return k in q.per_user ? q.per_user[k] : q.per_user_default;
}
/** หน่วยของโควตาฟีเจอร์นี้ (ไม่ได้ตั้ง = ครั้ง) */
export const quotaUnit = (b: PaidBudget, key: string): QuotaUnit => b.count_quota?.[splitPlaceKey(key).key]?.unit ?? "count";
/** ข้อความเมื่อครบโควตา — ไม่บอกตัวเงิน (พนักงานเห็นแค่ครั้ง · เจ้าของสั่ง 2026-11-16) */
export const countQuotaOverMessage = (key: string, cap?: number | null) =>
  `คุณใช้ "${paidService(key)?.th ?? key}" ครบโควตาของเดือนนี้แล้ว${cap ? ` (${cap.toLocaleString("th-TH")} ครั้ง)` : ""} — ใช้ได้อีกครั้งวันที่ 1 หรือขอผู้ดูแลเพิ่มโควตา · Monthly limit reached — ask an admin for more`;

/* ── ราคาต่อครั้ง (เจ้าของขอ 2026-11-16 "อยากเห็นว่าแต่ละรุ่นกดครั้งละเท่าไหร่") ──
 *   คิดจาก "จำนวนคำเฉลี่ยต่อครั้ง" ของฟีเจอร์นั้น (ใช้จริงย้อนหลัง) × ราคาของรุ่น · ยังไม่เคยใช้ = costProfile ในทะเบียน หรือค่ากลาง
 *   รุ่น 5.x "คิดก่อนตอบ" = บวกคำตอบตามระดับการคิด (น้อย 600 · กลาง 1,500 · มาก 4,000) */
export type CallTokens = { in: number; out: number };
export const DEFAULT_CALL_TOKENS: CallTokens = { in: 3000, out: 400 };
/** ราคาจากจำนวนคำตรง ๆ (ไม่บวกเวลาคิด) */
function tokenCostThb(model: string | null | undefined, tin: number, tout: number): number {
  const m = PAID_MODEL_CHOICES.find((x) => x.id === model) ?? PAID_MODEL_CHOICES[0];
  return Math.round(((tin * m.inPerM + tout * m.outPerM) / 1e6) * 10000) / 10000;
}
/** ⚠️ บวกเผื่อเวลาคิดเสมอ (ไม่ส่ง effort = ระดับกลาง) — ใช้กับจำนวนคำ "ประมาณ" · ราคาที่โชว์คนให้ใช้ perCallThb (จำนวนคำจากที่ใช้จริงรวมเวลาคิดแล้ว) */
export function callCostThb(model: string | null | undefined, t: CallTokens, effort?: ReasoningEffort | null): number {
  const m = PAID_MODEL_CHOICES.find((x) => x.id === model) ?? PAID_MODEL_CHOICES[0];
  return tokenCostThb(m.id, t.in, t.out + reasoningExtraOut(m.id, effort));
}
/**
 * ราคาต่อครั้งที่โชว์ให้คนเห็น — ศูนย์ AI (/admin/paid-services) + ป้ายราคาปุ่ม AI (components/ai-price-tag) ใช้ตัวนี้ตัวเดียว ตัวเลขจะได้ตรงกัน
 *   จำนวนคำจากที่ใช้จริง (source "history") = รวม "เวลาคิด" ไว้แล้ว → ไม่บวกเผื่อซ้ำ
 *     ดูราคาที่รุ่น/ระดับการคิดอื่น (เช่น ป๊อปเปลี่ยนรุ่นหลัก) → ปรับเฉพาะส่วนต่างจากรุ่น/ระดับที่ใช้จริง (base)
 *   ยังไม่เคยใช้ (estimate) → บวกเผื่อเวลาคิดเต็มตามระดับ (เหมือน callCostThb)
 * พบ 2026-12-14: บวกซ้ำทำให้แพงเกินจริง ~12 เท่า (AI ตั้งชื่อชิ้นส่วนตัวละคร จริงเฉลี่ย ฿0.044 แต่โชว์ ฿0.61)
 */
export function perCallThb(model: string | null | undefined, t: CallTokens & { source?: "history" | "estimate" }, effort?: ReasoningEffort | null, base?: { model?: string | null; effort?: ReasoningEffort | null }): number {
  if (t.source !== "history") return callCostThb(model, t, effort);
  const delta = reasoningExtraOut(model, effort) - reasoningExtraOut(base?.model ?? model, base?.effort ?? effort);
  return tokenCostThb(model, t.in, Math.max(0, t.out + delta));
}
/** ใช้ได้อีกกี่ครั้ง จากเงินที่เหลือ ÷ ราคาต่อครั้ง (ไม่รู้ราคา = null) */
export const callsFromThb = (thb: number, perCall: number): number | null => (perCall > 0 ? Math.max(0, Math.floor((thb + 1e-9) / perCall)) : null);

/* ── ใครเห็น / ใช้ได้ รายฟีเจอร์ (เจ้าของขอ 2026-11-16) ── ui_config PAID_ACCESS_KEY
 *   ไม่มีรายการ / mode "all" = ทุกคนที่มีสิทธิ์ใช้ฟีเจอร์นั้นอยู่แล้ว (ค่าเริ่ม — ขึ้นเว็บแล้วไม่มีใครเสียสิทธิ์)
 *   mode "custom" = เฉพาะบทบาท (roles · key ของ erp_roles) หรือรายคน (users) ที่เลือก · ผู้ดูแลระบบ (admin) ใช้ได้เสมอ · งานอัตโนมัติ (ไม่มีคนกด) ไม่ถูกกั้น
 *   บังคับที่ด่านกลาง (aiChat) + หน้าจอซ่อนปุ่มของคนที่ไม่ได้รับสิทธิ์ */
export const PAID_ACCESS_KEY = "paid_services_access";
export type ServiceAccess = { mode: "all" | "custom"; roles: string[]; users: string[] };
const ROLE_RE = /^[A-Za-z0-9_-]{1,40}$/;
export function cleanAccess(v: unknown): Record<string, ServiceAccess> {
  const out: Record<string, ServiceAccess> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!paidService(k) || !raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    if (r.mode !== "custom") continue;
    const roles = Array.isArray(r.roles) ? [...new Set(r.roles.filter((x): x is string => typeof x === "string" && ROLE_RE.test(x)))].slice(0, 30) : [];
    const users = Array.isArray(r.users) ? [...new Set(r.users.filter((x): x is string => typeof x === "string" && UUID_RE.test(x)).map((x) => x.toLowerCase()))].slice(0, 300) : [];
    out[k] = { mode: "custom", roles, users };
  }
  return out;
}
/** คนนี้ใช้ฟีเจอร์นี้ได้ไหม — user null = งานอัตโนมัติ (ไม่กั้น) · admin = ได้เสมอ */
export function accessAllowed(acc: ServiceAccess | null | undefined, user: { id: string; roles: string[] } | null): boolean {
  if (!acc || acc.mode !== "custom" || !user) return true;
  if (user.roles.includes("admin")) return true;
  return acc.users.includes(user.id.toLowerCase()) || user.roles.some((r) => acc.roles.includes(r));
}
export const accessDeniedMessage = (key: string) => `ผู้ดูแลยังไม่ได้เปิดให้คุณใช้ "${paidService(key)?.th ?? key}" — ขอสิทธิ์ได้ที่ผู้ดูแลระบบ · You don't have access to this AI feature yet`;

const positiveOrNull = (v: unknown): number | null => { const n = Number(v); return v === null || v === "" || v === undefined || !Number.isFinite(n) || n <= 0 ? null : Math.round(n * 100) / 100; };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** งบรายคน — key ต้องเป็น user id · ค่า > 0 = บาท/เดือน · null / 0 / "unlimited" = ไม่จำกัด · ค่าอื่นตัดทิ้ง */
function cleanPerUser(v: unknown): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    if (!UUID_RE.test(k)) continue;
    if (raw === null || raw === "unlimited" || Number(raw) === 0) { out[k.toLowerCase()] = null; continue; }
    const n = positiveOrNull(raw);
    if (n !== null) out[k.toLowerCase()] = n;
  }
  return out;
}
/** งบของคนนี้ต่อเดือน — null = ไม่จำกัด (ไม่มีคนกด / ตั้งไม่จำกัด / ไม่ได้ตั้งค่าเริ่ม) */
export function userCap(b: PaidBudget, userId: string | null | undefined): number | null {
  if (!userId) return null;
  const k = userId.toLowerCase();
  return k in b.per_user ? b.per_user[k] : b.per_user_default;
}
export const userBudgetState = (spentThb: number, b: PaidBudget, userId: string | null | undefined): BudgetState => {
  const cap = userCap(b, userId);
  return cap ? budgetState(spentThb, { ...b, monthly_thb: cap }) : "none";
};
export const userBudgetOverMessage = (cap: number) =>
  `คุณใช้ AI ครบงบของคุณเดือนนี้ (฿${cap.toLocaleString("th-TH")}) แล้ว — ใช้ได้อีกครั้งวันที่ 1 หรือขอผู้ดูแลเพิ่มงบที่ศูนย์ AI / API ที่เสียเงิน`;

/** งบรายฟีเจอร์ — รับเฉพาะ key GPT ในทะเบียน · ค่า > 0 (ปัด 2 ตำแหน่ง) · อื่น ๆ ตัดทิ้ง */
function cleanPerService(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const [k, raw] of Object.entries(v as Record<string, unknown>)) {
    const n = Number(raw);
    if (paidService(k)?.kind === "ai_chat" && Number.isFinite(n) && n > 0) out[k] = Math.round(n * 100) / 100;
  }
  return out;
}

/** สถานะงบของฟีเจอร์เดียว (ไม่ได้ตั้ง = none) */
export const serviceBudgetState = (spentThb: number, b: PaidBudget, key: string): BudgetState =>
  b.per_service[key] ? budgetState(spentThb, { ...b, monthly_thb: b.per_service[key] }) : "none";
export const serviceBudgetOverMessage = (key: string, b: PaidBudget) =>
  `"${paidService(key)?.th ?? key}" ใช้ครบงบเดือนนี้ ฿${(b.per_service[key] ?? 0).toLocaleString("th-TH")} แล้ว — ผู้ดูแลเพิ่มงบได้ที่ศูนย์ AI / API ที่เสียเงิน`;

/* ── ยอดใช้ย้อนหลัง (กราฟ) ── จัดกลุ่มตามวัน/เดือน เวลาไทย · คืนครบทุกช่วง (ช่วงที่ไม่มีการใช้ = 0) */
export type UsageBucket = { key: string; label: string; cost_thb: number; calls: number; failed: number };
const TH_MONTHS = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const bkk = (d: Date) => new Date(d.getTime() + 7 * 3600_000);
export function usageBucketKey(atIso: string, mode: "day" | "month"): string {
  const iso = bkk(new Date(atIso)).toISOString();
  return mode === "day" ? iso.slice(0, 10) : iso.slice(0, 7);
}
export function usageBuckets(rows: { at: string; est_cost_thb: number | null; ok?: boolean }[], mode: "day" | "month", count: number, now = new Date()): UsageBucket[] {
  const b = bkk(now);
  const keys: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = mode === "day" ? new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() - i)) : new Date(Date.UTC(b.getUTCFullYear(), b.getUTCMonth() - i, 1));
    keys.push(mode === "day" ? d.toISOString().slice(0, 10) : d.toISOString().slice(0, 7));
  }
  const map = new Map(keys.map((k) => [k, { key: k, label: "", cost_thb: 0, calls: 0, failed: 0 } as UsageBucket]));
  for (const r of rows) {
    const x = map.get(usageBucketKey(r.at, mode));
    if (!x) continue;
    x.calls += 1; if (r.ok === false) x.failed += 1; x.cost_thb += Number(r.est_cost_thb ?? 0);
  }
  return keys.map((k) => {
    const x = map.get(k)!;
    const [y, m, d] = k.split("-").map(Number);
    x.label = mode === "day" ? `${d} ${TH_MONTHS[m - 1]}` : `${TH_MONTHS[m - 1]} ${String(y + 543).slice(2)}`;
    x.cost_thb = Math.round(x.cost_thb * 10000) / 10000;
    return x;
  });
}
/** วันแรกของช่วงที่ต้องดึง (ISO) — day = count วันย้อนหลัง · month = count เดือนย้อนหลัง (เวลาไทย) */
export function usageRangeStartIso(mode: "day" | "month", count: number, now = new Date()): string {
  const b = bkk(now);
  const start = mode === "day" ? Date.UTC(b.getUTCFullYear(), b.getUTCMonth(), b.getUTCDate() - (count - 1)) : Date.UTC(b.getUTCFullYear(), b.getUTCMonth() - (count - 1), 1);
  return new Date(start - 7 * 3600_000).toISOString();
}

export type BudgetState = "none" | "ok" | "warn" | "over";
/** สถานะงบตามยอดใช้เดือนนี้ — none = ไม่ได้ตั้งงบ */
export function budgetState(spentThb: number, b: PaidBudget): BudgetState {
  if (!b.monthly_thb) return "none";
  if (spentThb >= b.monthly_thb) return "over";
  if (spentThb >= (b.monthly_thb * b.warn_pct) / 100) return "warn";
  return "ok";
}
/** เดือนนี้ตามเวลาไทย "YYYY-MM" — ใช้กันแจ้งเตือนซ้ำในเดือนเดียวกัน */
export function monthKeyBangkok(now = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 7);
}
export const budgetOverMessage = (b: PaidBudget) => `เดือนนี้ใช้ AI ครบงบ ฿${(b.monthly_thb ?? 0).toLocaleString("th-TH")} แล้ว — ผู้ดูแลเพิ่มงบหรือเปลี่ยนเป็น "แจ้งเตือนอย่างเดียว" ได้ที่ศูนย์ AI / API ที่เสียเงิน`;
/** ป้ายของการใช้ที่ไม่มีคนกด (ข้อความจาก LINE · งานตั้งเวลา) */
export const AUTO_USER_LABEL = "ระบบ / อัตโนมัติ (LINE · งานตั้งเวลา)";
