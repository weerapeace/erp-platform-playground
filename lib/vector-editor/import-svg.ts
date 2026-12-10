/**
 * Vector Editor — เตรียม SVG 1 หน้าให้ตัวแก้ไขใช้ (ไฟล์ pure ไม่พึ่ง DOM: รันใน Web Worker ได้ · เทสต์ใน Node ได้)
 *   สเปก 1 (ล้าง SVG) · 3 (ต้นไม้ Artboard > Layer > Group > Object + ชนิด) · 5 (รูปฝัง/ลิงก์หาย) · 22.2 (ตั้งชื่อจากไฟล์ต้นฉบับ)
 *
 *   1) ล้าง: ตัดสคริปต์ · on*= · foreignObject · แอนิเมชัน · ลิงก์ภายนอก (ลิงก์รูปภายนอก = "รูปลิงก์หาย")
 *   2) เลเยอร์: inkscape:groupmode="layer" (MuPDF/Inkscape) · <g> ชั้นบนสุดที่มีชื่อ (Illustrator SVG) · ไม่มี = ห่อเป็น "เลเยอร์ 1"
 *      ทุกเลเยอร์เขียนเป็น <g data-layer="ชื่อ"> · ย้าย inkscape:label → data-name (ชื่อไม่หายตอนส่งต่อเข้า Paper.js)
 *   3) ทุกชิ้นได้ data-vid="v<หน้า>-<ลำดับ>" (ตัวเชื่อมต้นไม้ ↔ ผ้าใบ ↔ Paper.js ในเซสชัน 2) · ชื่อจากไฟล์ = data-name
 *   4) รูปฝัง data:base64 → แยกเป็น bytes (images[]) แทนด้วย href="vector-img:<id>" (SVG ไม่บวม · ดึงรูปออกได้)
 *   5) ตัวอักษรของ MuPDF (<use data-text> ทีละตัว) → ห่อเป็น <g data-text-run> = 1 ข้อความในต้นไม้
 *   6) สี spot (เช่น CutContour) จาก lib/pdf-to-svg (inspect) → data-spot ที่ <path> ตามลำดับการวาด
 * ใช้ที่: lib/vector-editor/import.ts · เทสต์ lib/__tests__/vector-import.test.ts
 */
import { attr, decodeEntities, delAttr, localTag, parseXml, serializeXml, setAttr, type XEl, type XNode } from "./svg-xml";

export type VNodeType = "artboard" | "layer" | "group" | "clip" | "path" | "shape" | "text" | "image" | "use";
export type VTreeNode = {
  vid: string; type: VNodeType; name: string;
  /** ชื่อมาจากไฟล์ต้นฉบับ (ไม่ใช่ชื่อที่ระบบตั้งให้) */ named?: boolean;
  children?: VTreeNode[];
  spot?: string; font?: string; text?: string;
  /** รูปฝัง → รหัสใน images[] */ imageId?: string;
  /** รูปลิงก์ภายนอกที่หาย (ชื่อไฟล์) */ missingLink?: string;
  /** จำนวนจุดโหนดโดยประมาณ */ nodes?: number;
};
export type VImage = { id: string; mime: string; bytes: Uint8Array; width: number | null; height: number | null; page: number; name: string };
/** outlined = ตัวอักษรในไฟล์ถูกแปลงเป็นเส้นแล้ว (PDF/AI/EPS ผ่าน MuPDF text=path) → แสดงตรงต้นฉบับเสมอ ฟอนต์ไม่มีในคลังก็ไม่ต้องเตือน */
export type VFontUse = { name: string; count: number; outlined?: boolean };
export type PreparedPage = {
  svg: string; tree: VTreeNode; images: VImage[]; fonts: VFontUse[]; spots: VFontUse[]; layers: string[];
  missingLinks: string[]; removed: { scripts: number; external: number };
  width: number; height: number; mmPerUnit: number; objects: number; nodes: number;
};
export type PrepareOpts = {
  page: number;                 // เริ่ม 1
  /** ชื่อ spot ต่อ "การวาด" ตามลำดับ (fill/stroke) จาก MuPDF — null = สีธรรมดา */
  spotOps?: (string | null)[];
  /** ฟอนต์ที่ MuPDF เจอในหน้านี้ (ไฟล์ PDF/AI/EPS ตัวอักษรถูกแปลงเป็นเส้นแล้ว) */
  pdfFonts?: VFontUse[];
  /** ชื่อเลเยอร์สำรอง (ไม่มีเลเยอร์ในไฟล์) */
  fallbackLayer?: string;
  /** แหล่งไฟล์ svg = ใช้ <g> ชั้นบนที่มีชื่อเป็นเลเยอร์ (แบบ Illustrator) */
  topGroupsAsLayers?: boolean;
};

const DROP_TAGS = new Set(["script", "foreignobject", "iframe", "object", "embed", "audio", "video", "canvas", "handler", "listener", "animate", "animatemotion", "animatetransform", "animatecolor", "set", "discard"]);
const NON_DRAW = new Set(["defs", "clippath", "mask", "pattern", "symbol", "marker", "lineargradient", "radialgradient", "filter", "style", "title", "desc", "metadata", "font", "font-face"]);
const SHAPES = new Set(["rect", "circle", "ellipse", "line", "polyline", "polygon"]);
const IMG_MIME = /^data:(image\/(?:png|jpe?g|gif|webp|svg\+xml|bmp));base64,/i;
const AUTO_ID = /^(?:path|g|group|rect|circle|ellipse|line|polyline|polygon|text|tspan|image|use|clip|clip_?path|mask|font|svg|layer|defs|linear|radial|pattern|symbol|surface|shape|img)[-_]?\d+(?:[-_]\d+)*$/i;
const GENERIC_FONTS = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "inherit", "initial"]);
const UNIT_MM: Record<string, number> = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, "": 25.4 / 96 };

/** ค่าความยาว "210mm" → { v: 210, unit: "mm" } */
function len(s: string | undefined): { v: number; unit: string } | null {
  const m = /^\s*([\d.+-eE]+)\s*([a-z%]*)\s*$/.exec(s ?? "");
  if (!m) return null;
  const v = Number(m[1]);
  return Number.isFinite(v) ? { v, unit: m[2].toLowerCase() } : null;
}

/** ฟอนต์ตัวแรกจาก font-family: "'DB Helvethaica X', sans-serif" → DB Helvethaica X */
export function firstFontFamily(v: string | undefined | null): string | null {
  if (!v) return null;
  for (const part of v.split(",")) {
    const f = part.trim().replace(/^['"]|['"]$/g, "").trim();
    if (f && !GENERIC_FONTS.has(f.toLowerCase())) return f;
  }
  return null;
}
const styleProp = (style: string | undefined, prop: string) => {
  const m = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, "i").exec(style ?? "");
  return m ? m[1].trim() : undefined;
};

/** จำนวนจุดโหนดโดยประมาณของ path d (นับคำสั่งวาด ไม่นับ Z) */
export function pathNodeCount(d: string | undefined): number {
  if (!d) return 0;
  const m = d.match(/[MLCQAHVST]/gi);
  return m ? m.length : 0;
}

/** ชื่อไฟล์จากลิงก์ (C:\a\photo.psd / ../img/a.png / https://x/y.jpg?z) */
const baseName = (href: string) => decodeURIComponent(href.split(/[?#]/)[0].split(/[\\/]/).pop() || href).slice(0, 120);

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, "");
  if (typeof atob === "function") {
    const bin = atob(clean); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(Buffer.from(clean, "base64"));
}

/** ล้างค่า CSS: ตัด url() ภายนอก · javascript: · expression() */
function cleanCss(css: string, removed: { external: number }): string {
  return css
    .replace(/@import[^;]*;?/gi, () => { removed.external++; return ""; })
    .replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi, (m, _q, u: string) => (/^(#|data:)/i.test(u.trim()) ? m : (removed.external++, "none")))
    .replace(/expression\s*\(|javascript:/gi, () => { removed.external++; return ""; });
}

/**
 * SVG 1 หน้า → SVG ที่ล้างแล้ว + ต้นไม้โครงสร้าง + รูปฝังที่แยกออก
 * throw Error(ภาษาคน) ถ้าไม่ใช่ SVG
 */
export function prepareSvgPage(src: string, opts: PrepareOpts): PreparedPage {
  const roots = parseXml(src);
  const svg = roots.find((x): x is XEl => x.t === "el" && localTag(x.tag) === "svg");
  if (!svg) throw new Error("ไฟล์นี้ไม่ใช่ SVG ที่อ่านได้ (ไม่พบแท็ก <svg>)");
  const page = opts.page;
  const removed = { scripts: 0, external: 0 };
  const missingLinks: string[] = [];
  const images: VImage[] = [];
  const imageById = new Map<string, VImage>();       // id ของแท็ก <image> ใน defs → รูป (ให้ <use href="#image_2"> รู้ว่าเป็นรูป)
  const fontCount = new Map<string, number>();
  const spotCount = new Map<string, number>();
  const cssFontFamily = new Map<string, string>();    // .class → ฟอนต์ (จาก <style>)

  // ── 1) ล้าง ──
  const clean = (nodes: XNode[]): XNode[] => {
    const out: XNode[] = [];
    for (const x of nodes) {
      if (x.t === "raw") { if (x.raw.startsWith("<![CDATA[")) out.push(x); continue; }   // ตัดคอมเมนต์ / doctype
      if (x.t === "text") { out.push(x); continue; }
      const tag = localTag(x.tag);
      if (DROP_TAGS.has(tag)) { removed.scripts++; continue; }
      x.attrs = x.attrs.filter(([k, v]) => {
        const lk = k.toLowerCase();
        if (lk.startsWith("on")) { removed.scripts++; return false; }
        if (lk === "href" || lk === "xlink:href") {
          const val = v.trim();
          if (val.startsWith("#")) return true;
          if (tag === "image" && IMG_MIME.test(val)) return true;
          if (tag === "image" && /^vector-img:[\w-]+$/.test(val)) return true;   // รูปที่ตัวแปลงแยกไว้แล้ว (PNG/JPG อ้างอิง · PSD) — ไม่ใช่ลิงก์หาย
          if (tag === "image" && val) { missingLinks.push(baseName(val)); x.attrs.push(["data-missing-href", baseName(val)]); return false; }
          if (val) removed.external++;
          return false;
        }
        if (lk === "style") return true;
        if (/^javascript:/i.test(v.trim())) { removed.scripts++; return false; }
        return true;
      });
      const st = attr(x, "style");
      if (st) setAttr(x, "style", cleanCss(st, removed));
      if (tag === "style") {
        x.children = x.children.map((c) => (c.t === "el" ? c : { ...c, raw: cleanCss(c.raw, removed) }));
        const css = x.children.map((c) => (c.t === "el" ? "" : c.raw)).join("");
        for (const m of css.matchAll(/\.([\w-]+)\s*\{[^}]*font-family\s*:\s*([^;}]+)/gi)) { const f = firstFontFamily(m[2]); if (f) cssFontFamily.set(m[1], f); }
      }
      x.children = clean(x.children);
      out.push(x);
    }
    return out;
  };
  svg.children = clean(svg.children);
  svg.attrs = svg.attrs.filter(([k]) => !k.toLowerCase().startsWith("on"));

  // ── 2) รูปฝัง → bytes ──
  let imgSeq = 0;
  const visitImages = (nodes: XNode[]) => {
    for (const x of nodes) {
      if (x.t !== "el") continue;
      if (localTag(x.tag) === "image") {
        const key = attr(x, "xlink:href") != null ? "xlink:href" : "href";
        const v = attr(x, key) ?? "";
        const m = IMG_MIME.exec(v);
        if (m) {
          const id = `img${page}-${++imgSeq}`;
          const mime = m[1].toLowerCase().replace("jpg", "jpeg");
          const w = len(attr(x, "width"))?.v ?? null, h = len(attr(x, "height"))?.v ?? null;
          const ext = mime.split("/")[1].replace("svg+xml", "svg").replace("jpeg", "jpg");
          const im: VImage = { id, mime, bytes: base64ToBytes(v.slice(m[0].length)), width: w, height: h, page, name: `${attr(x, "id") || `image-${imgSeq}`}.${ext}` };
          images.push(im);
          setAttr(x, key, `vector-img:${id}`);
          const elId = attr(x, "id"); if (elId) imageById.set(elId, im);
        }
      }
      visitImages(x.children);
    }
  };
  visitImages(svg.children);

  // ── 3) ห่อตัวอักษรของ MuPDF (<use data-text>) ที่ติดกันเป็น 1 ข้อความ ──
  const wrapGlyphs = (el: XEl) => {
    const kids: XNode[] = [];
    let run: XEl[] = [];
    const flush = () => {
      if (run.length) {
        const text = run.map((u) => decodeEntities(attr(u, "data-text") ?? "")).join("");
        kids.push({ t: "el", tag: "g", attrs: [["data-text-run", text.slice(0, 200)]], children: run });
        run = [];
      }
    };
    for (const c of el.children) {
      if (c.t === "el" && localTag(c.tag) === "use" && attr(c, "data-text") != null) { run.push(c); continue; }
      if (c.t === "text" && !c.raw.trim() && run.length) continue;
      flush();
      if (c.t === "el" && !NON_DRAW.has(localTag(c.tag))) wrapGlyphs(c);
      kids.push(c);
    }
    flush();
    el.children = kids;
  };
  wrapGlyphs(svg);

  // ── 4) เลเยอร์ ──
  const isLayerEl = (x: XNode): x is XEl => x.t === "el" && localTag(x.tag) === "g" && attr(x, "inkscape:groupmode") === "layer";
  const hasInkLayers = (function find(nodes: XNode[]): boolean { return nodes.some((x) => x.t === "el" && (isLayerEl(x) || find((x as XEl).children))); })(svg.children);
  const fileName = (x: XEl): string | null => {
    const lab = attr(x, "inkscape:label") ?? attr(x, "data-name") ?? attr(x, "serif:id");
    if (lab?.trim()) return lab.trim().slice(0, 120);
    const title = x.children.find((c): c is XEl => c.t === "el" && localTag(c.tag) === "title");
    const tt = title?.children.map((c) => (c.t === "text" ? c.raw : "")).join("").trim();
    if (tt) return decodeEntities(tt).slice(0, 120);
    const id = attr(x, "id");
    if (id && !AUTO_ID.test(id) && !/^(font|clip|image|mask|pattern)_/i.test(id)) return id.replace(/_x([0-9A-F]{2,4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/_/g, " ").trim().slice(0, 120);
    return null;
  };
  const drawable = (x: XNode) => x.t === "el" && !NON_DRAW.has(localTag(x.tag));
  const layerG = (name: string, children: XNode[]): XEl => ({ t: "el", tag: "g", attrs: [["data-layer", name], ["data-name", name]], children });
  const fallback = opts.fallbackLayer ?? "เลเยอร์ 1";
  {
    const head: XNode[] = [], layers: XEl[] = [];
    let loose: XNode[] = [];
    const flushLoose = (name: string) => { if (loose.some(drawable)) layers.push(layerG(name, loose)); else head.push(...loose); loose = []; };
    if (hasInkLayers) {
      // MuPDF/Inkscape: เลเยอร์อาจซ้อนอยู่ใต้ <g> อื่น — ยกขึ้นมาไม่ได้ (เสีย transform) → ติดป้ายตรงที่มันอยู่
      const mark = (nodes: XNode[]) => { for (const x of nodes) if (x.t === "el") { if (isLayerEl(x)) { const n = attr(x, "inkscape:label")?.trim() || fallback; setAttr(x, "data-layer", n); setAttr(x, "data-name", n); } mark(x.children); } };
      mark(svg.children);
      for (const x of svg.children) { if (!drawable(x)) head.push(x); else if (x.t === "el" && containsLayer(x)) { flushLoose(fallback); layers.push(x); } else loose.push(x); }
      flushLoose("ไม่มีเลเยอร์");
    } else if (opts.topGroupsAsLayers && svg.children.some((x) => x.t === "el" && localTag(x.tag) === "g" && fileName(x))) {
      for (const x of svg.children) {
        if (!drawable(x)) { head.push(x); continue; }
        if (x.t === "el" && localTag(x.tag) === "g" && fileName(x)) { flushLoose("ไม่มีเลเยอร์"); const n = fileName(x)!; setAttr(x, "data-layer", n); setAttr(x, "data-name", n); layers.push(x); }
        else loose.push(x);
      }
      flushLoose("ไม่มีเลเยอร์");
    } else {
      for (const x of svg.children) (drawable(x) ? loose : head).push(x);
      flushLoose(fallback);
    }
    svg.children = [...head, ...layers];
  }
  function containsLayer(x: XEl): boolean { return attr(x, "data-layer") != null || x.children.some((c) => c.t === "el" && containsLayer(c)); }

  // ── 5) ไล่ทั้งต้นไม้: data-vid · ชื่อ · spot · ฟอนต์ · นับ ──
  let vidSeq = 0, objects = 0, nodesTotal = 0;
  const spotOps = opts.spotOps ?? [];
  const pdfFonts = opts.pdfFonts ?? [];
  const singlePdfFont = pdfFonts.length === 1 ? pdfFonts[0].name : undefined;
  // นับ path ที่วาดจริงก่อน — ถ้าเท่ากับจำนวนการวาดของ MuPDF ถึงจะติด spot ตามลำดับ (ไม่เท่า = ไม่เดา)
  const drawPaths: XEl[] = [];
  (function collect(nodes: XNode[]) { for (const x of nodes) if (x.t === "el" && !NON_DRAW.has(localTag(x.tag))) { if (localTag(x.tag) === "path") drawPaths.push(x); collect(x.children); } })(svg.children);
  const spotByEl = new Map<XEl, string>();
  if (spotOps.length && spotOps.length === drawPaths.length) drawPaths.forEach((p, i) => { const s = spotOps[i]; if (s) spotByEl.set(p, s); });
  else if (spotOps.some(Boolean)) for (const s of spotOps) if (s) spotCount.set(s, (spotCount.get(s) ?? 0) + 1);   // นับไว้แจ้งระดับไฟล์

  const usedNames = new Map<string, number>();
  const uniq = (n: string) => { const k = n.toLowerCase(); const c = (usedNames.get(k) ?? 0) + 1; usedNames.set(k, c); return c === 1 ? n : `${n} ${c}`; };

  const build = (x: XEl, inheritedFont: string | null): VTreeNode | null => {
    const tag = localTag(x.tag);
    if (NON_DRAW.has(tag)) return null;
    const vid = `v${page}-${++vidSeq}`;
    setAttr(x, "data-vid", vid);
    const own = fileName(x);
    const named = !!own;
    const finalName = (dflt: string) => { const n = own ? uniq(own) : dflt; if (own) setAttr(x, "data-name", n); return n; };
    const cls = attr(x, "class");
    const fontHere = firstFontFamily(attr(x, "font-family") ?? styleProp(attr(x, "style"), "font-family")) ?? (cls ? cls.split(/\s+/).map((c) => cssFontFamily.get(c)).find(Boolean) ?? null : null) ?? inheritedFont;

    if (attr(x, "data-layer") != null) {
      let kids = x.children.flatMap((c) => (c.t === "el" ? [build(c, fontHere)].filter(Boolean) as VTreeNode[] : []));
      // เลเยอร์ที่มีกลุ่มห่อไม่มีชื่ออยู่ตัวเดียว (เช่น กลุ่มกลับแกนของ DXF) → ยกลูกขึ้นมาในต้นไม้
      if (kids.length === 1 && kids[0].type === "group" && !kids[0].named) kids = kids[0].children ?? [];
      return { vid, type: "layer", name: attr(x, "data-layer")!, named: true, children: kids };
    }
    if (tag === "g" || tag === "a" || tag === "switch" || tag === "svg") {
      const run = attr(x, "data-text-run");
      if (run != null) {
        objects++;
        return { vid, type: "text", name: finalName(`ข้อความ "${run.trim().slice(0, 24) || "…"}"`), named, text: run, font: singlePdfFont };
      }
      const kids = x.children.flatMap((c) => (c.t === "el" ? [build(c, fontHere)].filter(Boolean) as VTreeNode[] : []));
      const isClip = !!attr(x, "clip-path") || !!attr(x, "mask");
      // กลุ่มไม่มีชื่อ มีลูกตัวเดียว = กลุ่มห่อของ (transform/clip) → ยกลูกขึ้นในต้นไม้ (SVG ไม่เปลี่ยน)
      if (!named && kids.length === 1 && !isClip) return kids[0];
      if (!kids.length) return null;
      return { vid, type: isClip ? "clip" : "group", name: finalName(isClip ? "กลุ่มตัดขอบ (clip)" : "กลุ่ม"), named, children: kids };
    }
    if (tag === "text") {
      const txt = decodeEntities(collectText(x)).replace(/\s+/g, " ").trim();
      objects++;
      if (fontHere) fontCount.set(fontHere, (fontCount.get(fontHere) ?? 0) + 1);
      return { vid, type: "text", name: finalName(`ข้อความ "${txt.slice(0, 24) || "…"}"`), named, text: txt, font: fontHere ?? undefined };
    }
    if (tag === "image") {
      objects++;
      const href = attr(x, "xlink:href") ?? attr(x, "href") ?? "";
      const id = href.startsWith("vector-img:") ? href.slice(11) : undefined;
      const miss = attr(x, "data-missing-href");
      const w = len(attr(x, "width"))?.v, h = len(attr(x, "height"))?.v;
      return { vid, type: "image", name: finalName(miss ? `รูปลิงก์หาย ${miss}` : `รูป${w && h ? ` ${Math.round(w)}×${Math.round(h)}` : ""}`), named, imageId: id, missingLink: miss ?? undefined };
    }
    if (tag === "use") {
      objects++;
      const ref = (attr(x, "xlink:href") ?? attr(x, "href") ?? "").replace(/^#/, "");
      const im = imageById.get(ref);
      if (im) return { vid, type: "image", name: finalName(`รูป ${im.width ?? "?"}×${im.height ?? "?"}`), named, imageId: im.id };
      return { vid, type: "use", name: finalName("สำเนาลิงก์ (use)"), named };
    }
    if (tag === "path" || SHAPES.has(tag)) {
      objects++;
      const nodes = tag === "path" ? pathNodeCount(attr(x, "d"))
        : tag === "line" ? 2 : tag === "polyline" || tag === "polygon" ? Math.floor(((attr(x, "points") ?? "").match(/[\d.eE+-]+/g)?.length ?? 0) / 2) : 4;
      nodesTotal += nodes;
      const spot = spotByEl.get(x) ?? attr(x, "data-spot");
      if (spot) { setAttr(x, "data-spot", spot); spotCount.set(spot, (spotCount.get(spot) ?? 0) + 1); }
      return { vid, type: tag === "path" ? "path" : "shape", name: finalName(tag === "path" ? "เส้น" : SHAPE_TH[tag] ?? tag), named, nodes, spot: spot ?? undefined };
    }
    return null;
  };
  const layersOut: VTreeNode[] = [];
  for (const c of svg.children) if (c.t === "el") { const n = build(c, null); if (n) layersOut.push(n); }
  // ชื่อเลเยอร์ (ซ้อนอยู่ใน clip ของ MuPDF ได้ → หาแบบลึก)
  const layerNames: string[] = [];
  (function walk(n: VTreeNode[]) { for (const t of n) { if (t.type === "layer" && !layerNames.includes(t.name)) layerNames.push(t.name); if (t.children) walk(t.children); } })(layersOut);

  for (const f of pdfFonts) fontCount.set(f.name, (fontCount.get(f.name) ?? 0) + f.count);
  delAttr(svg, "data-vid");

  // ── ขนาดหน้า ──
  const vb = (attr(svg, "viewBox") ?? "").split(/[\s,]+/).map(Number);
  const wl = len(attr(svg, "width")), hl = len(attr(svg, "height"));
  const width = vb.length === 4 && vb[2] > 0 ? vb[2] : wl?.v ?? 0;
  const height = vb.length === 4 && vb[3] > 0 ? vb[3] : hl?.v ?? 0;
  let mmPerUnit = UNIT_MM.px;
  if (wl && wl.unit in UNIT_MM && wl.unit !== "%") mmPerUnit = (wl.v * UNIT_MM[wl.unit]) / (width || wl.v);
  if (!attr(svg, "viewBox") && width && height) setAttr(svg, "viewBox", `0 0 ${width} ${height}`);

  const tree: VTreeNode = { vid: `v${page}-0`, type: "artboard", name: `หน้า ${page}`, children: layersOut };
  const toList = (m: Map<string, number>) => [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  return {
    svg: serializeXml([svg]), tree, images, fonts: toList(fontCount), spots: toList(spotCount), layers: layerNames,
    missingLinks: [...new Set(missingLinks)], removed, width, height, mmPerUnit, objects, nodes: nodesTotal,
  };
}

const SHAPE_TH: Record<string, string> = { rect: "สี่เหลี่ยม", circle: "วงกลม", ellipse: "วงรี", line: "เส้นตรง", polyline: "เส้นหลายจุด", polygon: "หลายเหลี่ยม" };

function collectText(x: XEl): string {
  return x.children.map((c) => (c.t === "text" ? c.raw : c.t === "el" ? collectText(c) : "")).join("");
}

/** แทน href="vector-img:<id>" ด้วย URL จริง (blob: สำหรับแสดงในหน้าเว็บ / data: สำหรับส่งออก) */
export function resolveImageRefs(svg: string, urlOf: (id: string) => string | undefined): string {
  return svg.replace(/(href=")vector-img:([\w-]+)"/g, (m, pre: string, id: string) => { const u = urlOf(id); return u ? `${pre}${u}"` : m; });
}

/** นับชิ้นทั้งหมดในต้นไม้ตามชนิด */
export function countTree(n: VTreeNode, out: Partial<Record<VNodeType, number>> = {}): Partial<Record<VNodeType, number>> {
  if (n.type !== "artboard") out[n.type] = (out[n.type] ?? 0) + 1;
  n.children?.forEach((c) => countTree(c, out));
  return out;
}
