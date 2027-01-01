// ============================================================
// ai-field-draft — แกนกลาง (pure · เทสต์ได้) ของปุ่ม "✨ AI คิด" รายช่อง
//   ชื่อสินค้า / Introduction / Description ของ Parent SKU (เจ้าของเลือกแบบ A 2027-01-01)
//   ใช้ AI ตัวเดียวกับป๊อป "ให้ AI คิดรายละเอียด" (/api/ai/product-detail) ทั้งรุ่น กฎ แม่แบบ และความจำ
// ============================================================
import { AI_FIELD_PARTS, type AiFieldPart } from "@/lib/ai-field-parts";
import { joinLines, pairLines, type DraftLine, type PartHow } from "@/lib/product-detail-draft";

export { AI_FIELD_PARTS, type AiFieldPart };

export type AiFieldDraft = { th: string; en: string; lines: DraftLine[] };
type Vals = Record<string, unknown>;
const s = (v: unknown) => String(v ?? "").trim();

/** ผลจาก API → ข้อความของช่องนั้น (null = AI ไม่ได้ส่งของช่องนี้มา) */
export function draftFromResult(part: AiFieldPart, data: Vals | null | undefined): AiFieldDraft | null {
  const d = data ?? {};
  if (part === "desc") {
    const lines = (Array.isArray(d.lines) ? (d.lines as Partial<DraftLine>[]) : []).map((l) => ({ th: s(l?.th), en: s(l?.en) })).filter((l) => l.th);
    return lines.length ? { th: joinLines(lines.map((l) => l.th)), en: joinLines(lines.map((l) => l.en)), lines } : null;
  }
  const [th, en] = part === "name" ? [s(d.name_th), s(d.name_en)] : [s(d.introduction), s(d.introduction_en)];
  return th ? { th, en, lines: [] } : null;
}

/** คำสั่งปรับจากฉบับที่โชว์อยู่ (ไม่ส่งรูปซ้ำ) — ช่องอื่นใช้ค่าในฟอร์มเป็นบริบท */
export function refinePart(part: AiFieldPart, how: PartHow, draft: AiFieldDraft, form: Vals) {
  const lines = part === "desc" ? draft.lines : pairLines(form.description, form.english_description);
  return {
    target: part, how,
    idx: part === "desc" ? lines.map((_, i) => i) : [],
    doc: {
      name_th: part === "name" ? draft.th : s(form.name_th), name_en: part === "name" ? draft.en : s(form.name_en),
      introduction: part === "intro" ? draft.th : s(form.introduction), introduction_en: part === "intro" ? draft.en : s(form.introduction_en),
      lines,
    },
  };
}

/** ค่าที่จะลงฟอร์ม — เฉพาะช่องที่แก้ได้ · อังกฤษว่าง = ไม่แตะของเดิม */
export function draftPatch(fieldKey: string, draft: AiFieldDraft, canWrite: (key: string) => boolean): Record<string, string> {
  const def = AI_FIELD_PARTS[fieldKey];
  if (!def) return {};
  return {
    ...(draft.th && canWrite(fieldKey) ? { [fieldKey]: draft.th } : {}),
    ...(draft.en && canWrite(def.en) ? { [def.en]: draft.en } : {}),
  };
}
