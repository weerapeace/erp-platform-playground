/**
 * Vector Editor — วัดงานทั้งหน้า/ชิ้นที่เลือก (เซสชัน 7 · สเปก 6): ความยาวเส้นรวม (มม.) · พื้นที่ที่ระบาย (ตร.ซม.) · จำนวนชิ้นที่วัด
 *   ใช้คิดค่าเลเซอร์/ตัด (ความยาวเส้น) และค่าหมึก/วัสดุ (พื้นที่) · รูปทรง/ข้อความที่ยังเป็นตัวอักษรไม่นับ (ต้องแปลงเป็นเส้นก่อน)
 * ใช้ที่: components/vector-editor/prop-sections.tsx (หมวด "วัดงาน")
 */
import type { VectorScene } from "./scene";
import { shapeToPath } from "./geometry";
import { parsePath, pathArea, pathLength } from "./path-model";
import { drawLeaves } from "./scene-style";

export type MeasureResult = { lengthMm: number; areaMm2: number; shapes: number; texts: number };
const tag = (el: Element) => (el.localName || el.nodeName).toLowerCase();

export function measureScene(scene: VectorScene, vids: string[]): MeasureResult {
  const els = drawLeaves(scene, vids.length ? vids : [scene.root.vid]);
  const mm = scene.mmPerUnit;
  let len = 0, area = 0, shapes = 0, texts = 0;
  for (const el of els) {
    const t = tag(el);
    if (t === "text" || t === "tspan") { if (t === "text") texts++; continue; }
    const d = t === "path" ? el.getAttribute("d") : shapeToPath(t, (k) => el.getAttribute(k));
    if (!d) continue;
    const st = scene.resolvedStyle(el);
    if (st.display === "none" || st.visibility === "hidden") continue;
    const subs = parsePath(d), m = scene.ctm(el);
    shapes++;
    len += pathLength(subs, m); // นับทุกขอบ (เลเซอร์/ตัดวิ่งตามขอบรูปทรงแม้ไม่มีเส้นขอบ)
    if (st.fill && st.fill !== "none") area += pathArea(subs, m);
  }
  return { lengthMm: len * mm, areaMm2: area * mm * mm, shapes, texts };
}
