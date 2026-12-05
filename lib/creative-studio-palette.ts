// ============================================================
// 🎨 Creative Studio รอบ 12 — โทนสี (กติกาบริสุทธิ์ ใช้ทั้งหน้าและ API · มีเทสต์)
//   ข้อ 1: docColors = สีที่แบบร่างใช้จริง (ทุกขนาด) · recolorDocs = เปลี่ยนสีเดิม → สีใหม่ ทุกจุดทุกขนาดพร้อมกัน
//          (พื้น · ตัวหนังสือ (+ขอบ/เงา/เรือง/ไล่สี ที่คิดจากสีตัวหนังสือ) · กล่อง/เส้น · ชิ้นเวกเตอร์ที่เคยเปลี่ยนสี)
//   ข้อ 2: parseHexList = วางรหัสสีจาก Coolors / Adobe Color (ลิงก์หรือข้อความ) · matchPalette = จับคู่ตามความสว่าง
//   ข้อ 6: extractColors = ดึงสีหลักจากพิกเซลรูป (คิดในเบราว์เซอร์ ไม่ส่งรูปออก)
//   ข้อ 3–4: cleanPsPalette = ตัวเลือกตอนส่ง Photoshop (Swatches · แถบสี "Palette" · ปรับโทนรูป Gradient Map %)
//   ข้อ 5/7: คลังชุดสี = ตาราง studio_palettes (kind saved = ของแบรนด์ · preset = ชุดสำเร็จรูป ผู้ดูแลแก้)
// ============================================================
import type { CardDoc, CardEl } from "@/lib/gift-card-design";

export const PALETTES_TABLE = "studio_palettes";
export const PALETTE_MIN = 2;
export const PALETTE_MAX = 10;
export const SAVED_MAX_PER_BRAND = 60;

export type PaletteColor = { hex: string; name: string };
export type PaletteKind = "saved" | "preset";
export type PaletteRow = {
  id: string; kind: PaletteKind; brand_id: string | null; name: string; colors: PaletteColor[];
  sort_order: number; source: string; created_by: string | null; created_by_name: string | null;
  created_at: string; updated_at: string; deleted_at: string | null;
};
export const PALETTE_SELECT = "id, kind, brand_id, name, colors, sort_order, source, created_by, created_by_name, created_at, updated_at, deleted_at";

/** ที่มาของสี (แท็บในป๊อปโทนสี) */
export type PaletteSource = "ref" | "preset" | "product" | "paste" | "saved";

const HEX6 = /^#[0-9a-f]{6}$/;
/** "#ABC" / "abc123" / "#AbC123" → "#aabbcc" · ไม่ใช่สี = null */
export function normHex(v: unknown): string | null {
  let s = String(v ?? "").trim().toLowerCase();
  if (!s) return null;
  if (!s.startsWith("#")) s = `#${s}`;
  if (/^#[0-9a-f]{3}$/.test(s)) s = `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  return HEX6.test(s) ? s : null;
}

/** ความสว่าง 0–1 (สูตรเดียวกับ lib/creative-studio-drafts lightness) */
export function lum(hex: string): number {
  const h = normHex(hex);
  if (!h) return 1;
  const n = parseInt(h.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/**
 * ข้อ 2: รหัสสีจากข้อความที่วาง — ลิงก์ Coolors (coolors.co/264653-2a9d8f-…), Adobe Color, "#264653, #2A9D8F", rgb(38,70,83)
 * ได้สีไม่ซ้ำ ตามลำดับที่เจอ ไม่เกิน PALETTE_MAX
 */
export function parseHexList(text: string): string[] {
  const out: string[] = [];
  const add = (h: string | null) => { if (h && !out.includes(h) && out.length < PALETTE_MAX) out.push(h); };
  const src = String(text ?? "").slice(0, 4000);
  const re = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})[^)]*\)|#?\b([0-9a-f]{6}|[0-9a-f]{3})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (m[1] !== undefined) {
      const c = [m[1], m[2], m[3]].map((x) => Math.min(255, Number(x)));
      add(`#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}`);
    } else {
      const tok = m[4];
      // ตัวเลขล้วน 3 หลัก (เช่น "100") ไม่นับเป็นสี เว้นแต่มี # นำหน้า
      if (tok.length === 3 && !m[0].startsWith("#") && /^\d+$/.test(tok)) continue;
      if (tok.length === 6 && !m[0].startsWith("#") && /^\d+$/.test(tok) && !/coolors|color/i.test(src)) continue;
      add(normHex(tok));
    }
  }
  return out;
}

// ─── สีที่แบบร่างใช้ ───

type Face = { bg: CardDoc["bg"]; els: CardEl[] };
const facesOf = (doc: CardDoc): Face[] => [{ bg: doc.bg, els: doc.els }, ...(doc.inside ? [doc.inside] : [])];

/** ข้อ 1: สีทุกสีที่แบบร่างใช้ (ทุกขนาด) เรียงจากใช้บ่อยสุด · where = ใช้ที่ไหนบ้าง */
export type UsedColor = { hex: string; count: number; where: ("bg" | "text" | "shape" | "line" | "vector")[] };
export function docColors(docs: Record<string, CardDoc> | CardDoc[]): UsedColor[] {
  const map = new Map<string, UsedColor>();
  const hit = (v: string | undefined | null, w: UsedColor["where"][number]) => {
    const h = normHex(v); if (!h) return;
    const cur = map.get(h) ?? { hex: h, count: 0, where: [] };
    cur.count++; if (!cur.where.includes(w)) cur.where.push(w);
    map.set(h, cur);
  };
  for (const doc of Array.isArray(docs) ? docs : Object.values(docs)) {
    if (!doc) continue;
    for (const f of facesOf(doc)) {
      if (!f.bg.image) hit(f.bg.color, "bg");
      for (const e of f.els) {
        if (e.kind === "text") hit(e.style?.color, "text");
        else if (e.kind === "shape") {
          if (e.shape === "line") hit(e.stroke, "line");
          else { hit(e.fill, "shape"); hit(e.stroke, "line"); }
        } else if (e.kind === "image" && e.recolor) for (const v of Object.values(e.recolor)) hit(v, "vector");
      }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || lum(a.hex) - lum(b.hex));
}

/** map สีเดิม → สีใหม่ ที่ใช้ได้จริง (ตัดคู่ที่ไม่ใช่สี / ไม่เปลี่ยน) */
export function cleanColorSwap(map: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(map ?? {})) {
    const a = normHex(k), b = normHex(v);
    if (a && b && a !== b) out[a] = b;
  }
  return out;
}

function recolorFace(f: Face, m: Record<string, string>): Face {
  const sw = (v: string | undefined) => { const h = normHex(v); return h && m[h] ? m[h] : v; };
  return {
    bg: { ...f.bg, color: sw(f.bg.color) ?? f.bg.color },
    els: f.els.map((e) => {
      if (e.kind === "text" && e.style) { const c = sw(e.style.color); return c === e.style.color ? e : { ...e, style: { ...e.style, color: c ?? e.style.color } }; }
      if (e.kind === "shape") {
        const fill = e.fill ? sw(e.fill) : e.fill, stroke = e.stroke ? sw(e.stroke) : e.stroke;
        return fill === e.fill && stroke === e.stroke ? e : { ...e, fill, stroke };
      }
      if (e.kind === "image" && e.recolor) {
        const rc: Record<string, string> = {};
        let changed = false;
        for (const [k, v] of Object.entries(e.recolor)) { const n = sw(v) ?? v; rc[k] = n; if (n !== v) changed = true; }
        return changed ? { ...e, recolor: rc } : e;
      }
      return e;
    }),
  };
}

/** ข้อ 1: เปลี่ยนสีเดิม → สีใหม่ ในแบบร่าง 1 ขนาด (คืนตัวเดิมถ้าไม่มีอะไรเปลี่ยน) */
export function recolorDoc(doc: CardDoc, map: Record<string, string>): CardDoc {
  const m = cleanColorSwap(map);
  if (!Object.keys(m).length) return doc;
  const out = recolorFace({ bg: doc.bg, els: doc.els }, m);
  return { ...doc, bg: out.bg, els: out.els, ...(doc.inside ? { inside: recolorFace(doc.inside, m) } : {}) };
}
/** ข้อ 1: ทุกขนาดพร้อมกัน */
export function recolorDocs(docs: Record<string, CardDoc>, map: Record<string, string>): Record<string, CardDoc> {
  const out: Record<string, CardDoc> = {};
  for (const [k, d] of Object.entries(docs)) out[k] = d ? recolorDoc(d, map) : d;
  return out;
}

/**
 * ข้อ 2: จับคู่ชุดสีใหม่กับสีเดิมในงาน ตามลำดับความสว่าง (มืดคู่มืด สว่างคู่สว่าง)
 *   จำนวนไม่เท่ากัน → กระจายตามสัดส่วน (สีเดิมหลายสีอาจได้สีใหม่สีเดียวกัน)
 */
export function matchPalette(from: string[], to: string[]): Record<string, string> {
  const a = [...new Set(from.map(normHex).filter((x): x is string => !!x))].sort((x, y) => lum(x) - lum(y));
  const b = [...new Set(to.map(normHex).filter((x): x is string => !!x))].sort((x, y) => lum(x) - lum(y));
  const out: Record<string, string> = {};
  if (!a.length || !b.length) return out;
  a.forEach((h, i) => { out[h] = b[a.length === 1 ? Math.round((b.length - 1) / 2) : Math.round((i * (b.length - 1)) / (a.length - 1))]; });
  return out;
}

// ─── ข้อ 6: ดึงสีจากรูป ───

const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/**
 * สีหลักจากพิกเซล RGBA (ImageData.data) — แบ่งถังสี (ช่องละ 16 ระดับ) นับจำนวน แล้วรวมถังที่ใกล้กัน
 *   ข้ามพิกเซลโปร่งใส · step = เก็บทุก ๆ กี่พิกเซล (รูปใหญ่) · ได้สีห่างกันพอ (minDist) เรียงจากพบมากสุด
 */
export function extractColors(px: ArrayLike<number>, opts: { k?: number; step?: number; minDist?: number } = {}): string[] {
  const k = Math.max(1, Math.min(PALETTE_MAX, opts.k ?? 6)), step = Math.max(1, opts.step ?? 1), minDist = opts.minDist ?? 48;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i + 3 < px.length; i += 4 * step) {
    if (px[i + 3] < 128) continue;
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const c = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++; c.r += r; c.g += g; c.b += b;
    buckets.set(key, c);
  }
  const ranked = [...buckets.values()].map((c) => ({ n: c.n, rgb: [c.r / c.n, c.g / c.n, c.b / c.n] })).sort((x, y) => y.n - x.n);
  const picked: { n: number; rgb: number[] }[] = [];
  for (const c of ranked) {
    const near = picked.find((p) => dist(p.rgb, c.rgb) < minDist);
    if (near) { const t = near.n + c.n; near.rgb = near.rgb.map((v, j) => (v * near.n + c.rgb[j] * c.n) / t); near.n = t; continue; }
    picked.push({ n: c.n, rgb: [...c.rgb] });
  }
  return picked.sort((x, y) => y.n - x.n).slice(0, k)
    .map((p) => `#${p.rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`);
}

// ─── คลังชุดสี / Photoshop ───

/** ชุดสีที่ส่งมาจากหน้าเว็บ → 2–10 สี ไม่ซ้ำ · ชื่อสีไม่เกิน 40 ตัว · ไม่ผ่าน = null */
export function cleanPaletteColors(raw: unknown): PaletteColor[] | null {
  if (!Array.isArray(raw)) return null;
  const out: PaletteColor[] = [];
  for (const x of raw) {
    const o = (typeof x === "string" ? { hex: x } : x ?? {}) as Record<string, unknown>;
    const hex = normHex(o.hex);
    if (!hex || out.some((c) => c.hex === hex)) continue;
    out.push({ hex, name: String(o.name ?? "").trim().slice(0, 40) });
    if (out.length >= PALETTE_MAX) break;
  }
  return out.length >= PALETTE_MIN ? out : null;
}
export function cleanPaletteName(v: unknown): string | null {
  const s = String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  return s || null;
}

/** ข้อ 3–4: ตัวเลือกสีตอนส่ง Photoshop (เก็บใน studio_ps_jobs.palette) */
export type PsPalette = { name: string; colors: PaletteColor[]; swatches: boolean; bar: boolean; tone: number | null };
export function cleanPsPalette(raw: unknown): PsPalette | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const colors = cleanPaletteColors(o.colors);
  if (!colors) return null;
  const swatches = o.swatches !== false, bar = o.bar !== false;
  const t = Number(o.tone);
  const tone = o.tone === null || o.tone === undefined || !Number.isFinite(t) || t <= 0 ? null : Math.min(100, Math.round(t));
  if (!swatches && !bar && tone === null) return null;
  return { name: cleanPaletteName(o.name) ?? "Studio", colors, swatches, bar, tone };
}
/** Gradient Map: เรียงสีจากมืด → สว่าง (ข้อ 4) */
export const toneStops = (colors: PaletteColor[]): string[] => [...colors].map((c) => c.hex).sort((a, b) => lum(a) - lum(b));
/** ชื่อสีว่าง → ตั้งให้ "สี 1" … (ใช้ใน Swatches) */
export const swatchNames = (p: Pick<PsPalette, "name" | "colors">): { hex: string; name: string }[] =>
  p.colors.map((c, i) => ({ hex: c.hex, name: `${p.name} · ${c.name || `สี ${i + 1}`}`.slice(0, 60) }));
