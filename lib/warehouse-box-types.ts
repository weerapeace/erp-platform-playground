// ============================================================
// สีกล่องตามประเภทของ (2026-12-17 · เจ้าของเลือก ข้อ 7) — ตั้งได้ในผัง 3D
//   ประเภท = ชื่อ (ไทย/อังกฤษ) + สี + คำจับคู่ (ขึ้นต้นรหัส หรือ มีในชื่อ) · ดูจากของรายการแรกในกล่อง
//   ลำดับสี: สีที่ตั้งให้กล่องเอง > ประเภทแรกที่ตรง > สีอัตโนมัติตามรุ่น (เดิม)
//   เก็บที่ ui_config key BOX_TYPES_KEY (ทั้งบริษัทใช้ชุดเดียว) · บันทึกผ่าน /api/inventory/layout save_box_types (audit)
// ============================================================

export type WhBoxType = { id: string; th: string; en?: string | null; color: string; match: string[] };
export const BOX_TYPES_KEY = "wh3d_box_types";
export const BOX_TYPES_MAX = 30;

type Line = { code?: string | null; name?: string | null; parent_code?: string | null };
const HEX = /^#[0-9a-f]{6}$/i;
const txt = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");

/** รับค่าจากผู้ใช้/ฐานข้อมูล → รายการที่ใช้ได้ (ตัดชื่อว่าง/สีผิด · คำจับคู่ไม่ซ้ำ สูงสุด 12 คำ) */
export function cleanBoxTypes(v: unknown): WhBoxType[] {
  if (!Array.isArray(v)) return [];
  const out: WhBoxType[] = [];
  const ids = new Set<string>();
  for (const x of v.slice(0, BOX_TYPES_MAX)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const th = txt(o.th, 40), color = txt(o.color, 7);
    if (!th || !HEX.test(color)) continue;
    let id = txt(o.id, 40) || `t${out.length + 1}`;
    while (ids.has(id)) id = `${id}x`;
    ids.add(id);
    const match = [...new Set((Array.isArray(o.match) ? o.match : []).map((m) => txt(m, 30)).filter(Boolean))].slice(0, 12);
    out.push({ id, th, en: txt(o.en, 40) || null, color: color.toUpperCase(), match });
  }
  return out;
}

/** ประเภทของกล่อง: ดูของรายการแรก · คำจับคู่ = ขึ้นต้นรหัส/รหัสรุ่น (ไม่สนตัวพิมพ์) หรือ มีอยู่ในชื่อ */
export function boxTypeOf(contents: Line[] | null | undefined, types: WhBoxType[] | null | undefined): WhBoxType | null {
  const first = contents?.[0];
  if (!first || !types?.length) return null;
  const codes = [first.code, first.parent_code].map((c) => String(c ?? "").toUpperCase()).filter(Boolean);
  const name = String(first.name ?? "").toLowerCase();
  for (const t of types) {
    for (const m of t.match) {
      const k = m.trim();
      if (!k) continue;
      if (codes.some((c) => c.startsWith(k.toUpperCase())) || name.includes(k.toLowerCase())) return t;
    }
  }
  return null;
}

// ชุดที่ใช้อยู่ตอนนี้ (หน้าผัง/ป้ายกล่องตั้งให้ตอนโหลดผัง) — boxColor ทุกจุดอ่านชุดเดียวกัน สีในภาพ 3D กับในรายการจึงตรงกัน
let ACTIVE: WhBoxType[] = [];
export const setActiveBoxTypes = (t: WhBoxType[] | null | undefined) => { ACTIVE = t ?? []; };
export const activeBoxTypes = () => ACTIVE;
