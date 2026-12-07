/**
 * หน้าตั้ง "คุณลักษณะของหมวด" (ของกลาง · pure · ใช้ได้ทุกร้านที่ใช้รูปช่อง TtsAttrField — TikTok / Shopee · Lazada แปลงผ่าน lib/lazada-attr-fields)
 * เจ้าของเลือก 2026-12-07 "หน้าคุณลักษณะ TikTok แบบ A + ข้อเสนอ 1-6":
 *   attrGroupOf        = จัดกลุ่มช่อง: บังคับ · ข้อมูลทั่วไป · แบตเตอรี่/สินค้าอันตราย (ช่องเรื่องแบต/ของเหลวไวไฟ/สเปรย์/ของอันตราย)
 *   attrsByName        = ค่าที่กรอก → { ชื่อช่อง: ข้อความ } (เก็บคู่กับรหัสช่อง เพื่อย้ายค่าตามเมื่อเปลี่ยนหมวด — ข้อ 6)
 *   carryAttrsByName   = เปลี่ยนหมวดแล้ว: ช่องชื่อเดียวกันในหมวดใหม่ได้ค่าเดิม · ช่องที่หมวดใหม่ไม่มี = รายชื่อที่จะหาย
 *   freeAttrHits       = "คำแนะนำ N รายการ" (ฟรี · ข้อ 1/3): จับคำจากชื่อ/รายละเอียด (lib/attr-suggest) + ค่าเริ่มต้นของร้าน (lib/listing-attr-defaults) · เฉพาะช่องที่ว่าง
 * หน้าเว็บ: components/platform-catalog/listing-attrs-panel · เทสต์ lib/__tests__/listing-attr-panel.test.ts
 */
import { suggestAttrsFromText, type SuggestHit } from "@/lib/attr-suggest";
import { applyAttrDefaults, type AttrDefaultProduct, type AttrDefaultRule } from "@/lib/listing-attr-defaults";
import { ttsAttrFromText, ttsAttrToText, type TtsAttrField, type TtsAttrState } from "@/lib/tiktok-attrs";

export type AttrGroup = "required" | "general" | "safety";
export const ATTR_GROUP_LABEL: Record<AttrGroup, string> = { required: "ช่องบังคับ", general: "ข้อมูลทั่วไป", safety: "แบตเตอรี่ · สินค้าอันตราย" };
const SAFETY_RE = /batter|\bcells?\b|แบต|ลิเธียม|lithium|dangerous|อันตราย|flammable|ไวไฟ|aerosol|สเปรย์|liquid volume|ของเหลว|\bWh\b|hazmat/i;

/** กลุ่มของช่อง — ช่องบังคับขึ้นก่อนเสมอ · ช่องเรื่องแบต/ของอันตรายแยกกลุ่ม (พับได้) */
export function attrGroupOf(f: Pick<TtsAttrField, "name" | "required">): AttrGroup {
  if (f.required) return "required";
  return SAFETY_RE.test(f.name) ? "safety" : "general";
}

const key = (s: string) => s.toLowerCase().replace(/[\s\-_/.,()?:*]+/g, "");

/** ค่าที่กรอก → { ชื่อช่อง: ชื่อค่า } (เฉพาะช่องที่มีค่า · เก็บ "ชื่อ" ไม่ใช่รหัสตัวเลือก เพราะรหัสอาจต่างกันในหมวดใหม่) */
export function attrsByName(fields: readonly TtsAttrField[], values: TtsAttrState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    const t = (values[f.id] ?? []).map((v) => v.name || f.options.find((o) => o.id === v.id)?.name || v.id || "").filter(Boolean).join(",");
    if (t) out[f.name] = t;
  }
  return out;
}
/** ข้อความค่าแบบที่โชว์คน (ชื่อ) — ใช้ใน MCP/สรุป */
export const attrValuesText = (f: TtsAttrField, values: TtsAttrState): string =>
  (values[f.id] ?? []).map((v) => v.name || f.options.find((o) => o.id === v.id)?.name || v.id || "").filter(Boolean).join(", ") || ttsAttrToText(values[f.id]);

/**
 * ข้อ 6: ย้ายค่าตามเมื่อเปลี่ยนหมวด — ช่องในหมวดใหม่ที่ยังว่างและชื่อตรงกับที่เคยกรอก ได้ค่าเดิม (ตัวเลือกต้องมีในหมวดใหม่ · ไม่มี = ไม่ใส่)
 * byName = ค่าที่เคยกรอก (attrsByName ตอนบันทึก) · คืน values ใหม่ + รหัสช่องที่ย้ายมา + ชื่อช่องที่หมวดใหม่ไม่มี (จะไม่ส่ง)
 */
export function carryAttrsByName(fields: readonly TtsAttrField[], values: TtsAttrState, byName: Record<string, string> | null | undefined): { values: TtsAttrState; carried: string[]; lost: string[] } {
  const out: TtsAttrState = { ...values }; const carried: string[] = []; const lost: string[] = [];
  const byKey = new Map(fields.map((f) => [key(f.name), f]));
  for (const [name, text] of Object.entries(byName ?? {})) {
    const f = byKey.get(key(name));
    if (!f) { if (String(text ?? "").trim()) lost.push(name); continue; }
    if ((out[f.id] ?? []).length) continue;
    const vals = ttsAttrFromText(f, String(text ?? ""));
    if (vals.length && (f.customizable || f.numeric || !f.options.length || vals.every((v) => v.id))) { out[f.id] = vals; carried.push(f.id); }
  }
  return { values: out, carried, lost };
}

export type FreeAttrHit = SuggestHit & { source: "text" | "default" | "product" };
/**
 * "คำแนะนำ N รายการ" (ฟรี) — เฉพาะช่องที่ยังว่าง: ค่าเริ่มต้นของร้าน/ข้อมูลสินค้าก่อน แล้วจับคำจากชื่อ/รายละเอียด
 * rules = ค่าเริ่มต้นของร้าน (ไม่ส่ง = ไม่ใช้) · product = ข้อมูลสินค้าสำหรับกติกาแบบดึงจากสินค้า (ไม่รู้ = null ทุกช่อง → ใช้ได้แค่ค่าตายตัว)
 */
export function freeAttrHits(fields: readonly TtsAttrField[], values: TtsAttrState, text: string, rules?: AttrDefaultRule[] | null, product?: AttrDefaultProduct | null): FreeAttrHit[] {
  const filled = (id: string) => (values[id] ?? []).length > 0;
  const out: FreeAttrHit[] = [];
  if (rules?.length) {
    const d = applyAttrDefaults([...fields], values, rules, product ?? { warranty: null, size: null, weightKg: null });
    for (const f of fields) {
      const vals = d.values[f.id]; if (!vals?.length) continue;
      out.push({ fieldId: f.id, fieldName: f.name, values: vals.map((v) => ({ id: v.id ?? "", name: v.name ?? v.id ?? "" })), source: d.sources[f.id] === "product" ? "product" : "default" });
    }
  }
  const taken = new Set(out.map((h) => h.fieldId));
  for (const h of suggestAttrsFromText([...fields], text, { skip: (id) => filled(id) || taken.has(id) })) out.push({ ...h, source: "text" });
  return out;
}
