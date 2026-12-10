/**
 * Vector Editor — ข้อความ → เส้น (ของกลาง · F1 · 2026-12-10)
 *   จัดเรียงตัวอักษรด้วย harfbuzzjs (สระบน/ล่าง วรรณยุกต์ ตัวการันต์ ภาษาไทยถูกต้อง — ผ่าน spike ทุกฟอนต์)
 *   ใช้ตอนส่งออก PDF ให้ข้อความยังเป็นเวกเตอร์ (ไม่ต้องมีฟอนต์ที่เครื่องปลายทาง) และ "แปลงข้อความเป็นเส้น" ในตัวแก้ไข
 *   ไลบรารี: /vendor/harfbuzzjs-1.6.4 (MIT · wasm ~180 KB gzip · โหลดเมื่อใช้ครั้งแรกเท่านั้น)
 *
 * ใช้:
 *   const d = await textToOutlines({ text: "ศุภณัฏฐ์", font: bytes, size: 12, x: 0, y: 20 });
 *   const { svg, missing } = await outlineSvgTexts(svgText, async (family, bold, italic) => bytesOrNull);
 * ข้อจำกัด: ขีดเส้นใต้ไม่ถูกวาด · ฟอนต์ที่หาไฟล์ไม่เจอ = ข้อความนั้นคงเป็น <text> (รายชื่ออยู่ใน missing)
 */
import { attr, delAttr, localTag, parseXml, serializeXml, setAttr, decodeEntities, type XEl, type XNode } from "./svg-xml";

/** ส่วนของ harfbuzzjs ที่ใช้ (ส่งเข้ามาได้ → เทสต์ใน Node ได้) */
export type HbLib = {
  Blob: new (b: ArrayBuffer | Uint8Array) => unknown;
  Face: new (blob: unknown, index?: number) => { upem: number };
  Font: new (face: unknown) => { glyphToJson(gid: number): { type: string; values: number[] }[] };
  Buffer: new () => { addText(t: string): void; guessSegmentProperties(): void; getGlyphInfos(): { codepoint: number }[]; getGlyphPositions(): { xAdvance: number; xOffset: number; yOffset: number }[] };
  shape(font: unknown, buf: unknown): void;
};

export const HARFBUZZ_SRC = "/vendor/harfbuzzjs-1.6.4/index.mjs";
let hbLoader: Promise<HbLib> | null = null;
export function loadHarfBuzz(): Promise<HbLib> {
  hbLoader ??= (import(/* webpackIgnore: true */ /* @vite-ignore */ HARFBUZZ_SRC) as Promise<HbLib>).catch((e) => { hbLoader = null; throw e; });
  return hbLoader;
}

export type OutlineOpts = {
  text: string;
  /** ไฟล์ฟอนต์ (ttf/otf) */
  font: Uint8Array | ArrayBuffer;
  /** ขนาดตัวอักษร (หน่วยเดียวกับ x/y) */
  size: number;
  /** จุดเริ่ม baseline บรรทัดแรก */
  x: number; y: number;
  anchor?: "start" | "middle" | "end";
  /** ระยะตัวอักษร (em) */
  letterSpacing?: number;
  /** ระยะบรรทัด (หน่วยเดียวกับ size) · ค่าเริ่มต้น 1.2 × size */
  lineHeight?: number;
};

type Prepared = { font: InstanceType<HbLib["Font"]>; upem: number };
const prepCache = new WeakMap<object, Prepared>();
function prepare(hb: HbLib, bytes: Uint8Array | ArrayBuffer): Prepared {
  const key = bytes as object;
  let p = prepCache.get(key);
  if (!p) { const face = new hb.Face(new hb.Blob(bytes)); p = { font: new hb.Font(face), upem: face.upem }; prepCache.set(key, p); }
  return p;
}
const n2 = (v: number) => String(Math.round(v * 100) / 100);

/** 1 บรรทัด → d + ความกว้าง (ใช้ hb ที่โหลดแล้ว) */
export function shapeLine(hb: HbLib, bytes: Uint8Array | ArrayBuffer, text: string, size: number, x0: number, y0: number, anchor: OutlineOpts["anchor"] = "start", letterSpacing = 0): { d: string; width: number } {
  const { font, upem } = prepare(hb, bytes);
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties();
  hb.shape(font, buf);
  const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
  const s = size / upem, ls = letterSpacing * size;
  let width = 0;
  for (let i = 0; i < infos.length; i++) width += pos[i].xAdvance * s + (pos[i].xAdvance ? ls : 0);
  const shift = anchor === "middle" ? -width / 2 : anchor === "end" ? -width : 0;
  let x = x0 + shift, d = "";
  for (let i = 0; i < infos.length; i++) {
    const p = pos[i];
    const gx = x + p.xOffset * s, gy = y0 - p.yOffset * s;
    for (const c of font.glyphToJson(infos[i].codepoint)) {
      const v = c.values; const P = (j: number) => `${n2(gx + v[j] * s)} ${n2(gy - v[j + 1] * s)}`;
      if (c.type === "M") d += "M" + P(0); else if (c.type === "L") d += "L" + P(0);
      else if (c.type === "Q") d += "Q" + P(0) + " " + P(2); else if (c.type === "C") d += "C" + P(0) + " " + P(2) + " " + P(4); else if (c.type === "Z") d += "Z";
    }
    x += p.xAdvance * s + (p.xAdvance ? ls : 0);
  }
  return { d, width };
}

/** ข้อความ (หลายบรรทัดได้ด้วย \n) → path d */
export function outlineWith(hb: HbLib, o: OutlineOpts): string {
  const lh = o.lineHeight ?? o.size * 1.2;
  return o.text.split("\n").map((ln, i) => shapeLine(hb, o.font, ln, o.size, o.x, o.y + i * lh, o.anchor, o.letterSpacing).d).join("");
}

/** ข้อความ → path d (โหลด harfbuzz ให้เอง) */
export async function textToOutlines(o: OutlineOpts): Promise<string> {
  return outlineWith(await loadHarfBuzz(), o);
}

/* ───────── ทั้งไฟล์ SVG: แทน <text> ด้วย <path> ───────── */

export type FontResolver = (family: string, bold: boolean, italic: boolean) => Promise<Uint8Array | ArrayBuffer | null>;
const FONT_PROPS = ["font-family", "font-size", "font-weight", "font-style", "text-anchor", "letter-spacing", "text-decoration", "font", "font-variant", "dominant-baseline", "white-space", "xml:space"];
type Inh = Record<string, string>;

function styleMap(el: XEl): Inh {
  const m: Inh = {};
  for (const [k, v] of el.attrs) if (FONT_PROPS.includes(k)) m[k] = v;
  for (const part of (attr(el, "style") ?? "").split(";")) { const i = part.indexOf(":"); if (i > 0) m[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return m;
}
const textContent = (n: XNode): string => (n.t === "text" ? decodeEntities(n.raw) : n.t === "el" ? n.children.map(textContent).join("") : "");
const num = (v: string | undefined, d: number) => { const f = parseFloat(v ?? ""); return Number.isFinite(f) ? f : d; };

/** แปลงทุก <text> ในไฟล์เป็น <path> (คงสี/transform/ชื่อชิ้น) · ฟอนต์ไหนหาไฟล์ไม่เจอ → คงไว้เป็นข้อความ */
export async function outlineSvgTexts(svg: string, fontFor: FontResolver, hbIn?: HbLib): Promise<{ svg: string; converted: number; missing: string[] }> {
  const nodes = parseXml(svg);
  const jobs: { el: XEl; inh: Inh }[] = [];
  const walk = (list: XNode[], inh: Inh) => {
    for (const n of list) {
      if (n.t !== "el") continue;
      const here = { ...inh, ...styleMap(n) };
      if (localTag(n.tag) === "text") { jobs.push({ el: n, inh: here }); continue; }
      walk(n.children, here);
    }
  };
  walk(nodes, {});
  if (!jobs.length) return { svg, converted: 0, missing: [] };
  const hb = hbIn ?? await loadHarfBuzz();
  const missing = new Set<string>();
  const fontCache = new Map<string, Promise<Uint8Array | ArrayBuffer | null>>();
  let converted = 0;
  for (const { el, inh } of jobs) {
    const family = (inh["font-family"] ?? "Sarabun").split(",")[0].replace(/['"]/g, "").trim();
    const bold = /^(bold|bolder|[6-9]00)$/.test(inh["font-weight"] ?? ""), italic = /italic|oblique/.test(inh["font-style"] ?? "");
    const key = `${family}|${bold}|${italic}`;
    if (!fontCache.has(key)) fontCache.set(key, fontFor(family, bold, italic).catch(() => null));
    const bytes = await fontCache.get(key)!;
    if (!bytes) { missing.add(family); continue; }
    const size = num(inh["font-size"], 16);
    const anchor = (inh["text-anchor"] === "middle" || inh["text-anchor"] === "end" ? inh["text-anchor"] : "start") as OutlineOpts["anchor"];
    const lsRaw = inh["letter-spacing"] ?? "";
    const ls = lsRaw.endsWith("em") ? parseFloat(lsRaw) : Number.isFinite(parseFloat(lsRaw)) ? parseFloat(lsRaw) / size : 0;
    let x = num(attr(el, "x"), 0), y = num(attr(el, "y"), 0);
    const spans = el.children.filter((c): c is XEl => c.t === "el" && localTag(c.tag) === "tspan");
    let d = "";
    if (spans.length) {
      for (const sp of spans) {
        const sInh = { ...inh, ...styleMap(sp) };
        x = attr(sp, "x") != null ? num(attr(sp, "x"), x) : x;
        y = attr(sp, "y") != null ? num(attr(sp, "y"), y) : y + num(attr(sp, "dy"), 0);
        const t = textContent(sp);
        if (t.trim()) d += shapeLine(hb, bytes, t, num(sInh["font-size"], size), x, y, anchor, ls).d;
      }
    } else d = shapeLine(hb, bytes, textContent(el), size, x, y, anchor, ls).d;
    // <text> → <path> ตัวเดิม (คง id/ชื่อ/transform/fill)
    el.tag = el.tag.replace(/text$/i, "path");
    el.children = [];
    for (const k of ["x", "y", "dx", "dy", "rotate", "textLength", "lengthAdjust", ...FONT_PROPS]) delAttr(el, k);
    const st = (attr(el, "style") ?? "").split(";").filter((p) => { const k = p.split(":")[0]?.trim(); return k && !FONT_PROPS.includes(k); }).join(";");
    if (st) setAttr(el, "style", st); else delAttr(el, "style");
    if (!attr(el, "fill") && !/(^|;)\s*fill\s*:/.test(st)) {
      const spanFill = spans.map((s) => attr(s, "fill") ?? /fill\s*:\s*([^;]+)/.exec(attr(s, "style") ?? "")?.[1]).find(Boolean);
      if (spanFill) setAttr(el, "fill", spanFill.trim());
    }
    setAttr(el, "d", d || "M0 0");
    setAttr(el, "data-ve-outlined", family);
    converted++;
  }
  return { svg: serializeXml(nodes), converted, missing: [...missing] };
}
