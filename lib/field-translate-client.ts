"use client";
/**
 * เรียกตัวแปลรายช่อง (ฝั่งหน้าจอ) — ฟอร์มข้อมูล / ร่างลงร้าน · รุ่นที่ใช้ = Claude Haiku (ทะเบียน ai.translate places.model)
 * ข้อความจัดรูปแบบ (HTML) แปลทีละบล็อก คงย่อหน้า/หัวข้อย่อยไว้ · คืนรายการที่ไม่ตรงกับต้นฉบับมาด้วย
 */
import { apiFetch } from "@/lib/api";
import { translateNoteHtml } from "@/lib/content-translate";
import { translationIssues, TRANSLATE_MAX_CHARS, type TranslationIssue } from "@/lib/field-translate";
import { tr } from "@/lib/lang";
import { isHtmlNote, noteToText } from "@/lib/rich-note";

export type FieldTranslation = { text: string; issues: TranslationIssue[]; calls: number };
type Where = { place: string };

async function run(text: string, to: string, where: Where): Promise<FieldTranslation> {
  const src = text.trim();
  if (isHtmlNote(src) && (to === "en" || to === "th")) {
    const html = await translateNoteHtml(src, to, where);
    return { text: html, issues: translationIssues(noteToText(src), noteToText(html)), calls: 1 };
  }
  if (src.length > TRANSLATE_MAX_CHARS) throw new Error(tr(`ข้อความยาวเกินไป (แปลได้ครั้งละ ${TRANSLATE_MAX_CHARS.toLocaleString()} ตัวอักษร)`, `Text is too long (max ${TRANSLATE_MAX_CHARS.toLocaleString()} characters)`));
  const res = await apiFetch("/api/ai/translate", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...where, text: src, to }),
  });
  const j = (await res.json().catch(() => ({}))) as { data?: { translated?: string; issues?: TranslationIssue[]; calls?: number }; error?: string };
  const out = String(j.data?.translated ?? "").trim();
  if (!res.ok || j.error || !out) {
    throw new Error(j.error || (res.status === 401 || res.status === 403
      ? tr("ไม่มีสิทธิ์ใช้ตัวแปลภาษา", "You don't have permission to use the translator")
      : tr(`แปลไม่สำเร็จ (${res.status})`, `Translation failed (${res.status})`)));
  }
  return { text: out, issues: j.data?.issues ?? [], calls: j.data?.calls ?? 1 };
}

/** ช่องในฟอร์มข้อมูล (ปุ่มรายช่อง + แปลทั้งหมด) */
export const translateFormText = (text: string, to: string) => run(text, to, { place: "form" });
/** ชื่อ/รายละเอียดในร่างลงร้าน */
export const translateListingText = (text: string, to: string) => run(text, to, { place: "listing" });
