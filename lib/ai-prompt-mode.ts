/**
 * 🤖 ระบบ prompt กลาง — "โหมด prompt" ใช้แทนการเรียก AI ที่เสียเงิน (เจ้าของสั่ง 2026-12-04 · ทุกหน้าที่ใช้ AI)
 *   มีงบ (บริการเปิด + ไม่เกินงบ + มีสิทธิ์) = เรียก AI ให้ตามเดิม
 *   ไม่มีงบ = 3 ขั้น: คัดลอก prompt (+รูป) → วางใน ChatGPT / Gemini ของเราเอง → วางผลกลับ (ข้อความ หรือ รูป)
 *   ผู้ใช้เลือก "ใช้โหมด prompt" เองได้ทุกครั้งแม้มีงบ (ประหยัด)
 * ไฟล์ pure (หน้าจอ + API + เทสต์) · ตาราง ai_prompts (template = prompt กลางของปุ่ม · saved = prompt ที่กดดาวไว้)
 * ชิ้นหน้าจอ = components/ai-prompt-mode · API = /api/ai-prompts · คู่มือ docs/ai-prompt-mode.md
 *
 * เพิ่มปุ่มใหม่: (1) ใส่แถวใน AI_PROMPT_BUTTONS (key = key เดียวกับศูนย์ AI) (2) ใช้ <AiPromptPanel serviceKey=… />
 * prompt คัดลอกอย่างเดียว (ไม่มี AI ในระบบคู่กัน): ใส่ copyOnly: true + key ขึ้นต้น "copy." · ไม่ต้องลง lib/paid-services · อ่านด้วย useAiPrompt(key).template
 */
import { paidService } from "@/lib/paid-services";
import { TYPE_PROMPT_DEFAULT, STUDIO_TYPE_KEY } from "@/lib/creative-studio-type";
import { COPY_PROMPT_DEFAULT, ELEMENT_PROMPT_DEFAULT, STUDIO_COPY_KEY, STUDIO_ELEMENT_KEY } from "@/lib/creative-studio-elements";
import { COPY_SETS_PROMPT_DEFAULT, STUDIO_COPY_SETS_KEY } from "@/lib/creative-studio-copy";
import { STUDIO_READ_KEY } from "@/lib/creative-studio-refs";
import { DL_SIDE_KEY, SIDE_PROMPT_DEFAULT } from "@/lib/design-library-ai";
import { COPY_PROMPT_VARS, PROMPT_BG_DEFAULT, PROMPT_BG_KEY, PROMPT_REAL_DEFAULT, PROMPT_REAL_KEY, PROMPT_SHEET_DEFAULT, PROMPT_SHEET_KEY } from "@/lib/promo-video/create-prompts";
import { LETTER_SHEET_KEY, LETTER_SHEET_PROMPT_DEFAULT } from "@/lib/letter-sheet-prompt";
import { CARD_FLAT_VARS, CARD_FOLD_VARS, CARD_PROMPT_DEFAULTS, CARD_PROMPT_KEYS } from "@/lib/gift-card-ai-prompt";

export const AI_PROMPTS_TABLE = "ai_prompts";
export const PROMPT_BODY_MAX = 8000;
export const PROMPT_TITLE_MAX = 120;
export const SAVED_PER_BUTTON_MAX = 50;

/** ผลที่ AI ตอบ: text = วางคำตอบกลับ · image = วาง/ลากรูปกลับ */
export type PromptResultKind = "text" | "image";

export type AiPromptButton = {
  /** = key ในศูนย์ AI (lib/paid-services.ts) */
  key: string;
  th: string;
  /** ชื่ออังกฤษ (ไม่มี = ใช้ไทย) */
  en?: string;
  result: PromptResultKind;
  /** prompt ค่าเริ่ม (มีตัวแปร {{…}} ได้) — แอดมินแก้ทับได้ */
  defaultPrompt: string;
  /** ตัวแปรที่ใช้ได้ (บอกแอดมินตอนแก้) */
  vars: { key: string; th: string; en?: string }[];
  /** แอปที่แนะนำให้เปิด */
  apps: ("chatgpt" | "gemini")[];
  /** อยู่หน้าไหน (โชว์ในศูนย์ AI) */
  where?: string;
  /** prompt กลางที่แก้ในศูนย์ AI มีผลกับอะไร: both = ทั้งตอนเรียก AI และตอนคัดลอก (ค่าเริ่ม) · copy = เฉพาะตอนคัดลอก */
  templateScope?: "both" | "copy";
  /** หมายเหตุให้แอดมินตอนแก้ prompt กลาง */
  templateNote?: string;
  templateNoteEn?: string;
  /** prompt คัดลอกอย่างเดียว — ไม่มีบริการ AI ที่เสียเงินคู่กัน (ไม่ต้องอยู่ใน lib/paid-services) เช่น ป๊อป prompt สร้างการ์ด */
  copyOnly?: true;
};

/** แม่แบบห่อ prompt ของปุ่มที่ประกอบ prompt จากข้อมูลในระบบ (แอดมินเติมข้อความก่อน/หลังได้) */
export const WRAP_PROMPT_DEFAULT = "{{role}}\n\n{{details}}";
const WRAP_VARS = [{ key: "role", th: "บทบาท AI + คำสั่งหลัก" }, { key: "details", th: "ข้อมูลที่ระบบประกอบให้ + รูปแบบคำตอบ" }];

/** ทะเบียนปุ่ม AI ที่มีโหมด prompt แล้ว — รอบถัดไปทยอยเพิ่มหน้าอื่นทีละกลุ่ม */
export const AI_PROMPT_BUTTONS: AiPromptButton[] = [
  {
    key: STUDIO_TYPE_KEY, th: "Studio — ตัวหนังสือศิลป์", result: "image", defaultPrompt: TYPE_PROMPT_DEFAULT, apps: ["chatgpt", "gemini"],
    vars: [{ key: "words", th: "คำที่จะทำ" }, { key: "style", th: "สไตล์" }, { key: "colors", th: "สี" }, { key: "mood", th: "อารมณ์ภาพ" }, { key: "shape", th: "ทรงรูป" }],
    where: "Creative Studio → แท็บ ตัวหนังสือ",
  },
  {
    key: STUDIO_ELEMENT_KEY, th: "Studio — ป้าย/สติกเกอร์", result: "image", defaultPrompt: ELEMENT_PROMPT_DEFAULT, apps: ["chatgpt", "gemini"],
    vars: [{ key: "what", th: "อยากได้อะไร" }, { key: "style", th: "สไตล์" }, { key: "colors", th: "สี" }, { key: "mood", th: "อารมณ์ภาพ" }],
    where: "Creative Studio → รูปตัวอย่าง → กล่องป้าย/สติกเกอร์",
  },
  {
    key: STUDIO_COPY_KEY, th: "Studio — คิดข้อความในกล่องจากรูป", result: "text", defaultPrompt: COPY_PROMPT_DEFAULT, apps: ["chatgpt", "gemini"],
    vars: [{ key: "zone", th: "ชนิดกล่อง" }, { key: "current", th: "ข้อความเดิม" }, { key: "project", th: "ชื่อโปรเจกต์" }, { key: "mood", th: "อารมณ์ภาพ" }, { key: "brand", th: "การ์ดแบรนด์" }],
    where: "Creative Studio → รูปตัวอย่าง → กล่องข้อความ → AI คิดให้จากรูป",
  },
  {
    key: STUDIO_COPY_SETS_KEY, th: "Studio — เขียนข้อความทั้งแบนเนอร์ (หลายชุด)", result: "text", defaultPrompt: COPY_SETS_PROMPT_DEFAULT, apps: ["chatgpt", "gemini"],
    vars: [{ key: "count", th: "จำนวนชุด" }, { key: "lang", th: "ภาษา" }, { key: "tone", th: "อารมณ์" }, { key: "project", th: "ชื่อโปรเจกต์" }, { key: "products", th: "จุดขายสินค้า" },
      { key: "brand", th: "การ์ดแบรนด์" }, { key: "boxes", th: "รายการกล่อง" }, { key: "liked", th: "ชุดที่กดดาว" }, { key: "extra", th: "ขอเพิ่ม" }],
    where: "Creative Studio → แบบร่าง → AI เขียนข้อความทั้งแบนเนอร์",
  },
  {
    // รอบ 14 · คำสั่งประกอบใน lib/creative-studio-read-paste.ts (readPastePrompt) — ที่นี่ใช้ "{{prompt}}" ตรง ๆ กัน import วน
    key: STUDIO_READ_KEY, th: "Studio — อ่านรูปตัวอย่าง (กล่อง · สี · ฟอนต์ · ชิ้นตกแต่ง)", result: "text", defaultPrompt: "{{prompt}}", apps: ["chatgpt", "gemini"],
    vars: [{ key: "prompt", th: "คำสั่งอ่านรูปที่ระบบประกอบ (รายชื่อฟอนต์ในคลัง + รูปแบบคำตอบ)" }],
    where: "Creative Studio → รูปตัวอย่าง → ให้ ChatGPT อ่าน", templateScope: "copy",
    templateNote: "ตัวคำสั่งอ่านรูปประกอบจากคลังฟอนต์ · ที่นี่ = ข้อความเติมก่อน/หลังตอนคัดลอก",
  },
  {
    key: DL_SIDE_KEY, th: "Design Library — รูปกระเป๋าแต่ละด้าน", result: "image", defaultPrompt: SIDE_PROMPT_DEFAULT, apps: ["chatgpt", "gemini"],
    vars: [{ key: "view", th: "ด้านที่ให้วาด (ระบบใส่ให้)" }, { key: "bag", th: "ชื่อแม่แบบ/ประเภทกระเป๋า" }, { key: "size", th: "ขนาดจริง กว้าง×สูง×หนา" }, { key: "handles", th: "จำนวนหู" }],
    where: "Design Library → หน้าสูตร → ขนาดและช่อง → ขั้น 1 วาดกรอบ",
  },
  // ── กลุ่ม B: แคปชั่น / คอนเทนต์ (เจ้าของเลือก 2026-12-04)
  {
    key: "ai.caption", th: "เขียนแคปชั่น AI", result: "text", defaultPrompt: WRAP_PROMPT_DEFAULT, vars: WRAP_VARS, apps: ["chatgpt", "gemini"],
    where: "ลิ้นชักโพสต์ → ให้ AI เขียนแคปชั่น · อัลบั้มคอนเทนต์ → ปุ่ม AI ของแต่ละแพลตฟอร์ม", templateScope: "copy",
    templateNote: "คำสั่งเขียนของแต่ละแบรนด์/แพลตฟอร์ม แก้ที่ ตั้งค่างาน → Prompt แคปชั่น AI (ใช้ทั้งสองโหมด) · ที่นี่ = ข้อความห่อเพิ่มตอนคัดลอก",
  },
  {
    key: "ai.mass_plan", th: "วางแผนคอนเทนต์ทั้งชุด", result: "text", defaultPrompt: "{{prompt}}", vars: [{ key: "prompt", th: "prompt วางแผนที่ระบบประกอบจากค่าที่ตั้งในป๊อป" }], apps: ["chatgpt", "gemini"],
    where: "ปฏิทินคอนเทนต์ → วางแผนแบบ Mass", templateScope: "copy",
    templateNote: "ตัว prompt วางแผนประกอบจากค่าที่ตั้งในป๊อป · ที่นี่ = ข้อความเติมก่อน/หลังตอนคัดลอก",
  },
  {
    key: "ai.brand_profile", th: "ร่างโปรไฟล์แบรนด์", result: "text", defaultPrompt: WRAP_PROMPT_DEFAULT, vars: WRAP_VARS, apps: ["chatgpt", "gemini"],
    where: "การ์ดรู้จักแบรนด์ → ให้ AI ช่วยร่างช่องที่ว่าง", templateScope: "copy",
  },
  // ── คัดลอกอย่างเดียว (ไม่มี AI ในระบบคู่กัน) — ป๊อป prompt สร้างการ์ด (เจ้าของสั่ง 2026-12-14 · lib/gift-card-ai-prompt.ts)
  ...([
    [CARD_PROMPT_KEYS.flat.en, "สร้างการ์ดด้วย AI — การ์ดเรียบ (อังกฤษ)", "AI card — flat card (English)", CARD_FLAT_VARS],
    [CARD_PROMPT_KEYS.flat.th, "สร้างการ์ดด้วย AI — การ์ดเรียบ (ไทย)", "AI card — flat card (Thai)", CARD_FLAT_VARS],
    [CARD_PROMPT_KEYS.fold.en, "สร้างการ์ดด้วย AI — การ์ดพับ (อังกฤษ)", "AI card — folded card (English)", CARD_FOLD_VARS],
    [CARD_PROMPT_KEYS.fold.th, "สร้างการ์ดด้วย AI — การ์ดพับ (ไทย)", "AI card — folded card (Thai)", CARD_FOLD_VARS],
  ] as const).map(([key, th, en, vars]): AiPromptButton => ({
    key, th, en, result: "image", defaultPrompt: CARD_PROMPT_DEFAULTS[key], vars: [...vars], apps: ["chatgpt", "gemini"], copyOnly: true,
    where: "แม่แบบการ์ด → ปุ่ม Prompt การ์ด AI (หน้าออกแบบ + หน้ารายการแม่แบบ)",
    templateNote: "คัดลอกไปวางใน ChatGPT / Gemini พร้อมรูป reference · ตัวแปรระบบใส่ให้จากแม่แบบและตัวเลือกในป๊อป",
    templateNoteEn: "Copied into ChatGPT / Gemini with a reference image · the system fills the variables from the template and the popup options",
  })),
  // ── สตูดิโอวิดีโอโปรโมท → แท็บ สร้าง → Gemini / ChatGPT (คัดลอกอย่างเดียว · วางรูปกลับ → แยกชิ้น/ลงฉาก)
  ...([
    [PROMPT_SHEET_KEY, "สตูดิโอวิดีโอ — แผ่นสติกเกอร์ (หลายชิ้น)", "Promo video — sticker sheet", PROMPT_SHEET_DEFAULT],
    [PROMPT_REAL_KEY, "สตูดิโอวิดีโอ — ภาพสมจริงชิ้นเดียว", "Promo video — realistic single image", PROMPT_REAL_DEFAULT],
    [PROMPT_BG_KEY, "สตูดิโอวิดีโอ — พื้นหลังฉาก", "Promo video — scene background", PROMPT_BG_DEFAULT],
  ] as const).map(([key, th, en, def]): AiPromptButton => ({
    key, th, en, result: "image", defaultPrompt: def, vars: [...COPY_PROMPT_VARS], apps: ["gemini", "chatgpt"], copyOnly: true,
    where: "สตูดิโอวิดีโอโปรโมท → แผงซ้าย แท็บ สร้าง → Gemini / ChatGPT",
    templateNote: "ผู้ใช้คัดลอกไปวางใน Gemini / ChatGPT ของตัวเอง แล้ววางรูปกลับ · แผ่นสติกเกอร์ระบบแยกชิ้นให้เอง (พื้นขาวล้วนจะแยกได้ดีสุด)",
    templateNoteEn: "Users paste it into their own Gemini / ChatGPT, then drop the image back · sticker sheets are split into pieces automatically (plain white backgrounds split best)",
  })),
  // ── Creative Studio → พิมพ์คำจากชุดตัวอักษร → เพิ่มชุดจากรูป (คัดลอกอย่างเดียว · วางแผ่นกลับ → อ่านเป็นตัว ๆ)
  {
    key: LETTER_SHEET_KEY, th: "Studio — แผ่นตัวอักษร A–Z", en: "Studio — letter sheet A–Z", result: "image", defaultPrompt: LETTER_SHEET_PROMPT_DEFAULT, vars: [], apps: ["chatgpt", "gemini"], copyOnly: true,
    where: "Creative Studio → แบบร่าง → พิมพ์คำจากชุดตัวอักษร → เพิ่มชุดจากรูป",
    templateNote: "ผู้ใช้คัดลอกไปวางใน ChatGPT / Gemini ของตัวเอง พร้อมรูปที่ชอบ แล้ววางแผ่นกลับ · ลำดับตัวในพร้อมป์ห้ามเปลี่ยน ระบบอ่านตามลำดับนี้",
    templateNoteEn: "Users paste it into their own ChatGPT / Gemini with a picture they like, then drop the sheet back · keep the letter order, the system reads in that order",
  },
  // ── คลังหนังสือ
  {
    key: "ai.book_photo", th: "โยนรูปให้ AI — อ่านชื่อหนังสือจากรูป", result: "text", defaultPrompt: WRAP_PROMPT_DEFAULT, vars: WRAP_VARS, apps: ["chatgpt", "gemini"],
    where: "คลังหนังสือ → โยนรูปให้ AI (แนบรูปได้หลายรูปในครั้งเดียว)", templateScope: "copy",
  },
];
/**
 * บริการเสียเงินที่ไม่ต้องมีโหมด prompt (งานอัตโนมัติเบื้องหลัง · ไม่ใช่ AI เขียน/อ่าน · มีทางฟรีของตัวเองแล้ว)
 * ศูนย์ AI ใช้แยก "ยังไม่มีโหมด prompt (ทยอยเพิ่ม)" ออกจากตัวที่ไม่ต้องมี
 */
export const AI_PROMPT_NOT_NEEDED = new Set([
  "cf.translate", "ai.voice_listen", "ai.voice_assistant", "ai.marketing_weekly", "ai.design_line", "ai.design_idea", "ai.order_capture",
  "ai.transcribe", "ai.image_search", "ai.book_cover_web", "ai.promo_svg_art", "ai.promo_svg_art_cheap", "easyslip.verify", "shippop.shipping", "line.push", "email.send",
]);
export const promptButton = (key: string) => AI_PROMPT_BUTTONS.find((b) => b.key === key) ?? null;

export const AI_APPS: Record<"chatgpt" | "gemini", { th: string; url: string }> = {
  chatgpt: { th: "ChatGPT", url: "https://chatgpt.com/" },
  gemini: { th: "Gemini", url: "https://gemini.google.com/app" },
};

/** โหมดที่ใช้จริง: บริการใช้ไม่ได้ = prompt เสมอ · ใช้ได้ = ตามที่ผู้ใช้เลือก (ค่าเริ่ม api) */
export type PromptMode = "api" | "prompt";
export function effectiveMode(available: boolean, userPick: PromptMode | null): PromptMode {
  if (!available) return "prompt";
  return userPick ?? "api";
}
/** เหตุผลที่ใช้ AI ไม่ได้ (ภาษาคน) — แสดงข้างโหมด prompt */
export function offReason(r: { on: boolean; access: boolean; over: string | null; configured: boolean }): string | null {
  if (!r.configured) return "ยังไม่ได้ตั้งรหัส AI";
  if (!r.on) return "บริการนี้ปิดอยู่ที่ศูนย์ AI";
  if (!r.access) return "คุณยังไม่ได้รับสิทธิ์ใช้ AI ตัวนี้";
  if (r.over) return "งบ AI เดือนนี้หมดแล้ว";
  return null;
}

/** ค่าที่จำไว้ต่อคน (useUserPref) — โหมดที่ผู้ใช้เลือกเองของปุ่มนี้ */
export const modePrefKey = (key: string) => `ai_prompt_mode:${key}`;
export const parseModePref = (v: unknown): PromptMode | null => (v === "api" || v === "prompt" ? v : null);

/**
 * อ่าน JSON จากคำตอบที่ผู้ใช้วางกลับ (ChatGPT / Gemini ชอบห่อด้วย ```json หรือมีคำนำหน้า/ท้าย)
 * ไม่ผ่าน = บอกเหตุผลเป็นภาษาคน (หน้าจอโชว์ + ปุ่มคัดลอก prompt ใหม่)
 */
export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };
export function extractJsonObject(text: string): ParseResult<Record<string, unknown>> {
  const raw = String(text ?? "").trim();
  if (!raw) return { ok: false, error: "ยังไม่ได้วางคำตอบ" };
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1] : raw).trim();
  const start = body.indexOf("{"), end = body.lastIndexOf("}");
  if (start < 0 || end <= start) return { ok: false, error: "ไม่เจอส่วนที่เป็น JSON ในคำตอบ — AI อาจตอบเป็นข้อความธรรมดา ให้บอก AI ว่า \"ตอบเป็น JSON ตามรูปแบบเท่านั้น\"" };
  const chunk = body.slice(start, end + 1)
    .replace(/[“”]/g, "\"")        // เครื่องหมายคำพูดโค้ง (บางแอปแปลงให้)
    .replace(/,\s*([}\]])/g, "$1");          // จุลภาคเกินท้าย
  try {
    const v = JSON.parse(chunk) as unknown;
    if (!v || typeof v !== "object" || Array.isArray(v)) return { ok: false, error: "คำตอบไม่ใช่รูปแบบที่ขอ (ต้องเป็น { … })" };
    return { ok: true, value: v as Record<string, unknown> };
  } catch {
    return { ok: false, error: "คำตอบถูกตัดหรือรูปแบบ JSON เสีย — ให้ AI ตอบใหม่ทั้งก้อน (ถ้ายาวมาก ลองลดจำนวนแบบ/แพลตฟอร์ม)" };
  }
}
/** ข้อความสั้นที่ผู้ใช้คัดลอกไปบอก AI เมื่อคำตอบอ่านไม่ออก */
export const PROMPT_RETRY_HINT = "คำตอบเมื่อกี้อ่านไม่ได้ ช่วยตอบใหม่เป็น JSON ตามรูปแบบที่ขอเท่านั้น ไม่ต้องมีคำอธิบายก่อนหรือหลัง";

export const cleanPromptBody =(v: unknown) => String(v ?? "").replace(/\r\n/g, "\n").trim().slice(0, PROMPT_BODY_MAX);
export const cleanPromptTitle = (v: unknown) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, PROMPT_TITLE_MAX);
/** key ต้องอยู่ในทะเบียนปุ่ม และในศูนย์ AI */
export const isPromptKey = (v: unknown): v is string => {
  if (typeof v !== "string") return false;
  const b = promptButton(v);
  return !!b && (b.copyOnly === true || !!paidService(v));
};
/** ปุ่มคัดลอกอย่างเดียว (ไม่มีบริการ AI ในระบบ) */
export const isCopyOnlyKey = (v: string): boolean => promptButton(v)?.copyOnly === true;

export type SavedPrompt = { id: string; service_key: string; title: string | null; body: string; deleted_at: string | null; created_at: string; updated_at: string };
export type PromptTemplate = { id: string; service_key: string; body: string; created_by_name: string | null; updated_at: string };
