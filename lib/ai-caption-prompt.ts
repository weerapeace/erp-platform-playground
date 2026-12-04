/**
 * ✍️ แคปชั่น AI — ตัวช่วยที่ใช้ได้ทั้งหน้าจอและ API (pure ไม่แตะฐานข้อมูล)
 *   normalizeHashtags = จัดแฮชแท็ก (lib/ai-caption ส่งต่อตัวนี้)
 *   โหมด prompt (lib/ai-prompt-mode · docs/ai-prompt-mode.md): รูปแบบคำตอบ + ตัวอ่านคำตอบที่ผู้ใช้วางกลับ
 *     - ป๊อป "ให้ AI เขียนแคปชั่น" (หลายแพลตฟอร์ม · หลายแบบ) = captionOptionsFormat / parseCaptionOptions
 *     - อัลบั้มคอนเทนต์ (แคปชั่นเดียว) = parseSingleCaption
 */
import { extractJsonObject, type ParseResult } from "@/lib/ai-prompt-mode";

export function normalizeHashtags(x: unknown, max = 12): string[] {
  if (!Array.isArray(x)) return [];
  const cleaned = x.map((v) => String(v).trim()).filter(Boolean).map((v) => (v.startsWith("#") ? v : `#${v}`));
  return [...new Set(cleaned)].slice(0, max);
}

export type CaptionVariant = { paragraphs: string[]; hashtags: string[] };
export type CaptionOptionsResult = { platform: string; variants: CaptionVariant[] };

/** คำสั่งรูปแบบคำตอบของโหมด prompt (หลายแพลตฟอร์มในคำถามเดียว — ผู้ใช้ไม่ต้องคัดลอกทีละแพลตฟอร์ม) */
export function captionOptionsFormat(platforms: string[], variants: number): string {
  const example = platforms.map((p) => `"${p}":{"variants":[{"paragraphs":["ย่อหน้า 1","ย่อหน้า 2","ย่อหน้า 3"],"hashtags":["#...","#..."]}]}`).join(",");
  return [
    `ตอบเป็น JSON เท่านั้น (ไม่ต้องมีคำอธิบาย): {"platforms":{${example}}}`,
    `- ต้องมีครบทุกแพลตฟอร์ม: ${platforms.join(", ")} · แต่ละแพลตฟอร์มทำตาม "คำสั่งเฉพาะแพลตฟอร์มนี้" ของตัวเอง`,
    `- แต่ละแพลตฟอร์มเขียน ${variants} แบบ${variants > 1 ? " ที่ต่างกันชัดเจน (มุมเปิด/โทน/การเล่าไม่ซ้ำกัน)" : ""}`,
    "- แต่ละแบบแบ่งเป็น 2-4 ย่อหน้า เรียงหน้าที่ตรงกันทุกแบบ: ย่อหน้าแรก = เปิดเรื่อง/ดึงความสนใจ · กลาง = รายละเอียด/จุดเด่น · สุดท้าย = ปิดท้าย/ชวนซื้อ (ถ้าเหมาะ)",
    "- ไม่ต้องใส่แฮชแท็กในย่อหน้า · hashtags = แนะนำเพิ่ม 5-10 อันต่อแบบ ไม่ซ้ำกับที่ผู้ใช้ใส่ไว้",
  ].join("\n");
}

const variantsOf = (v: unknown, max: number, skip?: (text: string) => boolean): CaptionVariant[] => {
  const out: CaptionVariant[] = [];
  for (const x of Array.isArray(v) ? (v as Record<string, unknown>[]) : []) {
    const paragraphs = (Array.isArray(x?.paragraphs) ? x.paragraphs : typeof x?.caption === "string" ? String(x.caption).split(/\n\s*\n/) : [])
      .map((t) => String(t ?? "").trim()).filter(Boolean).filter((t) => !skip?.(t)).slice(0, 5);
    if (paragraphs.length) out.push({ paragraphs, hashtags: normalizeHashtags(x?.hashtags) });
  }
  return out.slice(0, max);
};

/**
 * อ่านคำตอบของป๊อป "ให้ AI เขียนแคปชั่น" ที่ผู้ใช้วางกลับ
 *   รับ {"platforms":{code:{variants}}} · แพลตฟอร์มเดียวรับ {"variants":[…]} ได้ด้วย · skip = ตัดย่อหน้าที่คล้าย "ไม่ชอบ"
 */
export function parseCaptionOptions(text: string, platforms: string[], variants: number, skip?: (text: string) => boolean): ParseResult<{ results: CaptionOptionsResult[]; missing: string[] }> {
  const j = extractJsonObject(text);
  if (!j.ok) return j;
  const v = j.value;
  const per = (v.platforms && typeof v.platforms === "object" ? v.platforms : null) as Record<string, unknown> | null;
  const results: CaptionOptionsResult[] = [];
  const missing: string[] = [];
  for (const p of platforms) {
    const hit = per ? (per[p] ?? per[p.toLowerCase()] ?? Object.entries(per).find(([k]) => k.toLowerCase() === p.toLowerCase())?.[1]) : (platforms.length === 1 ? v : null);
    const vs = variantsOf((hit as Record<string, unknown> | null)?.variants, variants, skip);
    if (vs.length) results.push({ platform: p, variants: vs }); else missing.push(p);
  }
  if (!results.length) {
    return { ok: false, error: per
      ? `คำตอบไม่มีแคปชั่นของ ${platforms.join(", ")} — ชื่อแพลตฟอร์มใน JSON ต้องตรงกับที่ขอ`
      : "คำตอบไม่มี \"platforms\" ตามรูปแบบที่ขอ — ให้ AI ตอบตามรูปแบบใน prompt" };
  }
  return { ok: true, value: { results, missing } };
}

/** อ่านคำตอบแคปชั่นเดียว {"caption":"…","hashtags":[…]} (อัลบั้มคอนเทนต์) */
export function parseSingleCaption(text: string): ParseResult<{ caption: string; hashtags: string[] }> {
  const j = extractJsonObject(text);
  if (!j.ok) return j;
  const caption = String(j.value.caption ?? "").trim();
  if (!caption) return { ok: false, error: "คำตอบไม่มี \"caption\" — ให้ AI ตอบตามรูปแบบ {\"caption\": \"…\", \"hashtags\": […]}" };
  return { ok: true, value: { caption, hashtags: normalizeHashtags(j.value.hashtags) } };
}
