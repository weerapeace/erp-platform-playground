/**
 * ⭐ ชุดเอฟเฟกต์ของฉัน (ปั๊มชื่อบนเว็บ / ตั้งค่าสลักชื่อ) — เอฟเฟกต์ที่ปรับไว้ บันทึกเป็นชุดตั้งชื่อเอง แล้วกดใช้กับรุ่นอื่นได้
 *   เก็บก้อนเดียวที่ china_app_settings skey FX_PRESETS_KEY (ที่เก็บค่าตั้งกลาง key/value เดียวกับ line_config) — ไม่มีตารางใหม่
 *   ชุดหนึ่ง = แบบเดียว (พิมพ์จม / เงิน / ทอง) · ชื่อไทย + อังกฤษ · ลบ = ซ่อนไว้ (deleted_at) กู้คืนได้ · ทุกการแก้ลงประวัติ
 *   API: /api/personalize-fx-presets (GET อ่าน · POST save / rename / delete / restore) · หน้าจอ: components/personalize-fx-panel
 */
import {
  normalizeEmbossFx,
  normalizeFoilFx,
  type PersonalizeEmbossFx,
  type PersonalizeFoilFx,
  type PersonalizeStyle,
} from "@/lib/website-personalize";

export const FX_PRESETS_KEY = "personalize_fx_presets";
/** เก็บรวมสูงสุด (รวมที่ลบแล้ว) — เกินแล้วตัดตัวที่ลบเก่าสุดก่อน */
export const FX_PRESETS_MAX = 80;
export const FX_PRESET_NAME_MAX = 40;

export interface PersonalizeFxPreset {
  id: string;
  name: string;
  name_en: string;
  style: PersonalizeStyle;
  /** emboss = PersonalizeEmbossFx · silver/gold = PersonalizeFoilFx */
  fx: PersonalizeEmbossFx | PersonalizeFoilFx;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

const ID_RE = /^[0-9a-f-]{8,40}$/i;
const STYLES: PersonalizeStyle[] = ["emboss", "silver", "gold"];

/** ชื่อชุด: ตัดช่องว่างหัวท้าย · ยาวไม่เกิน 40 */
export const cleanPresetName = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, FX_PRESET_NAME_MAX) : "");

/** เอฟเฟกต์ตามแบบ (ค่าผิด = ค่าเริ่มของแบบนั้น) */
export function normalizePresetFx(style: PersonalizeStyle, raw: unknown): PersonalizeEmbossFx | PersonalizeFoilFx {
  return style === "emboss" ? normalizeEmbossFx(raw) : normalizeFoilFx(raw, style);
}

/** อ่านก้อนจาก DB → รายการชุด (ตัดตัวที่รูปแบบผิดทิ้ง) */
export function normalizeFxPresets(raw: unknown): PersonalizeFxPreset[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === "object" && Array.isArray((raw as { presets?: unknown }).presets) ? (raw as { presets: unknown[] }).presets : [];
  const out: PersonalizeFxPreset[] = [];
  for (const item of list) {
    const r = (item && typeof item === "object" ? item : {}) as Record<string, unknown>;
    const style = STYLES.find((s) => s === r.style);
    const name = cleanPresetName(r.name);
    if (typeof r.id !== "string" || !ID_RE.test(r.id) || !style || !name) continue;
    if (out.some((p) => p.id === r.id)) continue;
    const at = typeof r.created_at === "string" ? r.created_at : new Date(0).toISOString();
    out.push({
      id: r.id,
      name,
      name_en: cleanPresetName(r.name_en),
      style,
      fx: normalizePresetFx(style, r.fx),
      created_at: at,
      updated_at: typeof r.updated_at === "string" ? r.updated_at : at,
      deleted_at: typeof r.deleted_at === "string" ? r.deleted_at : null,
    });
  }
  return out;
}

/** เกินจำนวน → ตัดตัวที่ลบแล้วเก่าสุดออกก่อน (ตัวที่ใช้อยู่ไม่ถูกตัด) */
export function trimFxPresets(list: PersonalizeFxPreset[]): PersonalizeFxPreset[] {
  if (list.length <= FX_PRESETS_MAX) return list;
  const removable = list.filter((p) => p.deleted_at).sort((a, b) => String(a.deleted_at).localeCompare(String(b.deleted_at)));
  const drop = new Set(removable.slice(0, list.length - FX_PRESETS_MAX).map((p) => p.id));
  return list.filter((p) => !drop.has(p.id));
}
