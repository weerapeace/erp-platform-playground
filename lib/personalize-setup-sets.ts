/**
 * 📦 ชุดตั้งค่าสลักทั้งหมด — ตำแหน่ง + ขนาด/หมุน/เอียง + เอฟเฟกต์ทั้ง 3 แบบ + ตัวอักษร เก็บเป็นชุดตั้งชื่อเอง แล้วกดใช้กับรุ่นอื่น (เจ้าของขอ 2026-12-13)
 *   ต่างจาก ⭐ ชุดเอฟเฟกต์ (lib/personalize-fx-presets) ที่เก็บแค่เอฟเฟกต์แบบเดียว
 *   เก็บในระบบมุมมองที่บันทึกของกลาง (/api/saved-views · table_id PZ_SETUP_SETS_TABLE) ผ่านเมนู PrintPresetMenu — ไม่มีตารางใหม่ · ของฉัน/ของทีม · แก้ชื่อ/ทับ/ลบ ย้อนกลับได้
 *   ไม่พาค่าที่ผูกกับรุ่น: รูปฉาก · ค่าแยกตามสี · รูปสลักของแต่ละสี · ฉากเพิ่ม · สวิตช์เปิดบนเว็บ (ใช้ของรุ่นที่กำลังตั้งเหมือนเดิม)
 */
import { normalizePersonalize, type PersonalizeConfig } from "@/lib/website-personalize";

export const PZ_SETUP_SETS_TABLE = "engrave:setup";

/** ค่าที่ชุดพาไป (ใช้ได้ทุกรุ่น) */
export const PZ_SETUP_KEYS = ["positions", "letterSpacing", "styles", "embossFx", "foilFx", "maxChars", "charset", "autoUpper", "symbols"] as const satisfies readonly (keyof PersonalizeConfig)[];

/** ค่าปัจจุบัน → ก้อนที่จะบันทึกเป็นชุด */
export function pickPersonalizeSetup(cfg: PersonalizeConfig): Record<string, unknown> {
  const out: Record<string, unknown> = { v: 1 };
  for (const k of PZ_SETUP_KEYS) out[k] = cfg[k];
  return out;
}

/** ใช้ชุดกับรุ่นที่กำลังตั้ง — เอาเฉพาะค่าที่ชุดมี (ค่าผิด = ค่าเริ่ม) · ค่าผูกรุ่นคงของเดิม */
export function applyPersonalizeSetup(cur: PersonalizeConfig, raw: unknown): PersonalizeConfig {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const picked: Record<string, unknown> = {};
  for (const k of PZ_SETUP_KEYS) if (k in src) picked[k] = src[k];
  const next = normalizePersonalize({ ...cur, ...picked });
  return { ...next, enabled: cur.enabled, imageKey: cur.imageKey, colorOverrides: cur.colorOverrides, colorImages: cur.colorImages, scenes: cur.scenes };
}

/** จำนวนสีที่ตั้งค่าแยกไว้ (ชุดไม่เปลี่ยนค่าของสีเหล่านี้ — บอกผู้ใช้ตอนกดใช้) */
export const ownColourCount = (cfg: PersonalizeConfig) => Object.keys(cfg.colorOverrides ?? {}).length;
