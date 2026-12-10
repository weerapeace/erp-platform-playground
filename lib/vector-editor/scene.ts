/**
 * Vector Editor — "ฉาก" ของผ้าใบ (เซสชัน 2 · ฝั่งเบราว์เซอร์เท่านั้น: ใช้ DOMParser + Path2D)
 *   ข้อมูลจริง = เอกสาร SVG (DOM) ของหน้าที่เปิด — ทุกการแก้ (ซ่อน/ล็อก/ย้าย/จัดลำดับ/เปลี่ยนชื่อ) แก้ที่ DOM ตัวนี้
 *     → ส่งออก/บันทึก (เซสชัน 4-5) เขียน DOM นี้กลับเป็นไฟล์ได้ตรง ๆ (serialize())
 *   ตัววาด = รายการชิ้นแบน (items) เรียงตามลำดับวาด · Path2D ต่อชิ้นสร้างครั้งเดียว (cache ตาม element) · ตัดชิ้นนอกจอด้วยกรอบ
 *     (ตามผล spike เซสชัน 0: Canvas2D เขียนเอง เร็วกว่า Paper.js 3-10 เท่า · Paper.js ค่อยใช้ตอนต้องคำนวณรูปทรง เช่น Boolean เซสชัน 6b)
 *   ต้นไม้ (tree) = โครงสร้างจากตัวเปิดไฟล์ (VTreeNode หน้า > เลเยอร์ > กลุ่ม > ชิ้น) · ชิ้นในต้นไม้ ↔ element ด้วย data-vid
 *   ทุกชิ้นในต้นไม้มีช่วงในรายการวาด [start, end) ต่อเนื่องกัน → กรอบ/ซ่อน/ล็อก/ย้ายของกลุ่ม = ทำกับช่วงนั้น
 *   ซ่อน = data-ve-hidden · ล็อก = data-ve-locked (แยกจาก display ของไฟล์ต้นฉบับ — ตอนส่งออกค่อยแปลง)
 *
 * รองรับ: path/rect/circle/ellipse/line/polyline/polygon · g (transform/opacity/clip-path) · use→symbol/path/g · image · text (ประมาณ)
 *   สี/เส้น: fill stroke opacity fill-rule dasharray linecap linejoin miterlimit · class จาก <style> แบบง่าย · ไล่สี linear/radial
 *   ยังไม่รองรับ (วาดแบบใกล้เคียง/ข้าม): mask · filter · pattern (สีเทา) · ความโปร่งของกลุ่มแบบรวมก้อน (คูณเข้าลูกแทน — เซสชัน 3b)
 * ใช้ที่: components/vector-editor/vector-canvas.tsx · app/design/vector/[id]/editor-view.tsx · หน้าวัดความลื่น /design/vector/bench
 */
import type { VNodeType, VTreeNode } from "./import-svg";
import { parsePath, type SubPath } from "./path-model";
import { OUTSIDE_RECT_D, STROKE_ALIGN_ATTR, effectiveAlign, isClosedD, parseStrokeAlign, strokeOutset, type StrokeAlign } from "./stroke-align";
import { ARTBOARDS_ATTR, parseArtboards, serializeArtboards, unionBoards, type Artboard } from "./artboards";
import { apply, boxEmpty, EMPTY_BOX, IDENT, inv, isIdent, matScale, matToString, mul, parseTransform, pathBounds, shapeToPath, unionBox, xfBox, type Box, type Mat } from "./geometry";

export type ClipChain = { paths: { p: Path2D; m: Mat; rule: CanvasFillRule }[]; parent: ClipChain | null; id: number };
type Paint = { kind: "color"; v: string } | { kind: "grad"; g: CanvasGradient } | null;

export type SceneItem = {
  vid: string;
  kind: "path" | "image" | "text";
  path: Path2D | null;
  m: Mat;
  /** กรอบในพิกัดเอกสาร (ยังไม่รวมระยะลาก ox/oy) */
  bb: Box;
  fill: Paint; fillAlpha: number; fillRule: CanvasFillRule;
  stroke: Paint; strokeAlpha: number; sw: number; dash: number[] | null; dashOff: number;
  /** ตำแหน่งเส้นที่ใช้จริง (เส้นเปิด = กึ่งกลางเสมอ) · lib/vector-editor/stroke-align */
  align?: StrokeAlign;
  /** ค่าที่ตั้งไว้ในไฟล์ (อาจเป็นนอก/ในแม้เส้นเปิด — ใช้เตือนในแผง) */
  alignSet?: StrokeAlign;
  closed?: boolean;
  cap: CanvasLineCap; join: CanvasLineJoin; miter: number;
  alpha: number;
  clip: ClipChain | null;
  img?: { src: string; x: number; y: number; w: number; h: number };
  text?: { str: string; x: number; y: number; font: string; anchor: CanvasTextAlign; size: number };
  hidden: boolean; locked: boolean;
  /** ระยะลากชั่วคราว (หน่วยเอกสาร) — ระหว่างลากยังไม่เขียนลง DOM */
  ox: number; oy: number;
  nodes: number;
};

export type SceneNode = {
  vid: string; type: VNodeType; name: string; named: boolean;
  spot?: string; font?: string; text?: string; imageId?: string; missingLink?: string; nodes?: number;
  parent: SceneNode | null; children: SceneNode[]; depth: number;
  el: Element | null;
  start: number; end: number;
  /** ค่าของชิ้นเอง (ไม่รวมแม่) */ hidden: boolean; locked: boolean;
  /** ค่าที่มีผลจริง (แม่ซ่อน = ลูกซ่อนด้วย) */ effHidden: boolean; effLocked: boolean;
};

const SVGNS = "http://www.w3.org/2000/svg";
const NON_DRAW = new Set(["defs", "clippath", "mask", "pattern", "symbol", "marker", "lineargradient", "radialgradient", "filter", "style", "title", "desc", "metadata", "font", "font-face", "script"]);
const SHAPES = new Set(["rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const INHERITED = ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-opacity", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "font-size", "font-family", "font-weight", "font-style", "text-anchor", "clip-rule", "visibility", "color"] as const;
type Style = Record<string, string>;
const DEFAULT_STYLE: Style = { fill: "#000", stroke: "none", "stroke-width": "1", "fill-opacity": "1", "stroke-opacity": "1", "font-size": "16", "font-family": "sans-serif", "text-anchor": "start", visibility: "visible", color: "#000" };

const localName = (el: Element) => (el.localName || el.nodeName).toLowerCase();
const hrefOf = (el: Element) => el.getAttribute("href") ?? el.getAttributeNS("http://www.w3.org/1999/xlink", "href") ?? el.getAttribute("xlink:href");
const num = (v: string | null | undefined, d = 0) => { const n = parseFloat(v ?? ""); return Number.isFinite(n) ? n : d; };

/** <style> แบบง่าย: .cls / #id / tag (คั่น , ได้) → ค่าประกาศ */
function parseCss(css: string): Map<string, Style> {
  const out = new Map<string, Style>();
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const re = /([^{}]+)\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(clean))) {
    const decl: Style = {};
    for (const part of m[2].split(";")) {
      const i = part.indexOf(":");
      if (i > 0) decl[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim().replace(/\s*!important$/, "");
    }
    for (const sel of m[1].split(",")) {
      const s = sel.trim();
      if (!/^[.#]?[\w-]+$/.test(s)) continue;
      out.set(s, { ...(out.get(s) ?? {}), ...decl });
    }
  }
  return out;
}

let clipSeq = 0;

export class VectorScene {
  readonly doc: Document;
  readonly svg: SVGSVGElement;
  readonly width: number; readonly height: number; readonly mmPerUnit: number;
  /** กรอบหน้า (viewBox) ในพิกัดเอกสาร — เปลี่ยนได้ด้วย setPage (ปรับขนาดอาร์ตบอร์ด) */
  page: Box;
  /** อาร์ตบอร์ดทั้งหมด (ไฟล์หน้าเดียว = 1 อันเท่ากับ page) · lib/vector-editor/artboards */
  artboards: Artboard[] = [];
  /** อาร์ตบอร์ดที่ใช้งานอยู่ (page = กรอบของอันนี้) */
  active = 0;
  root: SceneNode;
  items: SceneItem[] = [];
  nodes = new Map<string, SceneNode>();
  /** เพิ่มทุกครั้งที่ฉากเปลี่ยน (ให้ผ้าใบรู้ว่าต้องวาดใหม่) */
  rev = 0;
  totalNodes = 0;
  private css = new Map<string, Style>();
  private ids = new Map<string, Element>();
  /** แคชรูปทรงต่อ element — จำ d ไว้ด้วย: แก้ x/y/width/d ที่ element เดิม (เช่น อบสเกลตอนย่อขยาย) ต้องคำนวณใหม่ ไม่ใช่ใช้รูปเก่า */
  private geo = new WeakMap<Element, { d: string | null; g: { p: Path2D; box: Box; nodes: number; closed: boolean } | null }>();
  private grads = new Map<string, CanvasGradient | null>();
  private clipCache = new Map<string, { paths: ClipChain["paths"] } | null>();
  private imgCache = new Map<string, HTMLImageElement>();
  private gctx: CanvasRenderingContext2D | null = null;
  onImageLoad: (() => void) | null = null;

  constructor(svgText: string, tree: VTreeNode, opts: { width: number; height: number; mmPerUnit: number; resolveImage?: (id: string) => string | undefined }) {
    this.doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const svg = this.doc.documentElement as unknown as SVGSVGElement;
    if (!svg || localName(svg) !== "svg") throw new Error("ไฟล์นี้อ่านเป็นภาพเวกเตอร์ไม่ได้");
    this.svg = svg;
    this.width = opts.width; this.height = opts.height; this.mmPerUnit = opts.mmPerUnit;
    const vb = (svg.getAttribute("viewBox") ?? "").split(/[\s,]+/).map(Number);
    this.page = vb.length === 4 && vb.every(Number.isFinite) ? [vb[0], vb[1], vb[0] + vb[2], vb[1] + vb[3]] : [0, 0, opts.width, opts.height];
    this.loadArtboards();
    // รูปฝัง vector-img:<id> → blob URL
    if (opts.resolveImage) {
      for (const im of Array.from(this.doc.getElementsByTagNameNS(SVGNS, "image")).concat(Array.from(this.doc.getElementsByTagName("image")))) {
        const h = hrefOf(im);
        if (h?.startsWith("vector-img:")) { const u = opts.resolveImage(h.slice(11)); if (u) im.setAttribute("data-ve-src", u); }
      }
    }
    for (const st of Array.from(this.doc.getElementsByTagName("style"))) for (const [k, v] of parseCss(st.textContent ?? "")) this.css.set(k, { ...(this.css.get(k) ?? {}), ...v });
    for (const el of Array.from(this.doc.querySelectorAll("[id]"))) this.ids.set(el.getAttribute("id")!, el);
    const byVid = new Map<string, Element>();
    for (const el of Array.from(this.doc.querySelectorAll("[data-vid]"))) byVid.set(el.getAttribute("data-vid")!, el);
    const mk = (t: VTreeNode, parent: SceneNode | null, depth: number): SceneNode => {
      const el = byVid.get(t.vid) ?? null;
      const n: SceneNode = {
        vid: t.vid, type: t.type, name: t.name, named: !!t.named, spot: t.spot, font: t.font, text: t.text, imageId: t.imageId, missingLink: t.missingLink, nodes: t.nodes,
        parent, children: [], depth, el, start: 0, end: 0,
        hidden: el?.getAttribute("data-ve-hidden") === "1", locked: el?.getAttribute("data-ve-locked") === "1", effHidden: false, effLocked: false,
      };
      this.nodes.set(t.vid, n);
      n.children = (t.children ?? []).map((c) => mk(c, n, depth + 1));
      return n;
    };
    this.root = mk(tree, null, -1);
    this.root.el = svg;
    this.rebuild();
  }

  // ───────────── สร้างรายการวาด ─────────────
  /** ไล่ DOM ใหม่ทั้งหน้า (ใช้ Path2D เดิมที่ cache ไว้) — เรียกหลังแก้ DOM ทุกครั้ง */
  rebuild(): void {
    const items: SceneItem[] = [];
    let total = 0;
    const range = new Map<string, [number, number]>();
    const walk = (el: Element, m: Mat, style: Style, alpha: number, clip: ClipChain | null, vid: string, hidden: boolean, locked: boolean) => {
      const tag = localName(el);
      if (NON_DRAW.has(tag)) return;
      const own = el.getAttribute("data-vid");
      const inTree = own != null && this.nodes.has(own);
      const myVid = inTree ? own! : vid;
      const start = items.length;
      const st = this.styleOf(el, style);
      if (st.display === "none") { if (inTree) range.set(own!, [start, start]); return; }
      const mm = el === this.svg ? m : mul(m, parseTransform(el.getAttribute("transform")));
      const a = alpha * num(st.opacity, 1);
      const h = hidden || el.getAttribute("data-ve-hidden") === "1";
      const l = locked || el.getAttribute("data-ve-locked") === "1";
      const cp = /url\(\s*['"]?#([^'")]+)['"]?\s*\)/.exec(st["clip-path"] ?? el.getAttribute("clip-path") ?? "");
      const c = cp ? this.clipChain(cp[1], mm, clip) : clip;
      if (tag === "g" || tag === "svg" || tag === "a" || tag === "switch") {
        for (const ch of Array.from(el.children)) walk(ch, mm, st, a, c, myVid, h, l);
      } else if (tag === "use") {
        const ref = this.ids.get((hrefOf(el) ?? "").replace(/^#/, ""));
        if (ref && !ref.contains(el)) {
          const um = mul(mm, [1, 0, 0, 1, num(el.getAttribute("x")), num(el.getAttribute("y"))]);
          if (localName(ref) === "symbol") for (const ch of Array.from(ref.children)) walk(ch, um, st, a, c, myVid, h, l);
          else walk(ref, um, st, a, c, myVid, h, l);
        }
      } else if (tag === "path" || SHAPES.has(tag)) {
        const g = this.geometry(el, tag);
        if (g && st.visibility !== "hidden") { items.push(this.pathItem(g, mm, st, a, c, myVid, h, l)); total += g.nodes; }
      } else if (tag === "image") {
        const src = el.getAttribute("data-ve-src") ?? (() => { const u = hrefOf(el) ?? ""; return /^(data:image|blob:)/.test(u) ? u : ""; })();
        const x = num(el.getAttribute("x")), y = num(el.getAttribute("y")), w = num(el.getAttribute("width")), hh = num(el.getAttribute("height"));
        if (w > 0 && hh > 0) items.push({ ...this.blank(myVid, mm, a, c, h, l), kind: "image", bb: xfBox(mm, [x, y, x + w, y + hh]), img: { src, x, y, w, h: hh } });
      } else if (tag === "text") {
        this.textItems(el, mm, st, a, c, myVid, h, l, items);
      }
      if (inTree) range.set(own!, [start, items.length]);
    };
    walk(this.svg, [...IDENT], DEFAULT_STYLE, 1, null, this.root.vid, false, false);
    this.items = items;
    this.totalNodes = total;
    // ช่วงของแต่ละชิ้นในต้นไม้ + ค่าซ่อน/ล็อกที่มีผลจริง
    const fix = (n: SceneNode, ph: boolean, pl: boolean) => {
      n.hidden = n.el?.getAttribute("data-ve-hidden") === "1";
      n.locked = n.el?.getAttribute("data-ve-locked") === "1";
      n.effHidden = ph || n.hidden; n.effLocked = pl || n.locked;
      const r = range.get(n.vid);
      for (const c of n.children) fix(c, n.effHidden, n.effLocked);
      if (r) { n.start = r[0]; n.end = r[1]; }
      else if (n.children.length) { n.start = Math.min(...n.children.map((c) => c.start)); n.end = Math.max(...n.children.map((c) => c.end)); }
      else { n.start = n.end = 0; }
    };
    fix(this.root, false, false);
    this.root.start = 0; this.root.end = items.length;
    this.rev++;
  }

  private styleOf(el: Element, parent: Style): Style {
    const s: Style = {};
    for (const k of INHERITED) s[k] = parent[k];
    const tag = localName(el);
    const apply1 = (d: Style | undefined) => { if (d) for (const k in d) s[k] = d[k]; };
    for (const k of ["fill", "fill-opacity", "fill-rule", "stroke", "stroke-opacity", "stroke-width", "stroke-dasharray", "stroke-dashoffset", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", STROKE_ALIGN_ATTR, "opacity", "display", "visibility", "font-size", "font-family", "font-weight", "font-style", "text-anchor", "clip-rule", "color"]) {
      const v = el.getAttribute(k);
      if (v != null) s[k] = v;
    }
    apply1(this.css.get(tag));
    const cls = el.getAttribute("class");
    if (cls) for (const c of cls.split(/\s+/)) apply1(this.css.get("." + c));
    const id = el.getAttribute("id");
    if (id) apply1(this.css.get("#" + id));
    const inline = el.getAttribute("style");
    if (inline) for (const part of inline.split(";")) { const i = part.indexOf(":"); if (i > 0) s[part.slice(0, i).trim().toLowerCase()] = part.slice(i + 1).trim(); }
    for (const k in s) if (s[k] === "inherit") s[k] = parent[k];
    if (s.opacity == null) s.opacity = "1";
    return s;
  }

  private geometry(el: Element, tag: string) {
    const d = tag === "path" ? el.getAttribute("d") : shapeToPath(tag, (k) => el.getAttribute(k));
    const hit = this.geo.get(el);
    if (hit && hit.d === d) return hit.g;
    let g: { p: Path2D; box: Box; nodes: number; closed: boolean } | null = null;
    if (d) {
      const b = pathBounds(d);
      try { g = boxEmpty(b.box) ? null : { p: new Path2D(d), box: b.box, nodes: b.nodes, closed: tag === "rect" || tag === "circle" || tag === "ellipse" || tag === "polygon" || isClosedD(d) }; } catch { g = null; }
    }
    this.geo.set(el, { d, g });
    return g;
  }

  private blank(vid: string, m: Mat, alpha: number, clip: ClipChain | null, hidden: boolean, locked: boolean): SceneItem {
    return { vid, kind: "path", path: null, m, bb: [...EMPTY_BOX], fill: null, fillAlpha: 1, fillRule: "nonzero", stroke: null, strokeAlpha: 1, sw: 1, dash: null, dashOff: 0, cap: "butt", join: "miter", miter: 4, alpha, clip, hidden, locked, ox: 0, oy: 0, nodes: 0 };
  }

  private pathItem(g: { p: Path2D; box: Box; nodes: number; closed: boolean }, m: Mat, st: Style, alpha: number, clip: ClipChain | null, vid: string, hidden: boolean, locked: boolean): SceneItem {
    const it = this.blank(vid, m, alpha, clip, hidden, locked);
    it.path = g.p; it.nodes = g.nodes;
    it.bb = xfBox(m, g.box);
    it.fill = this.paint(st.fill, st.color, g.box);
    it.stroke = this.paint(st.stroke, st.color, g.box);
    it.fillAlpha = num(st["fill-opacity"], 1);
    it.strokeAlpha = num(st["stroke-opacity"], 1);
    it.fillRule = st["fill-rule"] === "evenodd" ? "evenodd" : "nonzero";
    it.sw = num(st["stroke-width"], 1);
    const da = (st["stroke-dasharray"] ?? "").split(/[\s,]+/).map(Number).filter((v) => Number.isFinite(v) && v >= 0);
    it.dash = da.length && da.some((v) => v > 0) ? (da.length % 2 ? [...da, ...da] : da) : null;
    it.dashOff = num(st["stroke-dashoffset"]);
    it.cap = (["butt", "round", "square"].includes(st["stroke-linecap"]) ? st["stroke-linecap"] : "butt") as CanvasLineCap;
    it.join = (["miter", "round", "bevel"].includes(st["stroke-linejoin"]) ? st["stroke-linejoin"] : "miter") as CanvasLineJoin;
    it.miter = num(st["stroke-miterlimit"], 4);
    it.closed = g.closed;
    it.alignSet = parseStrokeAlign(st[STROKE_ALIGN_ATTR]);
    it.align = effectiveAlign(it.alignSet, g.closed);
    if (it.stroke) { const pad = strokeOutset(it.sw * matScale(m), it.align); it.bb = [it.bb[0] - pad, it.bb[1] - pad, it.bb[2] + pad, it.bb[3] + pad]; }
    return it;
  }

  private textItems(el: Element, m: Mat, st: Style, alpha: number, clip: ClipChain | null, vid: string, hidden: boolean, locked: boolean, out: SceneItem[]) {
    const runs: { str: string; x: number; y: number; st: Style }[] = [];
    let cx = num(el.getAttribute("x")), cy = num(el.getAttribute("y"));
    const visit = (node: Element, s: Style) => {
      for (const ch of Array.from(node.childNodes)) {
        if (ch.nodeType === 3) {
          const str = (ch.textContent ?? "").replace(/\s+/g, " ");
          if (str.trim()) { runs.push({ str, x: cx, y: cy, st: s }); cx += str.length * num(s["font-size"], 16) * 0.55; }
        } else if (ch.nodeType === 1 && localName(ch as Element) === "tspan") {
          const t = ch as Element;
          if (t.getAttribute("x") != null) cx = num(t.getAttribute("x"));
          if (t.getAttribute("y") != null) cy = num(t.getAttribute("y"));
          cx += num(t.getAttribute("dx")); cy += num(t.getAttribute("dy"));
          visit(t, this.styleOf(t, s));
        }
      }
    };
    visit(el, st);
    for (const r of runs) {
      const size = num(r.st["font-size"], 16);
      const fam = (r.st["font-family"] ?? "sans-serif").replace(/["]/g, "'");
      const anchor: CanvasTextAlign = r.st["text-anchor"] === "middle" ? "center" : r.st["text-anchor"] === "end" ? "right" : "left";
      const w = r.str.length * size * 0.55;
      const x0 = anchor === "center" ? r.x - w / 2 : anchor === "right" ? r.x - w : r.x;
      const it = this.blank(vid, m, alpha, clip, hidden, locked);
      it.kind = "text";
      it.text = { str: r.str, x: r.x, y: r.y, size, anchor, font: `${r.st["font-style"] === "italic" ? "italic " : ""}${r.st["font-weight"] ?? ""} ${size}px ${fam}`.trim() };
      it.fill = this.paint(r.st.fill, r.st.color, [x0, r.y - size, x0 + w, r.y]);
      it.fillAlpha = num(r.st["fill-opacity"], 1);
      it.stroke = this.paint(r.st.stroke, r.st.color, [x0, r.y - size, x0 + w, r.y]);
      it.sw = num(r.st["stroke-width"], 1);
      it.bb = xfBox(m, [x0, r.y - size * 0.85, x0 + w, r.y + size * 0.25]);
      out.push(it);
    }
  }

  private paint(v: string | undefined, color: string | undefined, box: Box): Paint {
    if (!v || v === "none" || v === "transparent") return null;
    if (v === "currentColor") return { kind: "color", v: color ?? "#000" };
    const u = /url\(\s*['"]?#([^'")]+)['"]?\s*\)\s*(.*)$/.exec(v);
    if (u) {
      const g = this.gradient(u[1], box);
      if (g) return { kind: "grad", g };
      const ref = this.ids.get(u[1]);
      if (ref && localName(ref) === "pattern") return { kind: "color", v: "#9a9a9a" };
      return u[2] && u[2] !== "none" ? { kind: "color", v: u[2] } : null;
    }
    return { kind: "color", v };
  }

  private gradient(id: string, box: Box): CanvasGradient | null {
    const key = `${id}|${box.join(",")}`;
    if (this.grads.has(key)) return this.grads.get(key)!;
    const el = this.ids.get(id);
    let out: CanvasGradient | null = null;
    const tag = el ? localName(el) : "";
    if (el && (tag === "lineargradient" || tag === "radialgradient") && typeof document !== "undefined") {
      if (!this.gctx) this.gctx = document.createElement("canvas").getContext("2d");
      const chain: Element[] = [];
      for (let e: Element | undefined = el, i = 0; e && i < 8; i++) { chain.push(e); e = this.ids.get((hrefOf(e) ?? "").replace(/^#/, "")); }
      const at = (k: string) => { for (const e of chain) { const v = e.getAttribute(k); if (v != null) return v; } return null; };
      const stopsEl = chain.find((e) => e.getElementsByTagName("stop").length) ?? el;
      const obb = at("gradientUnits") !== "userSpaceOnUse";
      const gt = parseTransform(at("gradientTransform"));
      const pct = (v: string | null, d: number) => (v == null ? d : v.trim().endsWith("%") ? parseFloat(v) / 100 : num(v, d));
      const toUser = (x: number, y: number): [number, number] => {
        const [gx, gy] = apply(gt, x, y);
        return obb ? [box[0] + gx * (box[2] - box[0]), box[1] + gy * (box[3] - box[1])] : [gx, gy];
      };
      const ctx = this.gctx;
      if (ctx) {
        if (tag === "lineargradient") {
          const [x1, y1] = toUser(pct(at("x1"), 0), pct(at("y1"), 0));
          const [x2, y2] = toUser(pct(at("x2"), 1), pct(at("y2"), 0));
          out = ctx.createLinearGradient(x1, y1, x2, y2);
        } else {
          const [cx, cy] = toUser(pct(at("cx"), 0.5), pct(at("cy"), 0.5));
          const [fx, fy] = toUser(pct(at("fx"), pct(at("cx"), 0.5)), pct(at("fy"), pct(at("cy"), 0.5)));
          const rr = pct(at("r"), 0.5) * (obb ? Math.max(box[2] - box[0], box[3] - box[1]) : 1) * matScale(gt);
          out = ctx.createRadialGradient(fx, fy, 0, cx, cy, Math.max(rr, 0.0001));
        }
        for (const s of Array.from(stopsEl.getElementsByTagName("stop"))) {
          const off = Math.min(1, Math.max(0, pct(s.getAttribute("offset"), 0)));
          const ss = this.styleOf(s, DEFAULT_STYLE);
          const col = s.getAttribute("stop-color") ?? ss["stop-color"] ?? "#000";
          const op = num(s.getAttribute("stop-opacity") ?? ss["stop-opacity"], 1);
          try { out.addColorStop(off, op < 1 ? withAlpha(col, op) : col); } catch { /* สีอ่านไม่ออก = ข้าม */ }
        }
      }
    }
    this.grads.set(key, out);
    return out;
  }

  private clipChain(id: string, m: Mat, parent: ClipChain | null): ClipChain | null {
    let c = this.clipCache.get(id);
    if (c === undefined) {
      const el = this.ids.get(id);
      c = null;
      if (el && localName(el) === "clippath") {
        const paths: ClipChain["paths"] = [];
        const add = (e: Element, mm: Mat) => {
          const t = localName(e);
          const em = mul(mm, parseTransform(e.getAttribute("transform")));
          if (t === "use") { const r = this.ids.get((hrefOf(e) ?? "").replace(/^#/, "")); if (r) add(r, mul(em, [1, 0, 0, 1, num(e.getAttribute("x")), num(e.getAttribute("y"))])); return; }
          if (t === "g") { for (const ch of Array.from(e.children)) add(ch, em); return; }
          const g = t === "path" || SHAPES.has(t) ? this.geometry(e, t) : null;
          if (g) paths.push({ p: g.p, m: em, rule: (e.getAttribute("clip-rule") ?? this.styleOf(e, DEFAULT_STYLE)["clip-rule"]) === "evenodd" ? "evenodd" : "nonzero" });
        };
        const cm = parseTransform(el.getAttribute("transform"));
        for (const ch of Array.from(el.children)) add(ch, cm);
        c = paths.length ? { paths } : null;
      }
      this.clipCache.set(id, c);
    }
    if (!c) return parent;
    return { paths: c.paths.map((p) => ({ ...p, m: mul(m, p.m) })), parent, id: ++clipSeq };
  }

  /** รูปฝังที่โหลดแล้ว (ยังไม่เสร็จ = null แล้วเรียก onImageLoad ตอนเสร็จ) */
  image(src: string): HTMLImageElement | null {
    if (!src) return null;
    let im = this.imgCache.get(src);
    if (!im) {
      im = new Image();
      im.decoding = "async";
      im.onload = () => { this.rev++; this.onImageLoad?.(); };
      im.src = src;
      this.imgCache.set(src, im);
    }
    return im.complete && im.naturalWidth > 0 ? im : null;
  }

  // ───────────── อ่านข้อมูล ─────────────
  /** ปรับขนาดอาร์ตบอร์ด: เขียน viewBox + width/height (มม.) ใหม่ — ชิ้นงานอยู่ที่เดิม · คืนค่าเดิมไว้ทำ undo */
  /** อ่านรายการอาร์ตบอร์ดจาก data-ve-artboards (ไม่มี = อันเดียวเท่าหน้า) */
  private loadArtboards(): void {
    const list = parseArtboards(this.svg.getAttribute(ARTBOARDS_ATTR));
    this.artboards = list ?? [{ name: "", box: [...this.page] as Box, src: 0 }];
    this.active = Math.max(0, Math.min(this.active, this.artboards.length - 1));
    if (list) this.page = [...this.artboards[this.active].box] as Box;
  }
  /** หลายอาร์ตบอร์ดไหม */
  get multiArtboard(): boolean { return this.artboards.length > 1; }
  /** เลือกอาร์ตบอร์ดที่ใช้งาน (ไม่ลงประวัติ — แค่มุมมอง) */
  setActiveArtboard(i: number): void {
    if (!this.artboards[i]) return;
    this.active = i;
    this.page = [...this.artboards[i].box] as Box;
  }
  /** ตั้งรายการอาร์ตบอร์ดใหม่ทั้งชุด (เพิ่ม/ลบ/เรียง/เปลี่ยนชื่อ/ย้าย) · คืนค่าเดิมไว้ย้อน (restorePage) */
  setArtboards(list: Artboard[], active = this.active): PageState {
    const prev = this.pageState();
    const r = (v: number) => String(Math.round(v * 1000) / 1000);
    this.svg.setAttribute(ARTBOARDS_ATTR, serializeArtboards(list));
    const u = unionBoards(list.map((a) => a.box));
    this.svg.setAttribute("viewBox", `${r(u[0])} ${r(u[1])} ${r(u[2] - u[0])} ${r(u[3] - u[1])}`);
    this.svg.setAttribute("width", `${r((u[2] - u[0]) * this.mmPerUnit)}mm`);
    this.svg.setAttribute("height", `${r((u[3] - u[1]) * this.mmPerUnit)}mm`);
    this.artboards = list.map((a) => ({ ...a, box: [...a.box] as Box }));
    this.active = Math.max(0, Math.min(active, list.length - 1));
    this.page = [...this.artboards[this.active].box] as Box;
    return prev;
  }
  private pageState(): PageState {
    return { viewBox: this.svg.getAttribute("viewBox"), width: this.svg.getAttribute("width"), height: this.svg.getAttribute("height"), ab: this.svg.getAttribute(ARTBOARDS_ATTR), active: this.active };
  }
  setPage(b: Box): PageState {
    if (this.svg.hasAttribute(ARTBOARDS_ATTR)) {
      const list = this.artboards.map((a, i) => (i === this.active ? { ...a, box: [b[0], b[1], b[0] + Math.max(b[2] - b[0], 1e-3), b[1] + Math.max(b[3] - b[1], 1e-3)] as Box } : a));
      return this.setArtboards(list);
    }
    const prev = this.pageState();
    const r = (v: number) => String(Math.round(v * 1000) / 1000);
    const w = Math.max(b[2] - b[0], 1e-3), h = Math.max(b[3] - b[1], 1e-3);
    this.svg.setAttribute("viewBox", `${r(b[0])} ${r(b[1])} ${r(w)} ${r(h)}`);
    this.svg.setAttribute("width", `${r(w * this.mmPerUnit)}mm`);
    this.svg.setAttribute("height", `${r(h * this.mmPerUnit)}mm`);
    this.page = [b[0], b[1], b[0] + w, b[1] + h];
    if (this.artboards.length === 1) this.artboards = [{ ...this.artboards[0], box: [...this.page] as Box }];
    return prev;
  }
  /** คืนค่าหน้าเดิม (undo ของ setPage / setArtboards) */
  restorePage(prev: PageState): void {
    for (const k of ["viewBox", "width", "height"] as const) { const v = prev[k]; if (v == null) this.svg.removeAttribute(k); else this.svg.setAttribute(k, v); }
    if (prev.ab == null) this.svg.removeAttribute(ARTBOARDS_ATTR); else this.svg.setAttribute(ARTBOARDS_ATTR, prev.ab);
    const vb = (prev.viewBox ?? "").split(/[\s,]+/).map(Number);
    if (vb.length === 4 && vb.every(Number.isFinite)) this.page = [vb[0], vb[1], vb[0] + vb[2], vb[1] + vb[3]];
    if (prev.active != null) this.active = prev.active;
    this.loadArtboards();
  }

  /** จุดยึดของชิ้น (พิกัดเอกสาร · x,y สลับกัน) — ใช้ดูดติดจุด · รูป/ข้อความ = มุม 4 + กลาง */
  anchorsOf(it: SceneItem, out: number[], max = Infinity): void {
    const el = this.node(it.vid)?.el, tag = el ? localName(el) : "";
    const d = !el || it.kind !== "path" ? null : tag === "path" ? el.getAttribute("d") : shapeToPath(tag, (k) => el.getAttribute(k));
    if (d) {
      let subs: SubPath[] = [];
      try { subs = parsePath(d); } catch { subs = []; }
      for (const sp of subs) for (const n of sp.nodes) { if (out.length >= max) return; const [x, y] = apply(it.m, n.x, n.y); out.push(x, y); }
      if (tag === "ellipse" || tag === "circle") { const b = it.bb; out.push((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); }
      return;
    }
    const b = it.bb;
    if (boxEmpty(b)) return;
    out.push(b[0], b[1], b[2], b[1], b[2], b[3], b[0], b[3], (b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
  }

  node(vid: string | null | undefined): SceneNode | null { return vid ? this.nodes.get(vid) ?? null : null; }
  /** กรอบของชิ้น (พิกัดเอกสาร · รวมระยะลากชั่วคราว) — ไม่นับลูกที่ซ่อน */
  boxOf(vid: string, includeHidden = false): Box {
    const n = this.nodes.get(vid);
    if (!n) return [...EMPTY_BOX];
    let b: Box = [...EMPTY_BOX];
    for (let i = n.start; i < n.end; i++) {
      const it = this.items[i];
      if (it.hidden && !includeHidden) continue;
      b = unionBox(b, [it.bb[0] + it.ox, it.bb[1] + it.oy, it.bb[2] + it.ox, it.bb[3] + it.oy]);
    }
    return b;
  }
  boxOfMany(vids: Iterable<string>): Box {
    let b: Box = [...EMPTY_BOX];
    for (const v of vids) b = unionBox(b, this.boxOf(v));
    return b;
  }
  /** กรอบของทุกชิ้นที่มองเห็น (ใช้ "พอดีจอ" ตอนงานล้นหน้า) */
  contentBox(): Box { return this.boxOf(this.root.vid); }
  /** ชิ้นที่ "เป็นตัวแทน" ในต้นไม้ของ item: V = ลูกโดยตรงของเลเยอร์ (หรือของกลุ่มที่เข้าไปแก้) · A = ชิ้นเดี่ยว */
  pickTarget(leafVid: string, mode: "group" | "direct", isolate: string | null = null): string | null {
    const n = this.nodes.get(leafVid);
    if (!n) return null;
    if (mode === "direct") return n.vid;
    let cur: SceneNode = n;
    const stopAt = isolate ? this.nodes.get(isolate) ?? null : null;
    while (cur.parent && cur.parent !== stopAt && cur.parent.type !== "layer" && cur.parent.type !== "artboard") cur = cur.parent;
    if (cur.type === "layer" || cur.type === "artboard") return null;
    return cur.vid;
  }
  isAncestor(a: string, b: string): boolean {
    let n = this.nodes.get(b)?.parent ?? null;
    while (n) { if (n.vid === a) return true; n = n.parent; }
    return false;
  }
  /** ชื่อซ้ำ → ต่อเลขอัตโนมัติ (สเปก 22.2) */
  uniqueName(name: string, exceptVid?: string): string {
    const used = new Set<string>();
    for (const n of this.nodes.values()) if (n.vid !== exceptVid) used.add(n.name);
    if (!used.has(name)) return name;
    for (let i = 2; ; i++) if (!used.has(`${name} ${i}`)) return `${name} ${i}`;
  }
  countObjects(): number {
    let c = 0;
    const walk = (n: SceneNode) => { if (!n.children.length && n.type !== "layer" && n.type !== "artboard") c++; n.children.forEach(walk); };
    walk(this.root);
    return c;
  }

  // ───────────── แก้ไข (เรียกผ่านแกนคำสั่ง Undo เท่านั้น) ─────────────
  setFlag(vid: string, flag: "hidden" | "locked", on: boolean): void {
    const n = this.nodes.get(vid);
    if (!n?.el || n.el === this.svg) return;
    const attr = flag === "hidden" ? "data-ve-hidden" : "data-ve-locked";
    if (on) n.el.setAttribute(attr, "1"); else n.el.removeAttribute(attr);
  }
  rename(vid: string, name: string): void {
    const n = this.nodes.get(vid);
    if (!n) return;
    n.name = name; n.named = true;
    if (n.el && n.el !== this.svg) { n.el.setAttribute("data-name", name); if (n.type === "layer") n.el.setAttribute("data-layer", name); }
    this.rev++;
  }
  /** ย้ายชิ้น (หน่วยเอกสาร) — เขียน translate นำหน้า transform เดิม (พิกัดของแม่) */
  translate(vid: string, dx: number, dy: number): void {
    const n = this.nodes.get(vid);
    if (!n?.el || n.el === this.svg || (!dx && !dy)) return;
    const pm = inv(this.ctm(n.el.parentElement));
    // ระยะในพิกัดเอกสาร → พิกัดของแม่ (ไม่ใช้ส่วนเลื่อน)
    const lx = pm[0] * dx + pm[2] * dy, ly = pm[1] * dx + pm[3] * dy;
    const cur = parseTransform(n.el.getAttribute("transform"));
    const next = mul([1, 0, 0, 1, lx, ly], cur);
    if (isIdent(next)) n.el.removeAttribute("transform"); else n.el.setAttribute("transform", matToString(next));
  }
  /** ตำแหน่งปัจจุบันในต้นไม้ (ใช้ย้อนการจัดลำดับ) */
  positionOf(vid: string): { parent: string; index: number; next: Element | null; domParent: Element | null; transform: string | null } | null {
    const n = this.nodes.get(vid);
    if (!n?.parent || !n.el) return null;
    return { parent: n.parent.vid, index: n.parent.children.indexOf(n), next: n.el.nextElementSibling, domParent: n.el.parentElement, transform: n.el.getAttribute("transform") };
  }
  /**
   * ย้ายลำดับชิ้นในต้นไม้: วางก่อน/หลังชิ้น target หรือเข้าไปเป็นลูกบนสุดของ target (เลเยอร์/กลุ่ม)
   *   ข้ามแม่ (เช่น ย้ายไปอีกเลเยอร์) ตำแหน่งบนหน้าไม่ขยับ (ชดเชย transform ของแม่ใหม่)
   *   ลำดับในแผงเลเยอร์ = บนสุด = วาดทีหลังสุด (แบบ Illustrator)
   */
  move(vid: string, targetVid: string, where: "before" | "after" | "inside"): boolean {
    const n = this.nodes.get(vid), t = this.nodes.get(targetVid);
    if (!n?.el || !t?.el || !n.parent || n === t || this.isAncestor(vid, targetVid)) return false;
    if (where !== "inside" && !t.parent) return false;
    const oldCtm = this.ctm(n.el.parentElement);
    const own = parseTransform(n.el.getAttribute("transform"));
    // DOM: ในแผง "บน" = วาดทีหลัง = อยู่ท้ายใน DOM
    let domParent: Element, ref: Element | null;
    if (where === "inside") { domParent = this.contentParent(t.el); ref = null; }
    else { domParent = t.el.parentElement!; ref = where === "before" ? t.el.nextElementSibling : t.el; }
    if (ref === n.el) ref = n.el.nextElementSibling;
    domParent.insertBefore(n.el, ref);
    const newCtm = this.ctm(domParent);
    const fixM = mul(mul(inv(newCtm), oldCtm), own);
    if (isIdent(fixM)) n.el.removeAttribute("transform"); else n.el.setAttribute("transform", matToString(fixM));
    // ต้นไม้
    n.parent.children.splice(n.parent.children.indexOf(n), 1);
    const np = where === "inside" ? t : t.parent!;
    // ต้นไม้เรียงตาม DOM (ตัวแรก = วาดก่อน = ล่างสุดในแผง) · "inside" = บนสุดของแม่ = ท้ายรายการ
    const idx = where === "inside" ? np.children.length : np.children.indexOf(t) + (where === "before" ? 1 : 0);
    np.children.splice(idx, 0, n);
    n.parent = np;
    const setDepth = (x: SceneNode, d: number) => { x.depth = d; x.children.forEach((c) => setDepth(c, d + 1)); };
    setDepth(n, np.depth + 1);
    return true;
  }
  /** ย้อนการย้าย: คืน DOM + ต้นไม้ตามตำแหน่งที่จดไว้ */
  restorePosition(vid: string, pos: NonNullable<ReturnType<VectorScene["positionOf"]>>): void {
    const n = this.nodes.get(vid), p = this.nodes.get(pos.parent);
    if (!n?.el || !p || !pos.domParent) return;
    pos.domParent.insertBefore(n.el, pos.next && pos.next.parentElement === pos.domParent ? pos.next : null);
    if (pos.transform == null) n.el.removeAttribute("transform"); else n.el.setAttribute("transform", pos.transform);
    if (n.parent) n.parent.children.splice(n.parent.children.indexOf(n), 1);
    p.children.splice(Math.min(pos.index, p.children.length), 0, n);
    n.parent = p;
    const setDepth = (x: SceneNode, d: number) => { x.depth = d; x.children.forEach((c) => setDepth(c, d + 1)); };
    setDepth(n, p.depth + 1);
  }
  private contentParent(el: Element): Element {
    // กลุ่ม clip ของ MuPDF: เนื้อในอยู่ใน <g> ลูกตัวเดียว — ใส่เข้า element ตัวนั้นเลยก็ได้ ไม่ผิด
    return el;
  }
  /** เมทริกซ์สะสมจากรากถึง element (ไม่รวม viewBox) */
  ctm(el: Element | null): Mat {
    const chain: Element[] = [];
    for (let e = el; e && e !== this.svg && e.nodeType === 1; e = e.parentElement) chain.push(e);
    let m: Mat = [...IDENT];
    for (let i = chain.length - 1; i >= 0; i--) m = mul(m, parseTransform(chain[i].getAttribute("transform")));
    return m;
  }

  // ───────────── ระยะลากชั่วคราว (ระหว่างลาก ไม่แตะ DOM) ─────────────
  setDragOffset(vids: Iterable<string>, dx: number, dy: number): void {
    for (const v of vids) { const n = this.nodes.get(v); if (!n) continue; for (let i = n.start; i < n.end; i++) { this.items[i].ox = dx; this.items[i].oy = dy; } }
  }
  clearDragOffset(): void { for (const it of this.items) { it.ox = 0; it.oy = 0; } }

  /** สไตล์ที่มีผลจริงของ element (รวมที่สืบจากแม่ + class + inline) — เซสชัน 3b ใช้อ่านสี/เส้นไปโชว์และดูดสี */
  resolvedStyle(el: Element): Record<string, string> {
    const chain: Element[] = [];
    for (let e: Element | null = el; e && e !== this.svg; e = e.parentElement) chain.push(e);
    let st = this.styleOf(this.svg, DEFAULT_STYLE);
    for (let i = chain.length - 1; i >= 0; i--) st = this.styleOf(chain[i], st);
    return st;
  }
  /** สีจุดแรกของไล่สี (หลอดดูดสี) · ตาม href ต่อกันได้ · ไม่มี = null */
  gradientFirstStop(id: string): string | null {
    for (let e: Element | undefined = this.ids.get(id), i = 0; e && i < 8; i++) {
      const s = e.getElementsByTagName("stop")[0];
      if (s) { const ss = this.styleOf(s, DEFAULT_STYLE); return normColorLoose(s.getAttribute("stop-color") ?? ss["stop-color"] ?? "#000"); }
      e = this.ids.get((hrefOf(e) ?? "").replace(/^#/, ""));
    }
    return null;
  }
  /** ล้าง cache ไล่สี (หลังเปลี่ยนสีที่อ้าง gradient) */
  clearPaintCache(): void { this.grads.clear(); }
  /** เขียนฉากกลับเป็น SVG (เซสชัน 4-5 ใช้ส่งออก/บันทึก) */
  serialize(): string { return new XMLSerializer().serializeToString(this.doc); }
}

function normColorLoose(c: string): string | null { const t = c.trim().toLowerCase(); return /^#[0-9a-f]{6}$/.test(t) ? t : /^#[0-9a-f]{3}$/.test(t) ? "#" + t.slice(1).split("").map((x) => x + x).join("") : t || null; }
/** สถานะหน้า/อาร์ตบอร์ดไว้ย้อนกลับ */
export type PageState = { viewBox: string | null; width: string | null; height: string | null; ab?: string | null; active?: number };

function withAlpha(col: string, a: number): string {
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(col.trim());
  if (!h) return col;
  const s = h[1].length === 3 ? h[1].split("").map((c) => c + c).join("") : h[1];
  return `rgba(${parseInt(s.slice(0, 2), 16)},${parseInt(s.slice(2, 4), 16)},${parseInt(s.slice(4, 6), 16)},${a})`;
}

// ═════════════ ตัววาด ═════════════
export type View = { s: number; tx: number; ty: number };
export type RenderOpts = {
  /** วาดเฉพาะชิ้นที่ผ่าน (เช่น เฉพาะชิ้นที่ลาก) */
  filter?: (it: SceneItem, i: number) => boolean;
  /** ช่วงที่ต้องวาด (index) — ไม่ส่ง = ทั้งหมด */
  from?: number; to?: number;
  /** ชิ้นนอกกลุ่มที่เข้าไปแก้ = จาง */
  dimOutside?: [number, number] | null;
  outline?: boolean;
  /** ขนาดจอ (px CSS) ใช้ตัดชิ้นนอกจอ */
  w: number; h: number;
  dpr: number;
};

/** วาดชิ้นในช่วง [from, to) ลง ctx (ไม่ล้างจอ) · คืน index ถัดไปเมื่อหมดเวลา budgetMs (วาดแบ่งช่วง ไม่ให้จอค้าง) */
export function renderItems(ctx: CanvasRenderingContext2D, scene: VectorScene, view: View, o: RenderOpts, budgetMs = Infinity): number {
  const items = scene.items;
  const from = o.from ?? 0, to = Math.min(o.to ?? items.length, items.length);
  const s = view.s * o.dpr, tx = view.tx * o.dpr, ty = view.ty * o.dpr;
  const vx0 = -view.tx / view.s, vy0 = -view.ty / view.s, vx1 = vx0 + o.w / view.s, vy1 = vy0 + o.h / view.s;
  const t0 = budgetMs < Infinity ? performance.now() : 0;
  let curClip: ClipChain | null = null, clipDepth = 0;
  let lastAlpha = -1;
  const setM = (m: Mat, ox: number, oy: number) => ctx.setTransform(s * m[0], s * m[1], s * m[2], s * m[3], s * (m[4] + ox) + tx, s * (m[5] + oy) + ty);
  const applyClip = (c: ClipChain | null, ox: number, oy: number) => {
    while (clipDepth > 0) { ctx.restore(); clipDepth--; }
    curClip = c;
    const chain: ClipChain[] = [];
    for (let x = c; x; x = x.parent) chain.unshift(x);
    for (const cc of chain) {
      ctx.save(); clipDepth++;
      if (cc.paths.length === 1) { setM(cc.paths[0].m, ox, oy); ctx.clip(cc.paths[0].p, cc.paths[0].rule); }
      else {
        const u = new Path2D();
        for (const p of cc.paths) u.addPath(p.p, new DOMMatrix(p.m));
        setM([1, 0, 0, 1, 0, 0], ox, oy); ctx.clip(u);
      }
    }
    lastAlpha = -1;
  };
  let i = from;
  for (; i < to; i++) {
    if (budgetMs < Infinity && (i & 63) === 0 && i > from && performance.now() - t0 > budgetMs) break;
    const it = items[i];
    if (it.hidden) continue;
    if (o.filter && !o.filter(it, i)) continue;
    const b = it.bb, ox = it.ox, oy = it.oy;
    if (b[2] + ox < vx0 || b[0] + ox > vx1 || b[3] + oy < vy0 || b[1] + oy > vy1) continue;
    if (it.clip !== curClip) applyClip(it.clip, ox, oy);
    const dim = o.dimOutside && (i < o.dimOutside[0] || i >= o.dimOutside[1]) ? 0.3 : 1;
    setM(it.m, ox, oy);
    if (o.outline) {
      if (it.kind === "path" && it.path) { ctx.globalAlpha = dim; ctx.strokeStyle = "#1C1C1B"; ctx.lineWidth = 1 / (s * matScale(it.m)); ctx.setLineDash([]); ctx.stroke(it.path); }
      else if (it.kind === "image" && it.img) { ctx.globalAlpha = dim; ctx.strokeStyle = "#1C1C1B"; ctx.lineWidth = 1 / (s * matScale(it.m)); ctx.strokeRect(it.img.x, it.img.y, it.img.w, it.img.h); }
      lastAlpha = -1;
      continue;
    }
    const a = it.alpha * dim;
    if (it.kind === "path" && it.path) {
      if (it.fill) {
        const fa = a * it.fillAlpha;
        if (fa !== lastAlpha) { ctx.globalAlpha = fa; lastAlpha = fa; }
        ctx.fillStyle = it.fill.kind === "color" ? it.fill.v : it.fill.g;
        ctx.fill(it.path, it.fillRule);
      }
      if (it.stroke && it.sw > 0) {
        const sa = a * it.strokeAlpha;
        if (sa !== lastAlpha) { ctx.globalAlpha = sa; lastAlpha = sa; }
        ctx.strokeStyle = it.stroke.kind === "color" ? it.stroke.v : it.stroke.g;
        ctx.lineWidth = it.sw; ctx.lineCap = it.cap; ctx.lineJoin = it.join; ctx.miterLimit = it.miter;
        ctx.setLineDash(it.dash ?? []); if (it.dash) ctx.lineDashOffset = it.dashOff;
        if (it.align === "inside" || it.align === "outside") {
          // ด้านใน/นอก = เส้นหนา 2 เท่า ตัดด้วยรูปทรง (ใน) หรือด้านนอกรูปทรง (นอก)
          ctx.save();
          if (it.align === "inside") ctx.clip(it.path, it.fillRule);
          else { const o = new Path2D(OUTSIDE_RECT_D); o.addPath(it.path); ctx.clip(o, "evenodd"); }
          ctx.lineWidth = it.sw * 2;
          ctx.stroke(it.path);
          ctx.restore();
          lastAlpha = -1;
        } else ctx.stroke(it.path);
      }
    } else if (it.kind === "image" && it.img) {
      const im = scene.image(it.img.src);
      if (a !== lastAlpha) { ctx.globalAlpha = a; lastAlpha = a; }
      if (im) ctx.drawImage(im, it.img.x, it.img.y, it.img.w, it.img.h);
      else { ctx.fillStyle = "#EDE6DA"; ctx.fillRect(it.img.x, it.img.y, it.img.w, it.img.h); }
    } else if (it.kind === "text" && it.text) {
      if (a !== lastAlpha) { ctx.globalAlpha = a; lastAlpha = a; }
      ctx.font = it.text.font; ctx.textAlign = it.text.anchor; ctx.textBaseline = "alphabetic";
      if (it.fill) { ctx.fillStyle = it.fill.kind === "color" ? it.fill.v : it.fill.g; ctx.fillText(it.text.str, it.text.x, it.text.y); }
    }
  }
  while (clipDepth > 0) { ctx.restore(); clipDepth--; }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  return i;
}

/** คลิกโดนชิ้นไหน (บนสุดก่อน) · คืน index ของ item · skip = ข้ามชิ้นที่ทับ (Alt+คลิก เลือกชิ้นที่ถูกบัง) */
export function hitTest(ctx: CanvasRenderingContext2D, scene: VectorScene, view: View, sx: number, sy: number, opts: { tolPx?: number; skipVids?: Set<string>; includeLocked?: boolean; range?: [number, number] | null } = {}): number {
  const tol = (opts.tolPx ?? 4) / view.s;
  const px = (sx - view.tx) / view.s, py = (sy - view.ty) / view.s;
  const items = scene.items;
  const lo = opts.range ? opts.range[0] : 0, hi = opts.range ? opts.range[1] : items.length;
  for (let i = hi - 1; i >= lo; i--) {
    const it = items[i];
    if (it.hidden || (it.locked && !opts.includeLocked) || opts.skipVids?.has(it.vid)) continue;
    const b = it.bb;
    if (px < b[0] + it.ox - tol || px > b[2] + it.ox + tol || py < b[1] + it.oy - tol || py > b[3] + it.oy + tol) continue;
    const m = it.m;
    const sc = matScale(m);
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4] + it.ox, m[5] + it.oy);
    let inClip = true;
    for (let c = it.clip; c && inClip; c = c.parent) {
      inClip = c.paths.some((p) => { ctx.setTransform(p.m[0], p.m[1], p.m[2], p.m[3], p.m[4] + it.ox, p.m[5] + it.oy); return ctx.isPointInPath(p.p, px, py, p.rule); });
    }
    if (!inClip) continue;
    ctx.setTransform(m[0], m[1], m[2], m[3], m[4] + it.ox, m[5] + it.oy);
    if (it.kind === "path" && it.path) {
      if (it.fill && ctx.isPointInPath(it.path, px, py, it.fillRule)) return reset(ctx, i);
      ctx.lineWidth = Math.max(it.stroke ? it.sw : 0, (tol * 2) / sc);
      if (ctx.isPointInStroke(it.path, px, py)) return reset(ctx, i);
    } else return reset(ctx, i);   // รูป/ข้อความ: โดนกรอบ = โดน
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return -1;
}
const reset = (ctx: CanvasRenderingContext2D, i: number) => { ctx.setTransform(1, 0, 0, 1, 0, 0); return i; };

/** ชิ้น (ระดับที่เลือกได้) ที่อยู่ในกรอบลาก — Illustrator: แตะกรอบ = เลือก */
export function marqueeHits(scene: VectorScene, box: Box, mode: "group" | "direct", isolate: string | null): string[] {
  const out = new Set<string>();
  const lo = isolate ? scene.node(isolate)?.start ?? 0 : 0, hi = isolate ? scene.node(isolate)?.end ?? scene.items.length : scene.items.length;
  for (let i = lo; i < hi; i++) {
    const it = scene.items[i];
    if (it.hidden || it.locked) continue;
    const b = it.bb;
    if (b[0] > box[2] || b[2] < box[0] || b[1] > box[3] || b[3] < box[1]) continue;
    const t = scene.pickTarget(it.vid, mode, isolate);
    if (t) out.add(t);
  }
  return [...out];
}
