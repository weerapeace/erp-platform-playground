// ============================================================
// 🎨 Creative Studio รอบ 14 — อ่านรูปตัวอย่างผ่าน ChatGPT / Gemini ของเราเอง (โหมด prompt · ฟรี)
//   ① คัดลอกคำสั่งละเอียด + รูป → ② วางใน ChatGPT → ③ วางคำตอบ JSON กลับ → เก็บเป็นผลอ่านอีกชุด (เทียบกับผลเดิมก่อนใช้)
//   กล่องป้าย/ไอคอน/ของตกแต่ง ได้ "art" (คำบรรยายอังกฤษ) ไว้สั่งวางชิ้นนั้นใหม่ทีละชิ้น หรือรวดเดียวทุกชิ้น
//   กติกาบริสุทธิ์ ใช้ทั้งหน้าและ API · คู่มือ docs/creative-studio.md (รอบ 14)
// ============================================================
import { tr } from "@/lib/lang";
import { renderPrompt } from "@/lib/subtask-prompt";
import { extractJsonObject, type ParseResult } from "@/lib/ai-prompt-mode";
import { normalizeResult, readSystemPrompt, snapFonts, zoneFillKind, zoneInfo, type RefAiResult, type RefZone } from "@/lib/creative-studio-refs";

/** ชื่อ "รุ่น" ที่จดในประวัติผลอ่าน (studio_ref_reads.model) */
export const STUDIO_READ_PASTE_MODEL = "ChatGPT (วางเอง)";
/** ชื่อรุ่นที่โชว์บนจอตามภาษา (ค่าที่เก็บเป็นไทยเสมอ) */
export const readModelLabel = (m: string): string => (m === STUDIO_READ_PASTE_MODEL ? tr(m, "ChatGPT (pasted)") : m);
/** prompt กลางของปุ่ม (ศูนย์ AI แก้ได้) — {{prompt}} = คำสั่งที่ระบบประกอบให้ (รายชื่อฟอนต์ในคลัง + รูปแบบคำตอบ) */
export const READ_PASTE_PROMPT_DEFAULT = "{{prompt}}";

/** คำสั่งเพิ่มให้ละเอียดกว่าตอนเรียก AI ในระบบ (คนวางเองไม่เสียเงิน จึงขอรายละเอียดได้เต็มที่) */
const DETAIL = [
  "Be precise and thorough — this result is used to rebuild the layout box by box:",
  "- Measure every box edge carefully against the image; give x, y, w, h with 3 decimals.",
  "- Every separate text line or block gets its own zone. c = the exact text as written in the image (keep Thai/English and numbers as they appear).",
  "- Include small things too: badges, stickers, icons, sparkles, lines, frames, logos.",
  "- For every badge / icon / deco zone ALSO add \"art\": one English sentence that lets an image AI redraw that piece alone on a transparent background (shape, colours as hex, style, and any text on it).",
  "Reply with ONE ```json code block only, no explanation before or after.",
].join("\n");

/** คำสั่งเต็มที่คัดลอกไป ChatGPT (แนบรูปตัวอย่างไปด้วย) */
export function readPastePrompt(fontNames: string[], template?: string | null): string {
  const prompt = `${readSystemPrompt(fontNames)}\n\n${DETAIL}`;
  return renderPrompt(template?.trim() ? template : READ_PASTE_PROMPT_DEFAULT, { prompt } as never);
}

/** อ่านคำตอบที่วางกลับ → ผลอ่าน (ค่าแปลกตัดทิ้ง · ฟอนต์ที่ไม่มีในคลังตัดทิ้ง) · ไม่ได้อะไรเลย = บอกเหตุผล */
export function parseReadPaste(text: string, fontNames: string[]): ParseResult<RefAiResult> {
  const j = extractJsonObject(text);
  if (!j.ok) return j;
  const res = snapFonts(normalizeResult(j.value), fontNames);
  if (!res.zones.length && !res.palette.length) return { ok: false, error: tr("คำตอบไม่มีกล่องหรือสีเลย — ให้ AI ตอบใหม่ตามรูปแบบที่ขอ", "The answer has no boxes or colours — ask the AI to answer again in the requested format") };
  return { ok: true, value: res };
}

/** กล่องที่เป็นชิ้นตกแต่ง (ป้าย/ไอคอน/ของตกแต่ง) พร้อมลำดับในผลอ่าน */
export function elementZones(res: RefAiResult | null | undefined): { i: number; z: RefZone }[] {
  return (res?.zones ?? []).map((z, i) => ({ i, z })).filter(({ z }) => zoneFillKind(z.t) === "element");
}

/** คำบรรยายชิ้นที่ใช้สั่งวาด: art (อังกฤษ) ก่อน ไม่มีค่อยใช้ข้อความในกล่อง */
export const elementHint = (z: RefZone) => (z.art || z.c || "").trim();

/** สรุปผลอ่านสั้น ๆ (ภาษาคน) */
export function readSummary(res: RefAiResult): { zones: number; colors: number; fonts: number; elements: number } {
  return { zones: res.zones.length, colors: res.palette.length, fonts: res.fonts.length, elements: elementZones(res).length };
}

/**
 * คำสั่งวาดทุกชิ้นรวดเดียว (ข้อเสนอ 4) — ขอ 1 รูปต่อ 1 ชิ้น ตามลำดับ · พื้นใส
 *   ผู้ใช้วางรูปกลับตามลำดับ → ระบบใส่ให้ชิ้นที่ยังว่างทีละชิ้น
 */
export function elementBatchPrompt(items: { z: RefZone }[], colors: string[], mood: string): string {
  const hex = colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6);
  const lines = items.map(({ z }, k) => `${k + 1}. ${elementHint(z) || zoneInfo(z.t).en} (${zoneInfo(z.t).en.toLowerCase()})`);
  return [
    "You are a graphic designer making decorative pieces for a Thai fashion brand banner. The attached image is the reference banner.",
    `Draw each piece below as its OWN separate image, in this order — ${items.length} image${items.length > 1 ? "s" : ""} in total, one image per piece:`,
    ...lines,
    "Rules for every image: transparent background (PNG), the piece only (no banner, no other elements), centred with a little empty margin, crisp clean edges, high resolution.",
    hex.length ? `Use these brand colours where they fit: ${hex.join(", ")}.` : "",
    mood.trim() ? `Mood: ${mood.trim().slice(0, 200)}.` : "",
    "If you can only make one image per reply, make piece 1 now and continue with the next piece each time I say \"next\".",
  ].filter(Boolean).join("\n");
}
