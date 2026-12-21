/**
 * 📦 Box Studio — สเกลทั้งกล่องตามสัดส่วน (เจ้าของเลือก 2026-12-21: "ทุกขนาดหลัก + ส่วนย่อยตามกัน")
 *   ใช้ได้กับทุกแบบในคลัง (อ่านแค่ doc.parameters / options / artwork — ไม่ผูกกับแบบไหน)
 *   สเกล: ขนาดหลัก (W D H F L …) + ส่วนย่อย (ปีกกาว ลิ้นเสียบ ร่อง ราง หน้าต่าง ฝา …) + ตำแหน่งแผ่นกั้น + ลายบนกล่อง
 *   ไม่สเกล: ความหนาวัสดุ · ค่าเผื่อ/ระยะหลวม · ความหนาแผ่นกั้น · จำนวน (ช่อง/ชั้น/ใบ) · ขอบเผื่อตัดตก/ระยะปลอดภัยของลาย
 *   ปัดเป็น มม. เต็ม (ค่าเล็กกว่า 10 มม. ปัด 0.5) กันเศษทศนิยมในไฟล์ผลิต
 *   ค่า "ระยะก้นร่องที่วัดจริง" ล้างทิ้ง (วัดจากกล่องขนาดเดิม ใช้กับขนาดใหม่ไม่ได้)
 */
import { computeSlots, nearestFreeSlot, type BoxDoc } from "@/lib/box-studio";

/** ช่องที่ไม่สเกล (ค่าของวัสดุ · ค่าเผื่อ · ระยะหลวม · จำนวน · มุม) */
export const SCALE_FIXED = new Set<string>([
  "t", "minWeb", "r", "bridge", "notch",
  "strapW", "strapH", "slotExtra", "clearance", "dividerT", "lidClear", "slideClear", "filmOverlap", "clear", "slot",
  "cols", "rows", "facets", "sides", "angle",
  "allowA", "allowB", "allowBLeg", "allowC", "allowCFlat",
]);
const FIXED_RE = /(allow|clear|extra|count|angle|deg|pct|ratio|^n[A-Z])/i;

/** ช่องนี้สเกลตามไหม */
export const isScalable = (key: string) => !SCALE_FIXED.has(key) && !FIXED_RE.test(key);

/** ปัดค่าหลังสเกล: ≥ 10 มม. = มม. เต็ม · เล็กกว่านั้น = ทีละ 0.5 */
export const roundScaled = (v: number) => (Math.abs(v) >= 10 ? Math.round(v) : Math.round(v * 2) / 2);
const r1 = (v: number) => Math.round(v * 10) / 10;

/** แผ่นกั้นทรงลาดต้องอยู่บนร่อง — หลังสเกล (ระยะร่องปัดแล้ว) ย้ายไปร่องว่างที่ใกล้สุด ไม่ซ้ำกัน */
function snapToSlots(p: BoxDoc["parameters"], targets: number[]): number[] {
  if (!targets.length) return [];
  let slots: number[] = [];
  try { slots = computeSlots(p).centersFromFront; } catch { return targets.map(r1); }
  if (!slots.length) return targets.map(r1);
  const taken: number[] = [];
  for (const x of targets) { const s = nearestFreeSlot(x, slots, taken); if (s != null) taken.push(s); }
  return taken.sort((a, b) => a - b);
}

/** สเกลทั้งกล่องด้วยอัตรา ratio (1.1 = ใหญ่ขึ้น 10%) — คืน doc ใหม่ ไม่แก้ของเดิม */
export function scaleDoc(doc: BoxDoc, ratio: number): BoxDoc {
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio === 1) return doc;
  const params: Record<string, number> = { ...(doc.parameters as unknown as Record<string, number>) };
  for (const [k, v] of Object.entries(params)) {
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || !isScalable(k)) continue;
    params[k] = roundScaled(v * ratio);
  }
  const o = doc.options;
  const options = {
    ...o,
    dividerPositionsFromFront: snapToSlots(params as unknown as BoxDoc["parameters"], o.dividerPositionsFromFront.map((x) => x * ratio)),
    gridX: o.gridX.map((x) => r1(x * ratio)),
    gridZ: o.gridZ.map((x) => r1(x * ratio)),
    measuredSlotSpan: null,
  };
  const out: BoxDoc = { ...doc, parameters: params as unknown as BoxDoc["parameters"], options };
  if (doc.artwork) {
    const panels = Object.fromEntries(Object.entries(doc.artwork.panels).map(([k, pa]) => [k, {
      ...pa, items: pa.items.map((it) => ({ ...it, x: r1(it.x * ratio), y: r1(it.y * ratio), w: Math.max(0.5, r1(it.w * ratio)), h: Math.max(0.5, r1(it.h * ratio)) })),
    }]));
    out.artwork = { ...doc.artwork, panels };
  }
  return out;
}

/**
 * ล็อกสัดส่วน: ผู้ใช้ตั้งช่อง key เป็น value (มม. แนวกึ่งกลางรอยพับ) → สเกลทั้งกล่องจาก base ด้วยอัตราเดียวกัน
 *   ส่ง base = กล่องตอนเริ่มปรับ (ไม่ใช่ค่าที่ปรับไปแล้วทีละขั้น) กันค่าเล็ก ๆ ปัดแล้วไม่ขยับ/คลาดสะสม
 *   ช่องที่ไม่สเกล (ความหนา ฯลฯ) หรือค่าเดิมเป็น 0 → ตั้งแค่ช่องนั้น
 */
export function scaleDocTo(base: BoxDoc, key: string, value: number): BoxDoc {
  const p = base.parameters as unknown as Record<string, number>;
  const old = p[key];
  const set = (d: BoxDoc): BoxDoc => ({ ...d, parameters: { ...d.parameters, [key]: value } as BoxDoc["parameters"] });
  if (!isScalable(key) || !Number.isFinite(value) || value <= 0 || !Number.isFinite(old) || old <= 0) return set(base);
  return set(scaleDoc(base, value / old));
}
