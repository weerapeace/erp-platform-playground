/**
 * 💌 prompt สร้างการ์ดด้วย AI — คัดลอกไปวางใน ChatGPT / Gemini พร้อมรูป reference ของเราเอง (เจ้าของสั่ง 2026-12-14)
 *   2 แบบ: การ์ดเรียบ (แผ่นเดียว) · การ์ดพับ (A5 พับครึ่ง → 2 รูป ด้านนอก + ด้านใน)
 *   prompt บังคับ AI: เอาแค่ไอเดีย/อารมณ์จาก reference · เปลี่ยนพื้นหลัง ภาพหลัก ชิ้นตกแต่ง ตัวหนังสือทั้งหมด (ห้ามเหมือนก๊อป)
 *   + บอกขนาด/สัดส่วน/ทิศพับ/ขอบปลอดภัยที่ตัวออกแบบการ์ดใช้ + เว้นที่ให้ระบบพิมพ์ข้อความลูกค้า
 * ไฟล์ pure (ห้าม import lib/gift-card-design — ไฟล์นี้ถูกดึงเข้าทะเบียน prompt กลาง lib/ai-prompt-mode ที่หลายหน้าใช้)
 * ป๊อป = components/card-designer/ai-prompt-dialog.tsx · prompt กลาง 4 ตัว (EN/ไทย × เรียบ/พับ) แอดมินแก้ได้ที่ศูนย์ AI (copyOnly)
 * คู่มือ docs/order-gift-cards.md · docs/ai-prompt-mode.md
 */
import { renderPrompt, type PromptVars } from "@/lib/subtask-prompt";

export type CardPromptKind = "flat" | "fold";
export type CardPromptLang = "en" | "th";
export type CardPromptFold = "side" | "top";

/** key ในทะเบียน prompt กลาง (ไม่ใช่บริการเสียเงิน — คัดลอกอย่างเดียว) */
export const CARD_PROMPT_KEYS = {
  flat: { en: "copy.gift_card_flat", th: "copy.gift_card_flat_th" },
  fold: { en: "copy.gift_card_fold", th: "copy.gift_card_fold_th" },
} as const;
export const cardPromptKey = (kind: CardPromptKind, lang: CardPromptLang): string => CARD_PROMPT_KEYS[kind][lang];

/** โอกาสของการ์ด — เติมลง {{occasion}} */
export const CARD_OCCASIONS: { key: string; th: string; en: string }[] = [
  { key: "bday", th: "วันเกิด", en: "Birthday" },
  { key: "thanks", th: "ขอบคุณ", en: "Thank you" },
  { key: "love", th: "ความรัก / วาเลนไทน์", en: "Love / Valentine's" },
  { key: "festive", th: "ปีใหม่ / เทศกาล", en: "New Year / festive season" },
  { key: "general", th: "ทั่วไป", en: "General gift" },
];
export const occasionByKey = (k: string) => CARD_OCCASIONS.find((o) => o.key === k) ?? CARD_OCCASIONS[0];

/** ค่าที่จำต่อคน (useUserPref) */
export type CardPromptPrefs = { lang: CardPromptLang; occasion: string; note: string; headline: boolean };
export const CARD_PROMPT_PREF_KEY = "gift_card_ai_prompt";
export const CARD_PROMPT_PREFS_DEFAULT: CardPromptPrefs = { lang: "en", occasion: "bday", note: "", headline: false };
export const NOTE_MAX = 200;
export function parseCardPromptPrefs(v: unknown): CardPromptPrefs | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  return {
    lang: r.lang === "th" ? "th" : "en",
    occasion: CARD_OCCASIONS.some((o) => o.key === r.occasion) ? String(r.occasion) : CARD_PROMPT_PREFS_DEFAULT.occasion,
    note: typeof r.note === "string" ? r.note.slice(0, NOTE_MAX) : "",
    headline: r.headline === true,
  };
}

/** แผ่นก่อนพับ (มม.) — ตรงกับ FOLD_SHEET ใน lib/gift-card-design (เทสต์เทียบให้) */
export const FOLD_SHEET_MM: Record<CardPromptFold, { w: number; h: number }> = { side: { w: 210, h: 148 }, top: { w: 148, h: 210 } };

const r2 = (n: number) => (Math.round(n * 100) / 100).toFixed(2);
/** สัดส่วนภาพเป็นคำ เช่น "1.41 : 1 (landscape)" */
export function cardRatioText(w: number, h: number, lang: CardPromptLang): string {
  if (!(w > 0) || !(h > 0)) return "";
  if (Math.abs(w - h) < 0.5) return lang === "en" ? "1 : 1 (square)" : "1 : 1 (จัตุรัส)";
  return w > h ? `${r2(w / h)} : 1 (${lang === "en" ? "landscape" : "แนวนอน"})` : `1 : ${r2(h / w)} (${lang === "en" ? "portrait" : "แนวตั้ง"})`;
}
const mm = (n: number) => String(Math.round(n * 10) / 10);
/** ขนาดเป็นคำ เช่น "148 × 105 mm (A6 landscape)" */
export function cardSizeText(w: number, h: number, lang: CardPromptLang, label?: string | null): string {
  return `${mm(w)} × ${mm(h)} ${lang === "en" ? "mm" : "มม."}${label ? ` (${label})` : ""}`;
}

type Opts = { lang: CardPromptLang; occasion: string; note?: string; headline: boolean };
function occasionLine(o: Opts): string {
  const occ = occasionByKey(o.occasion);
  const note = (o.note ?? "").trim().slice(0, NOTE_MAX);
  return o.lang === "en" ? `Occasion: ${occ.en}${note ? ` · Extra wishes: ${note}` : ""}` : `โอกาส: ${occ.th}${note ? ` · อยากได้เพิ่ม: ${note}` : ""}`;
}

/** ตัวแปรของ prompt การ์ดเรียบ */
export function flatPromptVars(size: { w: number; h: number; label?: string | null }, o: Opts): Record<string, string> {
  const en = o.lang === "en";
  return {
    size: cardSizeText(size.w, size.h, o.lang, size.label),
    ratio: cardRatioText(size.w, size.h, o.lang),
    text_rule: en
      ? (o.headline ? "You may add ONE short English headline (e.g. “Happy Birthday”) in a lettering style clearly different from the reference — no other text." : "No text or letters anywhere on the card.")
      : (o.headline ? "ใส่หัวข้อภาษาอังกฤษสั้น ๆ ได้ 1 บรรทัด (เช่น “Happy Birthday”) ลายตัวอักษรต้องต่างจาก reference ชัดเจน — ห้ามมีตัวหนังสืออื่น" : "ห้ามมีตัวหนังสือบนการ์ด"),
    occasion: occasionLine(o),
  };
}

/** ตัวแปรของ prompt การ์ดพับ — ตรงกับตัวออกแบบ: พับข้าง ซ้าย=หลัง ขวา=ปกหน้า · พับบน บน=หลัง(กลับหัว) ล่าง=ปกหน้า · ข้อความลูกค้าอยู่ครึ่งหลังของด้านใน */
export function foldPromptVars(fold: CardPromptFold, o: Opts): Record<string, string> {
  const en = o.lang === "en", side = fold === "side";
  const { w, h } = FOLD_SHEET_MM[fold];
  return {
    sheet: en ? `${w} × ${h} mm, ${side ? "landscape" : "portrait"}` : `${w} × ${h} มม. ${side ? "แนวนอน" : "แนวตั้ง"}`,
    fold_how: en
      ? (side ? "from left to right, opening like a book (each face 105 × 148 mm, portrait)" : "across the middle, opening upward (each face 148 × 105 mm, landscape)")
      : (side ? "พับครึ่งซ้าย-ขวา เปิดแบบหนังสือ (หน้าละ 105 × 148 มม. แนวตั้ง)" : "พับครึ่งบน-ล่าง เปิดขึ้น (หน้าละ 148 × 105 มม. แนวนอน)"),
    ratio: cardRatioText(w, h, o.lang),
    fold_axis: en ? (side ? "vertical line" : "horizontal line") : (side ? "เส้นตั้งกลางแผ่น" : "เส้นนอนกลางแผ่น"),
    outside: en
      ? (side ? "RIGHT half = front cover: the main artwork, the hero of the design. LEFT half = back of the card: mostly plain background with at most one small motif."
        : "BOTTOM half = front cover: the main artwork, the hero of the design. TOP half = back of the card — it ends up upside down when folded, so keep it a plain colour or a simple all-over pattern that looks right either way up.")
      : (side ? "ครึ่งขวา = ปกหน้า: ภาพหลัก จุดเด่นของงาน · ครึ่งซ้าย = หลังการ์ด: พื้นเรียบเป็นส่วนใหญ่ มีลายเล็กได้ไม่เกิน 1 จุด"
        : "ครึ่งล่าง = ปกหน้า: ภาพหลัก จุดเด่นของงาน · ครึ่งบน = หลังการ์ด — พอพับแล้วจะกลับหัว ให้เป็นสีพื้นหรือลายเรียบทั้งผืนที่กลับด้านไหนก็ดูได้"),
    inside: en
      ? (side ? "LEFT half = inside left: light decoration that echoes the cover. RIGHT half = message page: plain, light, calm background with only a thin border or a small corner motif — keep about 70% of it empty."
        : "TOP half = inside top: light decoration that echoes the cover. BOTTOM half = message page: plain, light, calm background with only a thin border or a small corner motif — keep about 70% of it empty.")
      : (side ? "ครึ่งซ้าย = ด้านในซ้าย: ตกแต่งเบา ๆ ให้เข้ากับปก · ครึ่งขวา = หน้าข้อความ: พื้นเรียบ สีอ่อน มีแค่ขอบบาง ๆ หรือลายมุมเล็ก ๆ — เว้นว่างราว 70%"
        : "ครึ่งบน = ด้านในบน: ตกแต่งเบา ๆ ให้เข้ากับปก · ครึ่งล่าง = หน้าข้อความ: พื้นเรียบ สีอ่อน มีแค่ขอบบาง ๆ หรือลายมุมเล็ก ๆ — เว้นว่างราว 70%"),
    text_rule: en
      ? (o.headline ? "On the front cover you may add ONE short English headline in a lettering style clearly different from the reference." : "No text on the cover either.")
      : (o.headline ? "บนปกหน้าใส่หัวข้อภาษาอังกฤษสั้น ๆ ได้ 1 บรรทัด ลายตัวอักษรต่างจาก reference ชัดเจน" : "ปกก็ห้ามมีตัวหนังสือ"),
    occasion: occasionLine(o),
  };
}

/** เติมตัวแปรใน prompt (ตัวเดียวกับ prompt กลางอื่น) */
export const buildCardPrompt = (template: string, vars: Record<string, string>): string => renderPrompt(template, vars as PromptVars);

// ─── prompt ค่าเริ่ม (แอดมินแก้ทับได้ที่ศูนย์ AI · ใช้ตัวแปร {{…}}) ───

const REF_EN = `USE THE REFERENCE ONLY FOR: the idea, mood, colour feeling and overall layout rhythm.
MUST BE DIFFERENT — nothing may look copied:
• Background — a new texture / pattern / scene and a new colour palette (same mood is fine, never the same colours).
• Foreground / main subject — a different subject or a clearly different arrangement; no traced shapes, same pose or same composition.
• Decorative elements (flowers, ribbons, frames, borders, icons) — replace all of them with different ones in a different style.
• Text — do not reuse any words, lettering style, logo or brand from the reference.`;

const REF_TH = `ใช้ reference แค่: ไอเดีย อารมณ์ภาพ โทนสีโดยรวม และจังหวะการจัดวาง
ต้องเปลี่ยนให้ต่างทั้งหมด — ห้ามดูเหมือนก๊อป:
• พื้นหลัง — ลาย/พื้นผิว/ฉากใหม่ และชุดสีใหม่ (อารมณ์เดิมได้ แต่ห้ามสีเดียวกัน)
• ภาพหลัก/ฉากหน้า — เปลี่ยนเป็นสิ่งอื่น หรือจัดวางต่างชัดเจน ห้ามลอกเส้น ห้ามท่าเดิม ห้ามองค์ประกอบเดิม
• ชิ้นตกแต่ง (ดอกไม้ ริบบิ้น กรอบ ขอบ ไอคอน) — เปลี่ยนเป็นชิ้นอื่น สไตล์อื่นทั้งหมด
• ตัวหนังสือ — ห้ามใช้คำ ลายตัวอักษร โลโก้ หรือแบรนด์จาก reference`;

export const CARD_FLAT_PROMPT_EN = `Design an ORIGINAL greeting card inspired by the reference image I attached.

${REF_EN}

OUTPUT (for printing):
• Flat single card, {{size}}. Aspect ratio {{ratio}}. Fill the whole canvas edge to edge (full bleed).
• Flat straight-on artwork only — no mock-up, no photo of a card, no table, hands, shadows or 3D perspective.
• Keep important artwork at least 5 mm from every edge (only the background runs to the edge).
• Leave a calm, light, plain area over about the middle 60% for the message — we print the customer's message, “To” and “From” ourselves.
• {{text_rule}}
• High resolution (at least 2000 px on the long side), sharp, no watermark, no signature.
{{occasion}}`;

export const CARD_FLAT_PROMPT_TH = `ออกแบบการ์ดอวยพรใหม่ทั้งใบ โดยได้แรงบันดาลใจจากรูป reference ที่แนบมา

${REF_TH}

ผลงาน (สำหรับพิมพ์):
• การ์ดแผ่นเดียว {{size}} สัดส่วน {{ratio}} เต็มขอบทั้งแผ่น
• เป็นภาพงานแบนตรง ๆ เท่านั้น — ไม่ใช่ภาพจำลองการ์ดวางโต๊ะ ไม่มีมือ เงา หรือมุมเอียง 3 มิติ
• ชิ้นสำคัญห่างขอบทุกด้านอย่างน้อย 5 มม. (มีแค่พื้นหลังที่ชนขอบ)
• เว้นพื้นที่เรียบ สีอ่อน ไม่มีลาย ราว 60% ตรงกลาง ไว้ให้ระบบพิมพ์ข้อความลูกค้า + ถึง/จาก เอง
• {{text_rule}}
• ความละเอียดสูง (ด้านยาวอย่างน้อย 2000 px) คมชัด ไม่มีลายน้ำ ไม่มีลายเซ็น
{{occasion}}`;

export const CARD_FOLD_PROMPT_EN = `Design an ORIGINAL folded greeting card inspired by the reference image I attached.

${REF_EN}

OUTPUT (for printing) — make 2 separate images:
The card is one A5 sheet ({{sheet}}) folded in half {{fold_how}}. Each image is the whole flat sheet before folding, aspect ratio {{ratio}}, full bleed edge to edge. The fold is the centre {{fold_axis}} — do not draw a fold line.

IMAGE 1 — OUTSIDE
• {{outside}}
IMAGE 2 — INSIDE
• {{inside}}

Both images:
• Same style and palette, so outside and inside feel like one card.
• Keep important artwork at least 8 mm from the fold and 5 mm from the outer edges.
• No text or letters on the inside — we print the customer's message, “To” and “From” ourselves. {{text_rule}}
• Flat straight-on artwork only — no mock-up, no photo of a card, no shadows or 3D.
• High resolution (at least 2000 px on the long side), no watermark.
{{occasion}}`;

export const CARD_FOLD_PROMPT_TH = `ออกแบบการ์ดพับใหม่ทั้งใบ โดยได้แรงบันดาลใจจากรูป reference ที่แนบมา

${REF_TH}

ผลงาน (สำหรับพิมพ์) — ทำ 2 รูปแยกกัน:
การ์ดคือกระดาษ A5 แผ่นเดียว ({{sheet}}) {{fold_how}} แต่ละรูป = ทั้งแผ่นก่อนพับ สัดส่วน {{ratio}} เต็มขอบ · รอยพับอยู่ที่{{fold_axis}} — ไม่ต้องวาดเส้นพับ

รูปที่ 1 — ด้านนอก
• {{outside}}
รูปที่ 2 — ด้านใน
• {{inside}}

ทั้ง 2 รูป:
• สไตล์และชุดสีเดียวกัน ให้ด้านนอกกับด้านในดูเป็นการ์ดใบเดียวกัน
• ชิ้นสำคัญห่างรอยพับอย่างน้อย 8 มม. และห่างขอบนอก 5 มม.
• ด้านในห้ามมีตัวหนังสือ — ระบบพิมพ์ข้อความลูกค้า + ถึง/จาก เอง · {{text_rule}}
• เป็นภาพงานแบนตรง ๆ เท่านั้น — ไม่ใช่ภาพจำลองการ์ด ไม่มีเงา ไม่มีมุม 3 มิติ
• ความละเอียดสูง (ด้านยาวอย่างน้อย 2000 px) ไม่มีลายน้ำ
{{occasion}}`;

export const CARD_PROMPT_DEFAULTS: Record<string, string> = {
  [CARD_PROMPT_KEYS.flat.en]: CARD_FLAT_PROMPT_EN,
  [CARD_PROMPT_KEYS.flat.th]: CARD_FLAT_PROMPT_TH,
  [CARD_PROMPT_KEYS.fold.en]: CARD_FOLD_PROMPT_EN,
  [CARD_PROMPT_KEYS.fold.th]: CARD_FOLD_PROMPT_TH,
};

/** ตัวแปรที่แอดมินใช้ได้ (โชว์ตอนแก้ prompt กลาง) */
export const CARD_FLAT_VARS = [
  { key: "size", th: "ขนาดการ์ด (ระบบใส่จากแม่แบบ)", en: "Card size (from the template)" }, { key: "ratio", th: "สัดส่วนภาพ", en: "Aspect ratio" },
  { key: "text_rule", th: "กติกาตัวหนังสือ (สวิตช์หัวข้อสั้น)", en: "Text rule (headline switch)" }, { key: "occasion", th: "โอกาส + โน้ตเพิ่ม", en: "Occasion + extra notes" },
];
export const CARD_FOLD_VARS = [
  { key: "sheet", th: "ขนาดแผ่นก่อนพับ", en: "Sheet size before folding" }, { key: "fold_how", th: "พับยังไง (พับข้าง/พับบน)", en: "How it folds (side/top)" }, { key: "ratio", th: "สัดส่วนภาพ", en: "Aspect ratio" },
  { key: "fold_axis", th: "เส้นรอยพับ", en: "Fold line" }, { key: "outside", th: "จัดวางด้านนอก (ปกหน้า/หลัง)", en: "Outside layout (cover/back)" }, { key: "inside", th: "จัดวางด้านใน (หน้าข้อความ)", en: "Inside layout (message page)" },
  { key: "text_rule", th: "กติกาตัวหนังสือ (สวิตช์หัวข้อสั้น)", en: "Text rule (headline switch)" }, { key: "occasion", th: "โอกาส + โน้ตเพิ่ม", en: "Occasion + extra notes" },
];
