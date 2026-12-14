/**
 * จัดแนว / เว้นระยะเท่ากัน — คณิตล้วนของกลาง (ย้ายมาจาก lib/vector-editor/scene-edit 2026-12-14 · ตัวออกแบบการ์ดใช้ร่วม)
 *   กรอบ = [ซ้าย, บน, ขวา, ล่าง] หน่วยอะไรก็ได้ · คืน "ระยะที่ต้องเลื่อน" ของแต่ละกรอบ (ผู้เรียกเอาไปบวกเอง + ลงประวัติย้อน)
 *   เทสต์: lib/__tests__/vector-editor-core.test.ts · lib/__tests__/align-boxes.test.ts
 */
export type AlignBox = [number, number, number, number];
export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

/** ระยะที่ต้องเลื่อนแต่ละกรอบให้ชิดกับกรอบอ้างอิง */
export function alignOffsets(boxes: AlignBox[], mode: AlignMode, ref: AlignBox): [number, number][] {
  return boxes.map((b) => {
    switch (mode) {
      case "left": return [ref[0] - b[0], 0];
      case "right": return [ref[2] - b[2], 0];
      case "hcenter": return [(ref[0] + ref[2]) / 2 - (b[0] + b[2]) / 2, 0];
      case "top": return [0, ref[1] - b[1]];
      case "bottom": return [0, ref[3] - b[3]];
      default: return [0, (ref[1] + ref[3]) / 2 - (b[1] + b[3]) / 2];
    }
  });
}
/** กระจายระยะห่างเท่ากัน (ช่องว่างระหว่างกรอบ) · ตัวซ้ายสุด/ขวาสุดอยู่ที่เดิม · gap ระบุ = ใช้ระยะนั้น */
export function distributeOffsets(boxes: AlignBox[], axis: "h" | "v", gap?: number): [number, number][] {
  const out: [number, number][] = boxes.map(() => [0, 0]);
  if (boxes.length < 2 || (boxes.length < 3 && gap == null)) return out;
  const lo = axis === "h" ? 0 : 1, hi = axis === "h" ? 2 : 3;
  const order = boxes.map((b, i) => i).sort((a, b) => boxes[a][lo] - boxes[b][lo]);
  const total = order.reduce((s, i) => s + (boxes[i][hi] - boxes[i][lo]), 0);
  const first = boxes[order[0]], last = boxes[order[order.length - 1]];
  const g = gap ?? (last[hi] - first[lo] - total) / (order.length - 1);
  let cur = first[lo];
  for (const i of order) {
    const d = cur - boxes[i][lo];
    out[i] = axis === "h" ? [d, 0] : [0, d];
    cur += boxes[i][hi] - boxes[i][lo] + g;
  }
  return out;
}
/** กรอบที่ล้อมทุกกรอบ */
export function boundsOf(boxes: AlignBox[]): AlignBox {
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}
/**
 * สั่งเดียวจบ: จัดแนว (6 แบบ) หรือ เว้นเท่ากัน ("dist-h" / "dist-v")
 *   ref = กรอบอ้างอิงของการจัดแนว (ไม่ส่ง = กรอบล้อมกลุ่มที่เลือก) · คืนระยะเลื่อนเรียงตาม boxes
 */
export function alignBoxes(boxes: AlignBox[], mode: AlignMode | "dist-h" | "dist-v", ref?: AlignBox): [number, number][] {
  if (!boxes.length) return [];
  if (mode === "dist-h") return distributeOffsets(boxes, "h");
  if (mode === "dist-v") return distributeOffsets(boxes, "v");
  return alignOffsets(boxes, mode, ref ?? boundsOf(boxes));
}
