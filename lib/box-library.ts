/**
 * 📦 Box Studio — ตารางวัสดุ (box_materials) + แบบของบริษัท (box_company_templates) · สูตรล้วน ใช้ร่วม หน้าจอ + API
 *   วัสดุ: ความหนา t + ค่าเผื่อพับ (ใช้แปลงขนาดด้านใน/ด้านนอก ↔ แนวรอยพับ) · เลือกแล้ว applyMaterial ใส่ลงงาน
 *   แบบของบริษัท: doc ที่บันทึกไว้เป็นจุดเริ่ม (ไม่มีเวอร์ชัน) · ตรวจด้วย cleanDoc ตัวเดียวกับงานจริง
 *   สิทธิ์: วัสดุ ดู box_studio.view · แก้ box_studio.settings (แอดมิน) · แบบของบริษัท ดู box_studio.view · แก้ box_studio.edit
 */
import { cleanDoc, type BoxDoc } from "@/lib/box-studio";

export const BOX_STUDIO_SETTINGS = "box_studio.settings";

export type MaterialKind = "corrugated" | "board" | "other";
export const MATERIAL_KINDS: Record<MaterialKind, { th: string; en: string }> = {
  corrugated: { th: "ลูกฟูก", en: "Corrugated" },
  board: { th: "กระดาษแข็ง/อาร์ตการ์ด", en: "Paperboard" },
  other: { th: "อื่น ๆ", en: "Other" },
};
export type BoxMaterial = {
  id: string; kind: MaterialKind; name: string; name_en: string | null; flute: string | null; gsm: number | null;
  thickness: number; fold_allow: number | null; note: string | null; sort_order: number; is_active: boolean;
};

export function validateMaterial(b: Record<string, unknown>, opts: { partial?: boolean } = {}): { ok: true } | { ok: false; errors: string[] } {
  const e: string[] = [];
  const has = (k: string) => k in b;
  if (!opts.partial || has("kind")) if (!MATERIAL_KINDS[b.kind as MaterialKind]) e.push("เลือกชนิดวัสดุ");
  if (!opts.partial || has("name")) if (!String(b.name ?? "").trim()) e.push("ใส่ชื่อวัสดุ");
  if (!opts.partial || has("thickness")) { const v = Number(b.thickness); if (!Number.isFinite(v) || v <= 0 || v > 20) e.push("ความหนาต้องมากกว่า 0 และไม่เกิน 20 มม."); }
  if (has("fold_allow") && b.fold_allow != null && b.fold_allow !== "") { const v = Number(b.fold_allow); if (!Number.isFinite(v) || v < 0 || v > 20) e.push("ค่าเผื่อพับต้องอยู่ระหว่าง 0–20 มม."); }
  if (has("gsm") && b.gsm != null && b.gsm !== "") { const v = Number(b.gsm); if (!Number.isFinite(v) || v < 50 || v > 2000) e.push("แกรมต้องอยู่ระหว่าง 50–2000"); }
  return e.length ? { ok: false, errors: e } : { ok: true };
}

/** ใส่วัสดุลงงาน: ชื่อวัสดุ · ความหนา t · ค่าเผื่อพับ (ขนาดที่เก็บ = แนวรอยพับ ไม่เปลี่ยน) */
export function applyMaterial(doc: BoxDoc, m: Pick<BoxMaterial, "name" | "thickness" | "fold_allow">): BoxDoc {
  return {
    ...doc,
    material: m.name,
    parameters: { ...doc.parameters, t: Number(m.thickness) },
    options: { ...doc.options, foldAllow: m.fold_allow == null ? null : Number(m.fold_allow) },
  };
}
/** ชื่อวัสดุของงานตรงกับแถวไหน (ไม่สนช่องว่าง/ตัวพิมพ์) */
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/\s+/g, "");
export const materialOf = (list: BoxMaterial[], name: string) => list.find((m) => norm(m.name) === norm(name) || (m.name_en && norm(m.name_en) === norm(name))) ?? null;

export type CompanyTemplate = { id: string; name: string; name_en: string | null; note: string | null; template_id: string; doc: BoxDoc; sort_order: number; is_active: boolean; updated_at?: string; deleted_at?: string | null };

export function validateCompanyTemplate(b: Record<string, unknown>, opts: { partial?: boolean } = {}): { ok: true } | { ok: false; errors: string[] } {
  const e: string[] = [];
  const has = (k: string) => k in b;
  if (!opts.partial || has("name")) if (!String(b.name ?? "").trim()) e.push("ใส่ชื่อแบบ");
  if (!opts.partial || has("doc")) {
    const raw = typeof b.doc === "string" ? (() => { try { return JSON.parse(b.doc as string); } catch { return null; } })() : b.doc;
    const r = cleanDoc(raw);
    if (!r.ok) e.push(r.error);
    else if (has("template_id") && b.template_id !== r.doc.templateId) e.push("แบบกล่องไม่ตรงกับข้อมูลงาน");
  }
  if (!opts.partial && !String(b.template_id ?? "").trim()) e.push("ไม่รู้ว่าเป็นแบบกล่องอะไร");
  return e.length ? { ok: false, errors: e } : { ok: true };
}
