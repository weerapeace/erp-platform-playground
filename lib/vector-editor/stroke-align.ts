/**
 * Vector Editor — ตำแหน่งเส้น (Align Stroke แบบ Illustrator) · 2026-12-10
 *   ด้านนอก · กึ่งกลาง (ค่าเริ่มต้น = ไม่มีค่า → ไฟล์เดิมเหมือนเดิม) · ด้านใน
 *   เก็บใน attribute data-stroke-align ของชิ้น (ติดไปกับไฟล์ .svg ที่บันทึก เปิดใหม่ได้ค่าเดิม)
 *   วาด = เส้นหนา 2 เท่า + ตัดด้วยรูปทรงเอง (ใน) / ตัดด้วยด้านนอกของรูปทรง (นอก)
 *   เส้นปลายเปิดใช้ได้แค่กึ่งกลาง (กติกาเดียวกับ Illustrator)
 * ใช้ที่: lib/vector-editor/scene.ts (วาด/กรอบ) · export.ts (ส่งออก SVG/PDF/PNG) · use-style-actions · prop-sections
 */
export type StrokeAlign = "center" | "inside" | "outside";
export const STROKE_ALIGN_ATTR = "data-stroke-align";
export const STROKE_ALIGNS: { key: StrokeAlign; label: string; icon: string; hint: string }[] = [
  { key: "outside", label: "ด้านนอก", icon: "stroke-outside", hint: "เส้นอยู่นอกขอบรูปทรงทั้งหมด — ขนาดรวมโตขึ้นเท่าความหนาเส้น" },
  { key: "center", label: "กึ่งกลาง", icon: "stroke-center", hint: "เส้นคร่อมขอบรูปทรง ครึ่งในครึ่งนอก (ค่าเริ่มต้น)" },
  { key: "inside", label: "ด้านใน", icon: "stroke-inside", hint: "เส้นอยู่ในขอบรูปทรงทั้งหมด — ขนาดรวมเท่ารูปทรงเดิม" },
];

export function parseStrokeAlign(v: string | null | undefined): StrokeAlign {
  return v === "inside" || v === "outside" ? v : "center";
}

/** เส้นปิดทุกท่อน (ทุกท่อนจบด้วย Z) — ใช้ตัดสินว่าใช้ด้านใน/นอกได้ไหม */
export function isClosedD(d: string | null | undefined): boolean {
  if (!d) return false;
  const subs = d.trim().split(/(?=[Mm])/).map((s) => s.trim()).filter((s) => /[LlHhVvCcSsQqTtAa\d]/.test(s.slice(1)));
  return subs.length > 0 && subs.every((s) => /[Zz]\s*$/.test(s));
}

/** ค่าที่ใช้จริง: เส้นเปิด = กึ่งกลางเสมอ */
export function effectiveAlign(align: StrokeAlign, closed: boolean): StrokeAlign {
  return closed ? align : "center";
}

/** ระยะที่เส้นยื่นออกนอกรูปทรง (ใช้คิดกรอบเลือก/ขนาด) · w = ความหนาเส้นจริง */
export function strokeOutset(w: number, align: StrokeAlign): number {
  return align === "outside" ? w : align === "inside" ? 0 : w / 2;
}

/** รูปทรงคลิป "ด้านนอก" = สี่เหลี่ยมใหญ่มาก + รูปทรงเอง (evenodd) */
export const OUTSIDE_RECT_D = "M-1000000 -1000000H1000000V1000000H-1000000Z";
