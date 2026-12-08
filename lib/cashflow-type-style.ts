/**
 * สี / ไอคอน / แบบแสดงผล ต่อประเภท ของตาราง "ต้องจ่าย/ต้องรับ" หน้ากระแสเงินสด (สเปกการเงินข้อ 1.3)
 * เก็บต่อผู้ใช้ที่ตาราง cashflow_type_style ผ่าน /api/cashflow/type-style · ไม่ตั้ง = ค่าเริ่มต้นด้านล่าง
 * pure — ใช้ได้ทั้ง API และหน้าเว็บ
 */

export type TypeStyleMode = "soft" | "solid" | "row";
export type TypeStyle = { color: string; icon: string; mode: TypeStyleMode };
export type TypeStyleMap = Record<string, Partial<TypeStyle>>;

/** สีสำเร็จรูป 8 สี (+ เลือกสีอิสระได้) */
export const TYPE_STYLE_COLORS = ["#7C5CD6", "#E8590C", "#DC2626", "#9333EA", "#DB2777", "#1D9E75", "#2563EB", "#475569"];

/** ไอคอนเส้น 10 แบบ (ชื่อในชุดไอคอนของระบบ lib/erp-icons) */
export const TYPE_STYLE_ICONS: { key: string; label: string }[] = [
  { key: "user", label: "คน" }, { key: "building-store", label: "ร้านค้า" }, { key: "building-bank", label: "ธนาคาร" },
  { key: "credit-card", label: "บัตร" }, { key: "wallet", label: "กระเป๋าเงิน" }, { key: "world", label: "โลก" },
  { key: "percentage", label: "เปอร์เซ็นต์" }, { key: "box", label: "กล่อง" }, { key: "coin", label: "เหรียญ" },
  { key: "briefcase", label: "กระเป๋าเอกสาร" },
];

export const TYPE_STYLE_MODES: { key: TypeStyleMode; label: string }[] = [
  { key: "soft", label: "ป้ายอ่อน" }, { key: "solid", label: "ป้ายเต็ม" }, { key: "row", label: "พื้นทั้งแถว" },
];

/** ค่าเริ่มต้นต่อประเภท (key = ประเภทในตารางต้องจ่าย/ต้องรับ) — เงินเดือน=คน · ร้านค้า=ร้าน · งวดเงินกู้=ธนาคาร · บัตร=บัตร · บิลจีน=โลก */
export const TYPE_STYLE_DEFAULTS: Record<string, TypeStyle> = {
  payroll:      { color: "#475569", icon: "user", mode: "soft" },
  shop:         { color: "#BE123C", icon: "building-store", mode: "soft" },
  loan:         { color: "#9333EA", icon: "building-bank", mode: "soft" },
  card:         { color: "#9333EA", icon: "credit-card", mode: "soft" },
  china:        { color: "#DB2777", icon: "world", mode: "soft" },
  od:           { color: "#B45309", icon: "percentage", mode: "soft" },
  subscription: { color: "#2563EB", icon: "coin", mode: "soft" },
  manual:       { color: "#0F766E", icon: "wallet", mode: "soft" },
  customer:     { color: "#1D9E75", icon: "briefcase", mode: "soft" },
};
const FALLBACK: TypeStyle = { color: "#475569", icon: "box", mode: "soft" };

export const TYPE_STYLE_KEYS = Object.keys(TYPE_STYLE_DEFAULTS);

const HEX = /^#[0-9a-f]{6}$/i;

export function cleanTypeStyle(raw: unknown): Partial<TypeStyle> {
  const out: Partial<TypeStyle> = {};
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  if (typeof r.color === "string" && HEX.test(r.color)) out.color = r.color.toUpperCase();
  if (typeof r.icon === "string" && TYPE_STYLE_ICONS.some((i) => i.key === r.icon)) out.icon = r.icon;
  if (r.mode === "soft" || r.mode === "solid" || r.mode === "row") out.mode = r.mode;
  return out;
}

export function cleanTypeStyleMap(raw: unknown): TypeStyleMap {
  const out: TypeStyleMap = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!TYPE_STYLE_KEYS.includes(k)) continue;
    const c = cleanTypeStyle(v);
    if (Object.keys(c).length) out[k] = c;
  }
  return out;
}

export const resolveTypeStyle = (map: TypeStyleMap, key: string): TypeStyle => ({ ...(TYPE_STYLE_DEFAULTS[key] ?? FALLBACK), ...map[key] });

export function flattenTypeStyle(map: TypeStyleMap): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(map)) for (const [f, val] of Object.entries(v)) out[`${k}.${f}`] = val;
  return out;
}
