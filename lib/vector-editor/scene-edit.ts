/**
 * Vector Editor — แก้ชิ้นงานในฉาก (เซสชัน 3a · สเปก 5 จัดการชิ้นงาน/โคลน · 5A รูปทรง/Transform/Group · 20.1 Align/Distribute · 20.2)
 *   ทุกฟังก์ชันแก้ DOM ของ SVG (ตัวจริง) + ต้นไม้ของฉาก แล้วคืน "วิธีย้อน" ให้ CommandHistory เก็บ — ผู้เรียกต้อง scene.rebuild() เอง
 *   คณิตล้วน (จัดชิด/กระจาย/เมทริกซ์ย่อขยายหมุน) แยกเป็นฟังก์ชันไม่แตะ DOM — เทสต์ได้ใน lib/__tests__/vector-editor-core.test.ts
 * ใช้ที่: app/design/vector/[id]/editor-view.tsx
 */
import { inv, isIdent, matScale, matToString, mul, parseTransform, type Box, type Mat } from "./geometry";
import type { SceneNode, VectorScene } from "./scene";
import type { CutItem, CutProfile } from "./cut-export";

const SVGNS = "http://www.w3.org/2000/svg";
let seq = 0;
/** รหัสชิ้นใหม่ (ไม่ชนกับ v<หน้า>-<ลำดับ> ของตัวนำเข้า) */
export const newVid = () => `ve${Date.now().toString(36)}${(++seq).toString(36)}`;

// ───────────── คณิตล้วน ─────────────
export const translateM = (dx: number, dy: number): Mat => [1, 0, 0, 1, dx, dy];
/** ย่อขยายรอบจุด (ox, oy) */
export const scaleAt = (sx: number, sy: number, ox: number, oy: number): Mat => [sx, 0, 0, sy, ox - sx * ox, oy - sy * oy];
/** หมุนรอบจุด (องศา · บวก = ทวนเข็มแบบ Illustrator บนจอที่แกน y ชี้ลง) */
export function rotateAt(deg: number, ox: number, oy: number): Mat {
  const r = (-deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [c, s, -s, c, ox - c * ox + s * oy, oy - s * ox - c * oy];
}
/** มุมหมุนปัจจุบันของเมทริกซ์ (องศา · บวก = ทวนเข็ม) */
export const rotationOf = (m: Mat) => { const d = (-Math.atan2(m[1], m[0]) * 180) / Math.PI; return Math.abs(d) < 1e-9 ? 0 : d; };

export type AlignMode = "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";
/** ระยะที่ต้องเลื่อนแต่ละกรอบให้ชิดกับกรอบอ้างอิง */
export function alignOffsets(boxes: Box[], mode: AlignMode, ref: Box): [number, number][] {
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
/** กระจายระยะห่างเท่ากัน (ช่องว่างระหว่างกรอบ) · ตัวซ้ายสุด/ขวาสุดอยู่ที่เดิม · gap ระบุ = ใช้ระยะนั้น (หน่วยเอกสาร) */
export function distributeOffsets(boxes: Box[], axis: "h" | "v", gap?: number): [number, number][] {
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

// ───────────── แก้ DOM ─────────────
const setXf = (el: Element, m: Mat) => { if (isIdent(m)) el.removeAttribute("transform"); else el.setAttribute("transform", matToString(m)); };
export const setTransformAttr = (el: Element, v: string | null) => { if (v == null) el.removeAttribute("transform"); else el.setAttribute("transform", v); };

/** ใส่เมทริกซ์ในพิกัดเอกสารให้ชิ้น · คืนค่า transform เดิม (undefined = แก้ไม่ได้) */
export function applyDocMatrix(scene: VectorScene, vid: string, M: Mat): string | null | undefined {
  const n = scene.node(vid);
  if (!n?.el || n.el === scene.svg) return undefined;
  const prev = n.el.getAttribute("transform");
  const P = scene.ctm(n.el.parentElement);
  setXf(n.el, mul(mul(mul(inv(P), M), P), parseTransform(prev)));
  return prev;
}

/** เมทริกซ์รวมของชิ้น (พิกัดเอกสาร) — ใช้อ่านมุมหมุน */
export function docMatrixOf(scene: VectorScene, vid: string): Mat | null {
  const n = scene.node(vid);
  return n?.el ? scene.ctm(n.el) : null;
}

const register = (scene: VectorScene, n: SceneNode) => { scene.nodes.set(n.vid, n); n.children.forEach((c) => register(scene, c)); };
const setDepth = (n: SceneNode, d: number) => { n.depth = d; n.children.forEach((c) => setDepth(c, d + 1)); };

export type Pos = NonNullable<ReturnType<VectorScene["positionOf"]>>;
/** เอาชิ้นออกจากฉาก (เก็บ element ไว้ — ย้อนด้วย scene.restorePosition) */
export function detach(scene: VectorScene, vid: string): Pos | null {
  const n = scene.node(vid);
  const pos = scene.positionOf(vid);
  if (!n?.el || !pos || !n.parent) return null;
  n.el.remove();
  n.parent.children.splice(n.parent.children.indexOf(n), 1);
  n.parent = null;
  return pos;
}

/** ใส่ชิ้น (ที่สร้าง/ก๊อปไว้) เข้าไปในแม่ · ref = element ที่จะวางทับก่อนหน้า (null = บนสุด) */
export function attach(scene: VectorScene, n: SceneNode, parent: SceneNode, ref: Element | null): void {
  const dp = parent.el ?? scene.svg;
  dp.insertBefore(n.el!, ref && ref.parentElement === dp ? ref : null);
  // ต้นไม้เรียงตาม DOM
  const idx = ref ? parent.children.findIndex((c) => c.el === ref) : -1;
  parent.children.splice(idx < 0 ? parent.children.length : idx, 0, n);
  n.parent = parent;
  setDepth(n, parent.depth + 1);
  register(scene, n);
}

/** ก๊อปชิ้น (ทั้งลูก) — รหัสใหม่ทั้งหมด · ยังไม่ใส่เข้าฉาก */
export function cloneNode(scene: VectorScene, vid: string): SceneNode | null {
  const n = scene.node(vid);
  if (!n?.el || n.el === scene.svg) return null;
  const el = n.el.cloneNode(true) as Element;
  const map = new Map<string, string>(), byVid = new Map<string, Element>();
  for (const e of [el, ...Array.from(el.querySelectorAll("[data-vid]"))]) {
    const ov = e.getAttribute("data-vid");
    if (!ov) continue;
    const nv = newVid(); map.set(ov, nv); byVid.set(nv, e); e.setAttribute("data-vid", nv);
  }
  const copy = (s: SceneNode, parent: SceneNode | null): SceneNode => {
    const nv = map.get(s.vid) ?? newVid();
    const c: SceneNode = { ...s, vid: nv, parent, children: [], el: byVid.get(nv) ?? null, start: 0, end: 0 };
    c.children = s.children.map((ch) => copy(ch, c));
    return c;
  };
  return copy(n, null);
}

/** ชิ้นที่วาดทับบนสุด (ท้ายสุดในการวาด) */
export function topmost(scene: VectorScene, vids: string[]): SceneNode | null {
  let best: SceneNode | null = null;
  for (const v of vids) { const n = scene.node(v); if (n && (!best || n.end > best.end || (n.end === best.end && n.start >= best.start))) best = n; }
  return best;
}

/** เรียงตามลำดับวาด (ล่าง → บน) */
export const paintOrder = (scene: VectorScene, vids: string[]) =>
  vids.map((v) => scene.node(v)).filter((n): n is SceneNode => !!n?.el).sort((a, b) => a.start - b.start || a.end - b.end);

/** เลเยอร์/กลุ่มที่จะใส่ชิ้นใหม่: กลุ่มที่เข้าไปแก้ → เลเยอร์ของชิ้นที่เลือก → เลเยอร์บนสุด → ราก */
export function insertTarget(scene: VectorScene, selection: string[], isolate: string | null): SceneNode {
  const iso = scene.node(isolate);
  if (iso?.el) return iso;
  for (let n = scene.node(selection[0]); n; n = n.parent) if (n.type === "layer" && n.el) return n;
  const layers = scene.root.children.filter((c) => c.type === "layer" && c.el && !c.effLocked && !c.effHidden);
  return layers[layers.length - 1] ?? scene.root;
}

/** สร้างรูปทรงใหม่ (พิกัดเอกสาร) · เส้นขอบดำ 0.3 มม. ไม่มีพื้น — ยังไม่ใส่เข้าฉาก */
export function makeShape(scene: VectorScene, parent: SceneNode, shape: "rect" | "ellipse" | "line", a: { x: number; y: number }, b: { x: number; y: number }, name: string): SceneNode {
  const el = scene.doc.createElementNS(SVGNS, shape);
  const P = scene.ctm(parent.el === scene.svg ? null : parent.el);
  const local = inv(P);
  if (!isIdent(local)) el.setAttribute("transform", matToString(local));
  const r = (v: number) => String(Math.round(v * 1000) / 1000);
  if (shape === "line") { el.setAttribute("x1", r(a.x)); el.setAttribute("y1", r(a.y)); el.setAttribute("x2", r(b.x)); el.setAttribute("y2", r(b.y)); }
  else if (shape === "rect") { el.setAttribute("x", r(Math.min(a.x, b.x))); el.setAttribute("y", r(Math.min(a.y, b.y))); el.setAttribute("width", r(Math.abs(b.x - a.x))); el.setAttribute("height", r(Math.abs(b.y - a.y))); }
  else { el.setAttribute("cx", r((a.x + b.x) / 2)); el.setAttribute("cy", r((a.y + b.y) / 2)); el.setAttribute("rx", r(Math.abs(b.x - a.x) / 2)); el.setAttribute("ry", r(Math.abs(b.y - a.y) / 2)); }
  const sw = 0.3 / scene.mmPerUnit / Math.max(matScale(local), 1e-9);
  el.setAttribute("fill", "none"); el.setAttribute("stroke", "#1C1C1B"); el.setAttribute("stroke-width", r(sw));
  const vid = newVid();
  el.setAttribute("data-vid", vid); el.setAttribute("data-name", name);
  return { vid, type: "shape", name, named: true, parent: null, children: [], depth: parent.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false, nodes: shape === "line" ? 2 : 4 };
}

/** สร้างกลุ่มว่าง — ยังไม่ใส่เข้าฉาก */
export function makeGroup(scene: VectorScene, name: string): SceneNode {
  const el = scene.doc.createElementNS(SVGNS, "g");
  const vid = newVid();
  el.setAttribute("data-vid", vid); el.setAttribute("data-name", name);
  return { vid, type: "group", name, named: true, parent: null, children: [], depth: 0, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false };
}

/**
 * สร้างกลุ่มจากผลแปลงรูปเป็นเส้น (SVG ของ buildTraceSvg · 1 px = 25.4/300 มม.) — ยังไม่ใส่เข้าฉาก
 *   วางกึ่งกลางหน้า · ใหญ่เกิน 80% ของหน้า = ย่อให้พอดี · ใช้เฉพาะ <path> ในกลุ่ม #traced (ชั้นรูปอ้างอิงไม่เอา)
 */
export function makeTraceGroup(scene: VectorScene, parent: SceneNode, svgText: string, name: string): SceneNode | null {
  const src = new DOMParser().parseFromString(svgText, "image/svg+xml");
  const root = src.documentElement;
  const vb = (root.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
  if (vb.length !== 4 || !vb.every(Number.isFinite) || vb[2] <= 0 || vb[3] <= 0) return null;
  const paths = Array.from(root.querySelectorAll("path")).filter((p) => p.getAttribute("d"));
  if (!paths.length) return null;
  const g = makeGroup(scene, name);
  g.depth = parent.depth + 1;
  const kids: SceneNode[] = paths.map((p, i) => {
    const el = scene.doc.createElementNS(SVGNS, "path");
    el.setAttribute("d", p.getAttribute("d")!);
    el.setAttribute("fill", p.getAttribute("fill") ?? "#000");
    el.setAttribute("fill-rule", p.getAttribute("fill-rule") ?? "nonzero");
    const vid = newVid(), nm = `เส้น ${i + 1}`;
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", nm);
    g.el!.appendChild(el);
    return { vid, type: "path", name: nm, named: true, parent: g, children: [], depth: g.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false, nodes: 0 };
  });
  g.children = kids;
  // ขนาด/ตำแหน่ง (พิกัดเอกสาร) → พิกัดของแม่
  const [px0, py0, px1, py1] = scene.page;
  const pw = px1 - px0, ph = py1 - py0;
  let k = 25.4 / 300 / scene.mmPerUnit;
  const fit = Math.min((pw * 0.8) / (vb[2] * k), (ph * 0.8) / (vb[3] * k), 1);
  k *= fit;
  const tx = px0 + (pw - vb[2] * k) / 2 - vb[0] * k, ty = py0 + (ph - vb[3] * k) / 2 - vb[1] * k;
  const P = scene.ctm(parent.el === scene.svg ? null : parent.el);
  const local = mul(inv(P), [k, 0, 0, k, tx, ty] as Mat);
  if (!isIdent(local)) g.el!.setAttribute("transform", matToString(local));
  return g;
}

/**
 * สร้างกลุ่มชิ้นงานเครื่องตัด (เส้นเย็บ/บากรอย/รู/เผื่อขอบ) จาก CutItem (มม. พิกัดฉาก) — ยังไม่ใส่เข้าฉาก
 *   สีเส้นตามโปรไฟล์เครื่อง (jobOfColor อ่านกลับเป็นประเภทงานเดิมตอนส่งออก) · เส้นหนา 0.25 มม. · ไม่มีพื้น
 */
export function makeCutGroup(scene: VectorScene, parent: SceneNode, items: CutItem[], name: string, profile: CutProfile): SceneNode | null {
  if (!items.length) return null;
  const g = makeGroup(scene, name);
  g.depth = parent.depth + 1;
  const mmu = scene.mmPerUnit || 1, r = (v: number) => String(Math.round((v / mmu) * 1000) / 1000);
  const sw = String(Math.round((0.25 / mmu) * 1000) / 1000);
  const P = scene.ctm(parent.el === scene.svg ? null : parent.el);
  const local = inv(P);
  if (!isIdent(local)) g.el!.setAttribute("transform", matToString(local));
  let seqn = 0;
  for (const it of items) {
    const col = profile.layers[it.job].color;
    let el: Element, type: SceneNode["type"], nodes = 0;
    if ("pts" in it) {
      if (it.pts.length < 2) continue;
      el = scene.doc.createElementNS(SVGNS, "path");
      el.setAttribute("d", it.pts.map(([x, y], i) => `${i ? "L" : "M"}${r(x)} ${r(y)}`).join("") + (it.closed ? "Z" : ""));
      el.setAttribute("fill", "none"); el.setAttribute("stroke", col); el.setAttribute("stroke-width", sw);
      type = "path"; nodes = it.pts.length;
    } else if ("circle" in it) {
      el = scene.doc.createElementNS(SVGNS, "circle");
      el.setAttribute("cx", r(it.circle.c[0])); el.setAttribute("cy", r(it.circle.c[1])); el.setAttribute("r", r(it.circle.r));
      el.setAttribute("fill", "none"); el.setAttribute("stroke", col); el.setAttribute("stroke-width", sw);
      type = "shape"; nodes = 4;
    } else {
      el = scene.doc.createElementNS(SVGNS, "text");
      el.setAttribute("x", r(it.text.at[0])); el.setAttribute("y", r(it.text.at[1]));
      el.setAttribute("font-size", r(it.text.h)); el.setAttribute("font-family", "sans-serif"); el.setAttribute("fill", col);
      el.textContent = it.text.s;
      type = "text";
    }
    const vid = newVid(), nm = `${name} ${++seqn}`;
    el.setAttribute("data-vid", vid); el.setAttribute("data-name", nm);
    g.el!.appendChild(el);
    g.children.push({ vid, type, name: nm, named: true, parent: g, children: [], depth: g.depth + 1, el, start: 0, end: 0, hidden: false, locked: false, effHidden: false, effLocked: false, nodes });
  }
  return g.children.length ? g : null;
}

/** ชิ้นยังอยู่ในฉากไหม (ลบ/ย้อนแล้ว element อาจยังอยู่ใน map แต่หลุดจากต้นไม้) */
export function isAttached(scene: VectorScene, vid: string): boolean {
  let n = scene.node(vid);
  while (n && n !== scene.root) n = n.parent;
  return n === scene.root;
}
