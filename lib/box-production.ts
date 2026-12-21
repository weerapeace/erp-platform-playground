/**
 * 📦 Box Studio — ไฟล์ผลิตส่งร้าน (รอบ 1 · เจ้าของเลือกข้อ 2 + 4) · สูตรล้วน อ่านชิ้นจาก generateParts ตัวเดียวกับหน้าจอ
 *   productionDxf : DXF R12 หน่วย มม. แยกชั้น CUT / CREASE / PERF (ปรุ) / HALF (ตัดครึ่ง) / BLEED (ตกขอบ) / SAFE (ระยะปลอดภัย) / GLUE (พื้นที่ทากาว)
 *                   ชื่อชั้นมีด/พับ ใช้โปรไฟล์ร้านเดียวกับ SVG (LayerProfile) · ตกขอบ/ระยะปลอดภัยใช้ค่าในงานลาย (artwork.bleed/safe)
 *   preflight     : ตรวจก่อนส่งร้าน → รายการ "ต้องแก้" / "เตือน" พร้อมจุดบนแบบ (at) ให้กดชี้ได้
 *   ใช้ที่: app/misc/box-studio/export-panel.tsx · editor.tsx (แท็บข้อผิดพลาด) · เทสต์ lib/__tests__/box-templates.test.ts
 */
import { round, type Generated, type Part, type PartCode, type Pt } from "@/lib/box-studio";
import { DEFAULT_BLEED, DEFAULT_SAFE, isGluePanel, offsetPolygon } from "@/lib/box-artwork";
import { boardParts, DEFAULT_LAYERS, layoutParts, type LayerProfile } from "@/lib/box-studio-export";
import { polyBounds } from "@/lib/box-studio";

export type ProdLayer = "CUT" | "CREASE" | "PERF" | "HALF" | "BLEED" | "SAFE" | "GLUE";
/** สี ACI ของแต่ละชั้น + ชื่อไทย (แสดงในหน้าจอ) */
export const PROD_LAYERS: { key: ProdLayer; aci: number; color: string; th: string; en: string }[] = [
  { key: "CUT", aci: 1, color: "#cf392c", th: "เส้นตัด", en: "Cut" },
  { key: "CREASE", aci: 5, color: "#1164bb", th: "รอยพับ", en: "Crease" },
  { key: "PERF", aci: 6, color: "#c026d3", th: "เส้นปรุ", en: "Perforation" },
  { key: "HALF", aci: 30, color: "#ea580c", th: "ตัดครึ่ง (ไม่ขาด)", en: "Half-cut" },
  { key: "BLEED", aci: 3, color: "#16a34a", th: "ตกขอบ", en: "Bleed" },
  { key: "SAFE", aci: 4, color: "#0891b2", th: "ระยะปลอดภัย", en: "Safe area" },
  { key: "GLUE", aci: 2, color: "#ca8a04", th: "พื้นที่ทากาว", en: "Glue area" },
];

export type ProdOpts = { bleed?: number; safe?: number; layers?: LayerProfile; include?: Partial<Record<ProdLayer, boolean>> };
type Seg = [Pt, Pt];

/** เส้นของชิ้นเดียว แยกตามชั้น (พิกัดชิ้นเดิม) */
export function partLayers(part: Part, o: ProdOpts = {}): Record<ProdLayer, Seg[]> {
  const bleed = o.bleed ?? DEFAULT_BLEED, safe = o.safe ?? DEFAULT_SAFE;
  const ring = (pts: Pt[]): Seg[] => pts.map((p, i) => [p, pts[(i + 1) % pts.length]] as Seg);
  const out: Record<ProdLayer, Seg[]> = { CUT: [], CREASE: [], PERF: [], HALF: [], BLEED: [], SAFE: [], GLUE: [] };
  out.CUT.push(...ring(part.outline), ...(part.holes ?? []).flatMap(ring));
  out.CREASE.push(...part.creases.map((c) => [c.a, c.b] as Seg));
  for (const l of part.lines ?? []) (l.kind === "perf" ? out.PERF : l.kind === "half" ? out.HALF : out.CUT).push([l.a, l.b]);
  const printable = !part.material && part.panels.length > 0;
  if (printable && bleed > 0) out.BLEED.push(...ring(offsetPolygon(part.outline, bleed)));
  if (printable && safe > 0) for (const pn of part.panels) if (!isGluePanel(part, pn)) out.SAFE.push(...ring(offsetPolygon(pn.poly, -safe)));
  out.GLUE.push(...part.glue.flatMap(ring));
  return out;
}

/** DXF R12 ASCII (มม.) ของชิ้นที่ให้ วางเรียงแบบเดียวกับ SVG 1:1 · แกน Y กลับขึ้นบนตามมาตรฐาน DXF */
export function productionDxf(parts: Part[], copies: (p: Part) => number, o: ProdOpts = {}): string {
  const L = o.layers ?? DEFAULT_LAYERS;
  const name = (k: ProdLayer) => (k === "CUT" ? L.cutName : k === "CREASE" ? L.creaseName : k);
  const on = (k: ProdLayer) => o.include?.[k] !== false;
  const lay = layoutParts(parts, copies);
  const m = Math.max(o.bleed ?? DEFAULT_BLEED, 0) + 2;
  const H = lay.h + 2 * m, W = lay.w + 2 * m;
  const n = (v: number) => { const r = round(v, 3); return Object.is(r, -0) ? "0" : String(r); };
  const out: string[] = [];
  const line = (layer: string, a: Pt, b: Pt) => out.push("0", "LINE", "8", layer, "10", n(a[0]), "20", n(H - a[1]), "30", "0", "11", n(b[0]), "21", n(H - b[1]), "31", "0");
  const layers = PROD_LAYERS.filter((x) => on(x.key));
  out.push("0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "4", "9", "$EXTMIN", "10", "0", "20", "0", "9", "$EXTMAX", "10", n(W), "20", n(H), "0", "ENDSEC");
  out.push("0", "SECTION", "2", "TABLES", "0", "TABLE", "2", "LAYER", "70", String(layers.length));
  for (const x of layers) out.push("0", "LAYER", "2", name(x.key), "70", "0", "62", String(x.aci), "6", "CONTINUOUS");
  out.push("0", "ENDTAB", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES");
  for (const pl of lay.placed) {
    const b = polyBounds(pl.part.outline), ox = pl.x - b.minX + m, oy = pl.y - b.minY + m;
    const segs = partLayers(pl.part, o);
    for (const x of layers) for (const [a, c] of segs[x.key]) line(name(x.key), [a[0] + ox, a[1] + oy], [c[0] + ox, c[1] + oy]);
  }
  out.push("0", "ENDSEC", "0", "EOF");
  return out.join("\r\n") + "\r\n";
}

/** ทั้งชุด: prototype = อย่างละ 1 · production = ครบตามยอดผลิต (เฉพาะชิ้นกระดาษ) */
export const setDxf = (g: Generated, mode: "prototype" | "production", quantity: number, o: ProdOpts = {}) =>
  productionDxf(boardParts(g.parts), (p) => (mode === "prototype" ? 1 : p.perSet * quantity), o);

/** อ่าน DXF ที่ productionDxf สร้างกลับ → จำนวนเส้นต่อชั้น (ใช้ในเทสต์/ตรวจไฟล์) */
export function readDxfCounts(dxf: string): Record<string, number> {
  const t = dxf.split(/\r?\n/), out: Record<string, number> = {};
  for (let i = 0; i < t.length - 3; i++) if (t[i] === "0" && t[i + 1] === "LINE" && t[i + 2] === "8") out[t[i + 3]] = (out[t[i + 3]] ?? 0) + 1;
  return out;
}

// ─── ตรวจก่อนส่งร้าน ───
export type PreflightItem = { level: "error" | "warning"; part: PartCode; th: string; en: string; at: Pt | null };
const E = 1e-4;
const same = (a: Pt, b: Pt, e = E) => Math.abs(a[0] - b[0]) < e && Math.abs(a[1] - b[1]) < e;
const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const segKey = (a: Pt, b: Pt) => [a, b].map((q) => q.map((v) => v.toFixed(3)).join(",")).sort().join("|");
function onSeg(p: Pt, a: Pt, b: Pt, e = 0.01) {
  const L = len(a, b);
  if (L < E) return same(p, a, e);
  const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L);
  if (t < -e / L || t > 1 + e / L) return false;
  return Math.hypot(p[0] - (a[0] + t * (b[0] - a[0])), p[1] - (a[1] + t * (b[1] - a[1]))) <= e;
}
function crossAt(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const r: Pt = [b[0] - a[0], b[1] - a[1]], s: Pt = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? [a[0] + t * r[0], a[1] + t * r[1]] : null;
}
function inside([x, y]: Pt, poly: Pt[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const onRing = (p: Pt, ring: Pt[]) => ring.some((a, i) => onSeg(p, a, ring[(i + 1) % ring.length]));
const inOrOn = (p: Pt, ring: Pt[]) => inside(p, ring) || onRing(p, ring);

/**
 * ตรวจไฟล์ก่อนส่งร้าน · ต้องแก้ = มีดตัด/กดผิดจริง (เส้นเปิด · เส้นซ้ำ · ตัดกันเอง · มีดทับพับ · เส้นหลุดออกนอกชิ้น)
 * เตือน = ทำได้แต่เสี่ยง (เส้นสั้นมาก · ช่องเจาะชิดขอบ · รอยพับปลายลอย)
 */
export function preflight(g: Pick<Generated, "parts">, o: { minSeg?: number; edgeGap?: number } = {}): PreflightItem[] {
  const minSeg = o.minSeg ?? 0.5, edgeGap = o.edgeGap ?? 3;
  const out: PreflightItem[] = [];
  for (const part of g.parts) {
    const P = (level: PreflightItem["level"], th: string, en: string, at: Pt | null) => out.push({ level, part: part.code, th: `${part.th}: ${th}`, en: `${part.en}: ${en}`, at });
    const ol = part.outline, n = ol.length;
    if (n < 3) { P("error", "เส้นตัดไม่ปิด (เส้นเปิด) — มีดตัดชิ้นไม่ขาด", "cut line is not closed (open path)", ol[0] ?? null); continue; }
    const rings = [ol, ...(part.holes ?? [])];
    const cutSegs: Seg[] = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]] as Seg));
    for (const l of part.lines ?? []) if (l.kind === "cut") cutSegs.push([l.a, l.b]);
    // เส้นยาวศูนย์ / สั้นมาก / ซ้ำ
    const keys = new Map<string, number>();
    for (const [a, b] of cutSegs) {
      const L = len(a, b);
      if (L < E) P("error", "มีจุดซ้อนกัน (เส้นยาวศูนย์)", "zero-length segment", a);
      else if (L < minSeg) P("warning", `เส้นตัดสั้นมาก ${round(L, 2)} มม. — เครื่องอาจตัดไม่เรียบ`, `very short cut segment ${round(L, 2)} mm`, a);
      const k = segKey(a, b);
      keys.set(k, (keys.get(k) ?? 0) + 1);
      if (keys.get(k) === 2) P("error", "เส้นตัดซ้ำ — มีดจะวิ่งซ้ำ/บล็อกมีดซ้อน", "duplicate cut line", mid(a, b));
    }
    // ตัดกันเอง (ในขอบนอก)
    const os: Seg[] = ol.map((p, i) => [p, ol[(i + 1) % n]] as Seg);
    let crossed = false;
    for (let i = 0; i < n && !crossed; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const x = crossAt(os[i][0], os[i][1], os[j][0], os[j][1]);
      if (x) { P("error", "เส้นตัดตัดกันเอง", "cut line crosses itself", x); crossed = true; break; }
    }
    // ช่องเจาะ
    const ob = polyBounds(ol);
    for (const h of part.holes ?? []) {
      if (h.length < 3) { P("error", "ช่องเจาะไม่ปิด (เส้นเปิด)", "hole is not closed (open path)", h[0] ?? null); continue; }
      if (!h.every((p) => inside(p, ol))) { P("error", "ช่องเจาะทะลุขอบชิ้น", "hole runs past the edge", h.find((p) => !inside(p, ol)) ?? h[0]); continue; }
      const hb = polyBounds(h);
      const gap = Math.min(hb.minX - ob.minX, hb.minY - ob.minY, ob.maxX - hb.maxX, ob.maxY - hb.maxY);
      const near = Math.min(...h.map((p) => Math.min(...os.map(([a, b]) => distSeg(p, a, b)))));
      if (Math.min(gap, near) < edgeGap) P("warning", `ช่องเจาะชิดขอบ ${round(Math.min(gap, near), 1)} มม. — กระดาษอาจขาด`, `hole only ${round(Math.min(gap, near), 1)} mm from the edge`, [(hb.minX + hb.maxX) / 2, (hb.minY + hb.maxY) / 2]);
    }
    // รอยพับ: ซ้ำ · ทับเส้นตัด · หลุดนอกชิ้น · ปลายลอย
    const ck = new Set<string>();
    const ends: Pt[] = part.creases.flatMap((c) => [c.a, c.b]);
    for (const c of part.creases) {
      const k = segKey(c.a, c.b);
      if (ck.has(k)) P("error", "รอยพับซ้ำ — บล็อกจะกดซ้ำ", "duplicate crease", mid(c.a, c.b));
      ck.add(k);
      if (len(c.a, c.b) < E) { P("error", "รอยพับยาวศูนย์", "zero-length crease", c.a); continue; }
      const m = mid(c.a, c.b);
      if (cutSegs.some(([a, b]) => onSeg(c.a, a, b) && onSeg(c.b, a, b) && onSeg(m, a, b))) { P("error", "เส้นมีดทับรอยพับ", "cut line overlaps a crease", m); continue; }
      if (!inOrOn(m, ol)) { P("error", "รอยพับอยู่นอกชิ้น", "crease outside the part", m); continue; }
      for (const e of [c.a, c.b]) {
        const tied = cutSegs.some(([a, b]) => onSeg(e, a, b)) || ends.filter((q) => same(q, e, 0.01)).length > 1
          || part.creases.some((d) => d !== c && onSeg(e, d.a, d.b));
        if (!tied) { P("warning", "รอยพับปลายลอย ไม่ชนเส้นตัด — ตรวจว่าตั้งใจ", "crease ends in mid-air (not on a cut line)", e); break; }
      }
    }
    // เส้นปรุ/ตัดครึ่ง ต้องอยู่ในชิ้น
    for (const l of part.lines ?? []) {
      if (len(l.a, l.b) < E) { P("error", "เส้นปรุ/ตัดครึ่งยาวศูนย์", "zero-length perforation/half-cut", l.a); continue; }
      if (!inOrOn(l.a, ol) || !inOrOn(l.b, ol)) P("error", l.kind === "perf" ? "เส้นปรุหลุดออกนอกชิ้น" : l.kind === "half" ? "เส้นตัดครึ่งหลุดออกนอกชิ้น" : "เส้นตัดหลุดออกนอกชิ้น", "line runs outside the part", mid(l.a, l.b));
    }
  }
  return out;
}
function distSeg(p: Pt, a: Pt, b: Pt) {
  const L = len(a, b);
  if (L < E) return len(p, a);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (L * L)));
  return Math.hypot(p[0] - (a[0] + t * (b[0] - a[0])), p[1] - (a[1] + t * (b[1] - a[1])));
}
