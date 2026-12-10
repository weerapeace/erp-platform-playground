/**
 * สีที่ใช้วาดชิ้นถัดไป (แบบ Illustrator: ไม่เลือกอะไร → ใช้หลอดดูดสี/ช่องสี = ตั้งสีสำหรับชิ้นที่จะวาดต่อ) · 2026-12-10
 *   ใช้ที่: สี่เหลี่ยม/วงรี/เส้น (makeShape) · ปากกา (addPath) · ข้อความใหม่ · แผงสีตอนไม่ได้เลือกอะไร
 */
export type DrawLook = { fill: string | null; stroke: string | null; strokeMm: number; /** จำนวนเหลี่ยมของเครื่องมือรูปหลายเหลี่ยม (ค่าเริ่ม 6) */ sides?: number };
export const DEFAULT_DRAW_LOOK: DrawLook = { fill: null, stroke: "#1C1C1B", strokeMm: 0.3 };

/** ใส่สีวาดให้ชิ้นใหม่ · unitsPerMm = หน่วยของชิ้นนั้นต่อ 1 มม. (หารสเกลสะสมแล้ว) */
export function applyDrawLook(el: { setAttribute(n: string, v: string): void }, look: DrawLook, unitsPerMm: number): void {
  el.setAttribute("fill", look.fill ?? "none");
  el.setAttribute("stroke", look.stroke ?? "none");
  el.setAttribute("stroke-width", String(Math.round(Math.max(0, look.strokeMm) * unitsPerMm * 1000) / 1000));
}
