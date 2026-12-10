/**
 * Vector Editor — สีและลักษณะของชิ้นงาน (เซสชัน 3b · สเปก 5 สีและเส้น · 5A Appearance · 20.4 · 21.6 Opacity)
 *   เขียนเป็น inline style (ชนะ class/attribute ในไฟล์ลูกค้าเสมอ) · คืนค่า style เดิมไว้ย้อน
 *   ใช้กับทุกชิ้นปลายทาง (path/รูปทรง/ข้อความ/tspan) ใต้ชิ้นที่เลือก — แบบ Illustrator ที่เปลี่ยนสีทั้งกลุ่มได้
 *   แทนสีทั้งไฟล์ (Replace color) อ่าน "สีที่เห็นจริง" (resolvedStyle) ไม่ใช่แค่ attribute — ไฟล์ที่ใช้ class ก็เปลี่ยนได้
 * ใช้ที่: components/vector-editor/use-style-actions.ts · prop-sections.tsx
 */
import { normColor } from "@/lib/svg-recolor";
import { matScale } from "./geometry";
import type { VectorScene } from "./scene";

const DRAW = "path,rect,circle,ellipse,line,polyline,polygon,text,tspan";
const DRAW_TAGS = new Set(DRAW.split(","));
const NON_DRAW_ANCESTOR = "defs,clipPath,clippath,mask,pattern,symbol,marker";

/** แยก style="a:b;c:d" ↔ ออบเจกต์ (คงลำดับ) */
export function parseStyle(s: string | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (s ?? "").split(";")) { const i = part.indexOf(":"); if (i > 0) out[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim(); }
  return out;
}
export function styleString(o: Record<string, string>): string {
  return Object.entries(o).map(([k, v]) => `${k}:${v}`).join(";");
}
/** ใส่/ลบค่าใน style (null = ลบ) · คืน style เดิม */
export function setStyleProps(el: Element, props: Record<string, string | null>): string | null {
  const prev = el.getAttribute("style");
  const o = parseStyle(prev);
  for (const [k, v] of Object.entries(props)) { if (v == null) delete o[k]; else o[k] = v; }
  const next = styleString(o);
  if (next) el.setAttribute("style", next); else el.removeAttribute("style");
  return prev;
}
export const restoreStyle = (el: Element, v: string | null) => { if (v == null) el.removeAttribute("style"); else el.setAttribute("style", v); };

const inNonDraw = (el: Element) => !!el.parentElement?.closest(NON_DRAW_ANCESTOR);
/** ชิ้นปลายทางที่วาดจริงใต้ชิ้นที่เลือก */
export function drawLeaves(scene: VectorScene, vids: string[]): Element[] {
  const out: Element[] = [];
  const seen = new Set<Element>();
  for (const v of vids) {
    const el = scene.node(v)?.el;
    if (!el || el === scene.svg && vids.length > 1) continue;
    const list = DRAW_TAGS.has((el.localName || el.nodeName).toLowerCase()) ? [el, ...Array.from(el.querySelectorAll("tspan"))] : Array.from(el.querySelectorAll(DRAW));
    for (const e of list) if (!seen.has(e) && !inNonDraw(e)) { seen.add(e); out.push(e); }
  }
  return out;
}

/** ความหนาเส้น (มม.) → หน่วยของ element นั้น (หาร scale สะสม) */
export function strokeUnits(scene: VectorScene, el: Element, mm: number): number {
  return mm / scene.mmPerUnit / Math.max(matScale(scene.ctm(el)), 1e-9);
}
/** ความหนาเส้นของ element เป็นมม. */
export function strokeMm(scene: VectorScene, el: Element, sw: number): number {
  return sw * scene.mmPerUnit * matScale(scene.ctm(el));
}

export type Look = { fill: string | null; stroke: string | null; strokeMm: number; opacity: number; fillOpacity: number; strokeOpacity: number; dashed: boolean; round: boolean };
/** ลักษณะของชิ้นแรก (ไว้โชว์ในแผง/ดูดสี) */
export function readLook(scene: VectorScene, el: Element): Look {
  const st = scene.resolvedStyle(el);
  const paint = (v: string | undefined) => (!v || v === "none" ? null : v === "currentColor" ? normColor(st.color) : normColor(v) ?? (v.startsWith("url(") ? "ไล่สี" : null));
  const sw = parseFloat(st["stroke-width"] ?? "1");
  const dash = (st["stroke-dasharray"] ?? "none").trim();
  return {
    fill: paint(st.fill), stroke: paint(st.stroke),
    strokeMm: Number.isFinite(sw) ? strokeMm(scene, el, sw) : 0,
    opacity: Number.isFinite(parseFloat(st.opacity)) ? parseFloat(st.opacity) : 1,
    fillOpacity: Number.isFinite(parseFloat(st["fill-opacity"])) ? parseFloat(st["fill-opacity"]) : 1,
    strokeOpacity: Number.isFinite(parseFloat(st["stroke-opacity"])) ? parseFloat(st["stroke-opacity"]) : 1,
    dashed: dash !== "none" && dash !== "" && dash !== "0",
    round: st["stroke-linecap"] === "round",
  };
}

/** สีทั้งไฟล์ (สีที่เห็นจริง · พื้น+เส้น) เรียงจากใช้มากสุด */
export function docColors(scene: VectorScene): { color: string; count: number }[] {
  const m = new Map<string, number>();
  for (const it of scene.items) {
    if (it.hidden) continue;
    for (const p of [it.fill, it.stroke]) if (p && p.kind === "color") { const c = normColor(p.v); if (c) m.set(c, (m.get(c) ?? 0) + 1); }
  }
  return [...m.entries()].map(([color, count]) => ({ color, count })).sort((a, b) => b.count - a.count);
}

/** แทนสีทั้งไฟล์ (หรือเฉพาะในชิ้นที่เลือก) · คืนรายการ [element, style เดิม] ไว้ย้อน */
export function replaceColor(scene: VectorScene, from: string, to: string | null, within?: string[]): [Element, string | null][] {
  const src = normColor(from);
  if (!src) return [];
  const els = within?.length ? drawLeaves(scene, within) : Array.from(scene.svg.querySelectorAll(DRAW)).filter((e) => !inNonDraw(e));
  const undo: [Element, string | null][] = [];
  for (const el of els) {
    const st = scene.resolvedStyle(el);
    const props: Record<string, string | null> = {};
    if (normColor(st.fill === "currentColor" ? st.color : st.fill) === src) props.fill = to ?? "none";
    if (normColor(st.stroke === "currentColor" ? st.color : st.stroke) === src) props.stroke = to ?? "none";
    if (Object.keys(props).length) undo.push([el, setStyleProps(el, props)]);
  }
  return undo;
}
