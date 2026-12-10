/**
 * Vector Editor — ต่อเครื่องมือโรงงาน (เส้นเย็บ/เผื่อขอบ/บาก/เจาะ) และแปลงรูปเป็นเส้น เข้าผ้าใบ (P1 · T2 · 2026-12-10) · pure เทสต์ได้
 *   เครื่องมือโรงงาน: lib/vector-editor/leather.ts (FACTORY_TOOL_ACTIONS · หน่วยมม.) → แปลงเป็นรูปทรงบนผ้าใบ (หน่วยเอกสาร)
 *     สีเส้น = สีงานในโปรไฟล์เครื่องตัด (DEFAULT_CUT_PROFILE) → ส่งออก DXF/PDF เครื่องตัดแยกเลเยอร์ถูกเองผ่าน jobOfColor
 *   แปลงรูปในที่: lib/vector-editor/trace-color.ts traceRaster (หน่วย = พิกเซลรูป) → วางทับรูปเดิมตรงตำแหน่ง (imageFitMatrix)
 */
import { DEFAULT_CUT_PROFILE, type CutItem, type CutProfile } from "./cut-export";
import { mul, type Mat } from "./geometry";
import { flatten, type SubPath } from "./path-model";
import type { Pt } from "./leather";

/** เส้นของชิ้น (พิกัดชิ้น + เมทริกซ์ไปเอกสาร) → เส้นขอบหน่วยมม. */
export function outlinesMm(subs: SubPath[], m: Mat, mmPerUnit: number): { pts: Pt[]; closed: boolean }[] {
  const mm = mul([mmPerUnit, 0, 0, mmPerUnit, 0, 0], m);
  return subs.filter((s) => s.nodes.length >= 2).map((s) => {
    const pts = flatten(s, mm, 12) as Pt[];
    // flatten ของเส้นปิดใส่จุดแรกซ้ำท้าย → ตัดออก (ตัวเครื่องมือโรงงานปิดเอง)
    if (s.closed && pts.length > 2) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6) pts.pop(); }
    return { pts, closed: s.closed };
  });
}

export type CanvasShape = { tag: "path" | "circle" | "text"; attrs: Record<string, string>; text?: string; color: string };
const r4 = (n: number) => String(Math.round(n * 10000) / 10000);

/** ชิ้นงานโรงงาน (มม.) → รูปทรงบนผ้าใบ (หน่วยเอกสาร) · เส้นบาง 0.25 มม. · ไม่มีพื้น · สีตามงาน */
export function cutItemsToShapes(items: CutItem[], mmPerUnit: number, profile: CutProfile = DEFAULT_CUT_PROFILE): CanvasShape[] {
  const u = (v: number) => v / mmPerUnit;
  const sw = r4(u(0.25));
  return items.map((it): CanvasShape => {
    const color = profile.layers[it.job]?.color ?? "#ff0000";
    if ("circle" in it) return { tag: "circle", color, attrs: { cx: r4(u(it.circle.c[0])), cy: r4(u(it.circle.c[1])), r: r4(u(it.circle.r)), fill: "none", stroke: color, "stroke-width": sw } };
    if ("text" in it) return { tag: "text", color, text: it.text.s, attrs: { x: r4(u(it.text.at[0])), y: r4(u(it.text.at[1])), "font-size": r4(u(it.text.h)), fill: color, "font-family": "'Sarabun'" } };
    const d = it.pts.map((p, i) => `${i ? "L" : "M"}${r4(u(p[0]))} ${r4(u(p[1]))}`).join("") + (it.closed ? "Z" : "");
    return { tag: "path", color, attrs: { d, fill: "none", stroke: color, "stroke-width": sw } };
  });
}

/** รูปทรง → path d ต่อสี (พรีวิวจาง ๆ บนผ้าใบก่อนกดใช้ · ข้อความไม่โชว์) */
export function previewOf(shapes: CanvasShape[]): { color: string; d: string }[] {
  const by = new Map<string, string>();
  for (const s of shapes) {
    let d = "";
    if (s.tag === "path") d = s.attrs.d;
    else if (s.tag === "circle") { const cx = +s.attrs.cx, cy = +s.attrs.cy, r = +s.attrs.r; d = `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`; }
    if (d) by.set(s.color, (by.get(s.color) ?? "") + d);
  }
  return [...by.entries()].map(([color, d]) => ({ color, d }));
}

/**
 * พิกัดพิกเซลของรูป → พิกัดของ <image> (ก่อน transform ของมันเอง) ตาม x/y/width/height + preserveAspectRatio
 *   รองรับ none และ xMin/xMid/xMax + YMin/YMid/YMax แบบ meet (ค่าเริ่มต้น SVG = xMidYMid meet) · slice ถือเป็น meet
 */
export function imageFitMatrix(x: number, y: number, w: number, h: number, nw: number, nh: number, par: string | null): Mat {
  const p = (par ?? "xMidYMid meet").trim();
  if (p.startsWith("none") || !nw || !nh) return [w / (nw || 1), 0, 0, h / (nh || 1), x, y];
  const s = Math.min(w / nw, h / nh);
  const ax = /xMin/.test(p) ? 0 : /xMax/.test(p) ? 1 : 0.5, ay = /YMin/.test(p) ? 0 : /YMax/.test(p) ? 1 : 0.5;
  return [s, 0, 0, s, x + (w - nw * s) * ax, y + (h - nh * s) * ay];
}
