// ============================================================
// 🎨 Creative Studio รอบ 3 — แบบร่าง (ผืนผ้าใบ) + แม่แบบ — กติกาบริสุทธิ์ ใช้ทั้งหน้าและ API (มีเทสต์)
//   แบบร่าง 1 แถว = 1 เวอร์ชัน · หลายขนาด (sizes) · งานแต่ละขนาด = CardDoc ของตัวออกแบบการ์ด (lib/gift-card-design)
//   หน่วยในแบบร่าง: ตัวออกแบบการ์ดคิดเป็น "มม." → แบบร่างใช้ 1 หน่วย = studioScale(ขนาด) พิกเซล
//     (1080 px ÷ 8 = 135 หน่วย อยู่ในช่วง 30–300 ของตัวออกแบบ) · บันทึก PNG = cardToPngBlob(doc, scale) ได้พิกเซลเป๊ะ
// ============================================================
import {
  CARD_MAX_ELS, CARD_MAX_MM, CARD_MIN_MM, DEFAULT_TEXT_STYLE, FONT_SIZE_MAX, FONT_SIZE_MIN, PT_MM, cleanDoc, findCardFont, newElId,
  type CardDoc, type CardEl,
} from "@/lib/gift-card-design";
import { cleanSizes, safeOf, type StudioSize } from "@/lib/creative-studio";
import { baht, zoneInfo, type RefAiResult, type RefZone } from "@/lib/creative-studio-refs";
import type { Tone } from "@/lib/tone";
import { tr } from "@/lib/lang";

export const STUDIO_DRAFTS_TABLE = "studio_drafts";
export const STUDIO_DRAFTS_MAX = 50;
export const STUDIO_TEMPLATES_MAX = 200;

export type DraftStatus = "draft" | "review" | "approved" | "changes";
export const DRAFT_STATUSES: { key: DraftStatus; th: string; en: string; tone: Tone }[] = [
  { key: "draft", th: "ร่าง", en: "Draft", tone: "neutral" },
  { key: "review", th: "ส่งตรวจ", en: "In review", tone: "warning" },
  { key: "approved", th: "อนุมัติ", en: "Approved", tone: "success" },
  { key: "changes", th: "ส่งกลับแก้", en: "Needs edits", tone: "danger" },
];
export const isDraftStatus = (v: unknown): v is DraftStatus => DRAFT_STATUSES.some((s) => s.key === v);
export const draftStatusInfo = (s: string) => DRAFT_STATUSES.find((x) => x.key === s) ?? DRAFT_STATUSES[0];

/** เปลี่ยนสถานะแบบร่าง: ทีมส่งตรวจ/ถอนกลับเป็นร่างได้ · อนุมัติ/ส่งกลับแก้ ต้องสิทธิ์อนุมัติ · แบบที่อนุมัติแล้วถอยได้เฉพาะคนอนุมัติ */
export function canSetDraftStatus(from: DraftStatus, to: DraftStatus, perms: { approve: boolean }): { ok: true } | { ok: false; error: string } {
  if (from === to) return { ok: true };
  if ((to === "approved" || to === "changes" || from === "approved") && !perms.approve) return { ok: false, error: tr("ต้องมีสิทธิ์อนุมัติงาน Studio", "Needs permission to approve Studio work") };
  return { ok: true };
}

export type StudioDraft = {
  id: string; kind: "draft" | "template"; project_id: string | null; brand_id: string | null;
  name: string; version_no: number; parent_id: string | null; from_ref_id: string | null;
  sizes: StudioSize[]; docs: Record<string, CardDoc>; status: DraftStatus;
  created_by: string | null; created_by_name: string | null; updated_by_name: string | null;
  updated_at: string; created_at: string; deleted_at: string | null;
};

// ─── หน่วย ───

/** พิกเซลต่อ 1 หน่วยของตัวออกแบบ (ขนาดยาวสุด ≤ 300 หน่วย · สั้นสุด ≥ 30 หน่วยถ้าทำได้) */
export function studioScale(size: Pick<StudioSize, "w" | "h">): number {
  const big = Math.max(size.w, size.h), small = Math.min(size.w, size.h);
  let s = big / 8 > CARD_MAX_MM ? Math.ceil(big / CARD_MAX_MM) : 8;
  if (small / s < CARD_MIN_MM && big / (small / CARD_MIN_MM) <= CARD_MAX_MM) s = small / CARD_MIN_MM;
  return s;
}
const r2 = (n: number) => Math.round(n * 100) / 100;
/** ขนาดผืนผ้าใบ (หน่วยตัวออกแบบ) ของขนาดงาน */
export const unitSize = (size: Pick<StudioSize, "w" | "h">) => { const s = studioScale(size); return { w: r2(size.w / s), h: r2(size.h / s) }; };
/** ขนาดตัวอักษร px → pt ของตัวออกแบบ */
export const pxToPt = (px: number, scale: number) => px / scale / PT_MM;

export function blankDoc(size: Pick<StudioSize, "w" | "h">, bg = "#ffffff"): CardDoc {
  const { w, h } = unitSize(size);
  return { v: 1, w, h, bg: { color: bg, image: null, fit: "cover" }, els: [] };
}

/** ตรวจงานทุกขนาด — ขนาดที่ไม่มีในรายการถูกตัด · ขนาดที่ยังไม่มีงาน = ผืนผ้าใบเปล่า · ผืนผ้าใบตรงขนาดเสมอ */
export function cleanDocs(raw: unknown, sizes: StudioSize[]): Record<string, CardDoc> {
  const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: Record<string, CardDoc> = {};
  for (const s of sizes) {
    const u = unitSize(s);
    out[s.key] = src[s.key] ? { ...cleanDoc(src[s.key]), w: u.w, h: u.h } : blankDoc(s);
  }
  return out;
}

export function cleanDraftSizes(raw: unknown): { ok: true; sizes: StudioSize[] } | { ok: false; error: string } {
  const r = cleanSizes(raw);
  if (!r.ok) return r;
  if (r.sizes.length > 6) return { ok: false, error: tr("แบบร่าง 1 เวอร์ชันทำได้ไม่เกิน 6 ขนาด", "A draft version can have up to 6 sizes") };
  return r;
}

export function cleanDraftName(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().slice(0, 120) : "";
  return s || null;
}

// ─── ขนาดอื่นจากขนาดแรก (ข้อ 2) ───

// ─── รอบ 6 ข้อ 4–6: จัดใหม่ตามขนาดแพลตฟอร์ม (ไม่ยืด) ───
//   scale = ย่อ/ขยายทั้งงานตามสัดส่วน (สัดส่วนใกล้กัน) · stack = รูปบน/ล่าง ข้อความเรียงอีกฝั่ง · side = รูปซ้าย/ขวา ข้อความอีกข้าง
//   auto = สัดส่วนใกล้กัน (0.8–1.25) → scale · ผืนผ้าใบแคบลง (สูงขึ้น) → stack · กว้างขึ้น → side
//   ชิ้นที่ซ้อนกัน (เช่น ป้ายราคา + ตัวเลข · กรอบรูป + ป้าย) ย้ายเป็นก้อนเดียว · ชิ้นเต็มพื้น = ขยายเต็มผืนผ้าใบ (รูปตัดขอบ ไม่ยืด)
//   ชิ้นเล็กชิดมุม (โลโก้/ป้าย) ติดมุมเดิม · ทุกอย่างอยู่ในเขตปลอดภัยของขนาดนั้น (size.safe)
export type LayoutMode = "auto" | "scale" | "stack" | "side";
export const LAYOUT_MODES: { key: Exclude<LayoutMode, "auto">; th: string; en: string; hint: string; hint_en: string }[] = [
  { key: "stack", th: "เรียงบน-ล่าง", en: "Stacked", hint: "รูปอยู่บน/ล่าง ข้อความเรียงอีกฝั่ง", hint_en: "Photo on top or bottom, text on the other side" },
  { key: "side", th: "เรียงซ้าย-ขวา", en: "Side by side", hint: "รูปอยู่ข้างหนึ่ง ข้อความอีกข้าง", hint_en: "Photo on one side, text on the other" },
  { key: "scale", th: "ย่อตามเดิม", en: "Scale as is", hint: "ตำแหน่งเหมือนต้นฉบับ ย่อ/ขยายทั้งงาน", hint_en: "Same positions as the original, whole design scaled" },
];

type Box = { x: number; y: number; w: number; h: number };
const boxOf = (els: CardEl[]): Box => {
  const x = Math.min(...els.map((e) => e.x)), y = Math.min(...els.map((e) => e.y));
  return { x, y, w: Math.max(...els.map((e) => e.x + e.w)) - x, h: Math.max(...els.map((e) => e.y + e.h)) - y };
};
const overlap = (a: Box, b: Box, pad: number) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

/** ชิ้นเดียว: ย่อ/ขยาย k เท่ารอบจุด (ox,oy) ของก้อน แล้ววางที่ (nx,ny) · ข้อความ/เส้น/มุมมนย่อตาม */
function moveEl(e: CardEl, k: number, ox: number, oy: number, nx: number, ny: number): CardEl {
  return {
    ...e, id: newElId(), x: r2(nx + (e.x - ox) * k), y: r2(ny + (e.y - oy) * k), w: r2(e.w * k), h: r2(e.h * k),
    ...(e.style ? { style: { ...e.style, size: r2(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, e.style.size * k))), letterSpacing: r2(e.style.letterSpacing * k) } } : {}),
    ...(e.strokeW !== undefined ? { strokeW: r2(e.strokeW * k) } : {}),
    ...(e.radius !== undefined ? { radius: r2(e.radius * k) } : {}),
  };
}

type Group = { els: CardEl[]; box: Box; kind: "visual" | "text" | "corner" };

/** แบ่งชิ้นเป็นก้อน (ชิ้นที่ทับ/ชิดกัน = ก้อนเดียว) แล้วบอกชนิด: รูป · ข้อความ · ติดมุม */
function groupsOf(src: CardDoc, els: CardEl[]): Group[] {
  const pad = Math.min(src.w, src.h) * 0.005;
  const parent = els.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) if (overlap(els[i], els[j], pad)) parent[find(i)] = find(j);
  const map = new Map<number, CardEl[]>();
  els.forEach((e, i) => { const r = find(i); map.set(r, [...(map.get(r) ?? []), e]); });
  const area = src.w * src.h;
  return [...map.values()].map((g) => {
    const box = boxOf(g);
    const isVisual = g.some((e) => e.kind === "image" || (e.kind === "text" && PLACEHOLDER_LABELS.has((e.text ?? "").trim())));
    const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
    const nearCorner = (cx < src.w * 0.25 || cx > src.w * 0.75) && (cy < src.h * 0.25 || cy > src.h * 0.75);
    const kind: Group["kind"] = box.w * box.h < area * 0.05 && nearCorner ? "corner" : isVisual ? "visual" : "text";
    return { els: g, box, kind };
  });
}

/** วางก้อนเรียงกันในกรอบ (แนวนอน/ตั้ง) ย่อเท่ากันทุกก้อน ไม่เกิน cap · align = ชิดซ้าย/กลาง */
function placeRun(groups: Group[], area: Box, dir: "row" | "col", gap: number, cap: number, align: "start" | "center", out: Map<string, CardEl>) {
  if (!groups.length || area.w <= 0 || area.h <= 0) return;
  const n = groups.length;
  const sumW = groups.reduce((s, g) => s + g.box.w, 0), sumH = groups.reduce((s, g) => s + g.box.h, 0);
  const maxW = Math.max(...groups.map((g) => g.box.w)), maxH = Math.max(...groups.map((g) => g.box.h));
  const s = Math.max(0.05, Math.min(cap, dir === "col"
    ? Math.min(area.w / Math.max(maxW, 0.01), (area.h - gap * (n - 1)) / Math.max(sumH, 0.01))
    : Math.min(area.h / Math.max(maxH, 0.01), (area.w - gap * (n - 1)) / Math.max(sumW, 0.01))));
  const total = (dir === "col" ? sumH : sumW) * s + gap * (n - 1);
  let at = dir === "col" ? area.y + (area.h - total) / 2 : area.x + (area.w - total) / 2;
  for (const g of groups) {
    const w = g.box.w * s, h = g.box.h * s;
    const nx = dir === "col" ? (align === "start" ? area.x : area.x + (area.w - w) / 2) : at;
    const ny = dir === "col" ? at : area.y + (area.h - h) / 2;
    for (const e of g.els) out.set(e.id, moveEl(e, s, g.box.x, g.box.y, nx, ny));
    at += (dir === "col" ? h : w) + gap;
  }
}

/** โหมดที่ auto เลือกให้ขนาดนี้ */
export function autoLayoutMode(src: Pick<CardDoc, "w" | "h">, size: Pick<StudioSize, "w" | "h">): Exclude<LayoutMode, "auto"> {
  const dst = unitSize(size);
  const q = (dst.w / dst.h) / (src.w / src.h);
  return q >= 0.8 && q <= 1.25 ? "scale" : q < 1 ? "stack" : "side";
}

/**
 * จัดงานขนาดหนึ่งลงอีกขนาด (ไม่ยืดรูป · ไม่บิดตัวหนังสือ) — ดูคำอธิบายโหมดด้านบน
 * ลำดับชั้น (อะไรทับอะไร) เหมือนต้นฉบับ · ทุกชิ้นได้ id ใหม่
 */
export function adaptDoc(src: CardDoc, size: Pick<StudioSize, "w" | "h" | "safe">, mode: LayoutMode = "auto"): CardDoc {
  const dst = unitSize(size);
  const safe = safeOf(size);
  const m = Math.min(dst.w, dst.h) * 0.05;
  const inner: Box = { x: Math.max(m, safe.l * dst.w), y: Math.max(m, safe.t * dst.h), w: 0, h: 0 };
  inner.w = dst.w - Math.max(m, safe.r * dst.w) - inner.x;
  inner.h = dst.h - Math.max(m, safe.b * dst.h) - inner.y;
  const k = Math.min(dst.w / src.w, dst.h / src.h);
  const out = new Map<string, CardEl>();
  const area = src.w * src.h;

  // ชิ้นเต็มพื้น → เต็มผืนผ้าใบใหม่ (รูป = ตัดขอบ cover ไม่ยืด)
  const rest: CardEl[] = [];
  for (const e of src.els) {
    if (e.kind !== "text" && e.w * e.h >= area * 0.85) {
      out.set(e.id, { ...e, id: newElId(), x: r2((e.x / src.w) * dst.w), y: r2((e.y / src.h) * dst.h), w: r2((e.w / src.w) * dst.w), h: r2((e.h / src.h) * dst.h), ...(e.kind === "image" ? { fit: "cover" as const } : {}) });
    } else rest.push(e);
  }
  const groups = rest.length ? groupsOf(src, rest) : [];
  const corners = groups.filter((g) => g.kind === "corner");
  const visuals = groups.filter((g) => g.kind === "visual").sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  const texts = groups.filter((g) => g.kind === "text").sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
  let use = mode === "auto" ? autoLayoutMode(src, size) : mode;
  if (!visuals.length || !texts.length) use = "scale";   // มีแต่รูป หรือแต่ข้อความ → ย่อตามเดิม (เรียงใหม่ไม่ช่วย)

  if (use === "scale") {
    for (const g of [...visuals, ...texts]) {
      const w = g.box.w * k, h = g.box.h * k;
      let cx = ((g.box.x + g.box.w / 2) / src.w) * dst.w, cy = ((g.box.y + g.box.h / 2) / src.h) * dst.h;
      cx = w <= inner.w ? Math.min(Math.max(cx, inner.x + w / 2), inner.x + inner.w - w / 2) : dst.w / 2;
      cy = h <= inner.h ? Math.min(Math.max(cy, inner.y + h / 2), inner.y + inner.h - h / 2) : dst.h / 2;
      for (const e of g.els) out.set(e.id, moveEl(e, k, g.box.x, g.box.y, cx - w / 2, cy - h / 2));
    }
  } else {
    const gap = Math.min(dst.w, dst.h) * 0.03;
    const cap = Math.max(dst.w / src.w, dst.h / src.h);
    const avg = (gs: Group[], f: (b: Box) => number) => gs.reduce((s, g) => s + f(g.box), 0) / Math.max(1, gs.length);
    const textLeft = texts.every((g) => g.box.x + g.box.w / 2 < src.w * 0.5 && g.els.every((e) => e.kind !== "text" || e.style?.align === "left"));
    if (use === "stack") {
      const visFirst = avg(visuals, (b) => b.y + b.h / 2) <= avg(texts, (b) => b.y + b.h / 2);
      const vh = (inner.h - gap) * 0.55, th = inner.h - gap - vh;
      const vA: Box = { x: inner.x, y: visFirst ? inner.y : inner.y + th + gap, w: inner.w, h: vh };
      const tA: Box = { x: inner.x, y: visFirst ? inner.y + vh + gap : inner.y, w: inner.w, h: th };
      placeRun(visuals, vA, "row", gap, cap, "center", out);
      placeRun(texts, tA, "col", gap, cap, textLeft ? "start" : "center", out);
    } else {
      const visLeft = avg(visuals, (b) => b.x + b.w / 2) <= avg(texts, (b) => b.x + b.w / 2);
      const vw = (inner.w - gap) * 0.5, tw = inner.w - gap - vw;
      const vA: Box = { x: visLeft ? inner.x : inner.x + tw + gap, y: inner.y, w: vw, h: inner.h };
      const tA: Box = { x: visLeft ? inner.x + vw + gap : inner.x, y: inner.y, w: tw, h: inner.h };
      placeRun(visuals, vA, "col", gap, cap, "center", out);
      placeRun(texts, tA, "col", gap, cap, textLeft ? "start" : "center", out);
    }
  }
  // ชิ้นติดมุม: ระยะจากขอบย่อตาม k · ไม่หลุดเขตปลอดภัย
  for (const g of corners) {
    const w = g.box.w * k, h = g.box.h * k;
    const left = g.box.x + g.box.w / 2 < src.w / 2, top = g.box.y + g.box.h / 2 < src.h / 2;
    const dx = (left ? g.box.x : src.w - g.box.x - g.box.w) * k, dy = (top ? g.box.y : src.h - g.box.y - g.box.h) * k;
    const nx = left ? Math.max(inner.x, dx) : Math.min(inner.x + inner.w - w, dst.w - dx - w);
    const ny = top ? Math.max(inner.y, dy) : Math.min(inner.y + inner.h - h, dst.h - dy - h);
    for (const e of g.els) out.set(e.id, moveEl(e, k, g.box.x, g.box.y, nx, ny));
  }
  return { ...src, w: dst.w, h: dst.h, els: src.els.map((e) => out.get(e.id) ?? moveEl(e, k, 0, 0, 0, 0)) };
}

// ─── เริ่มจากผังรูปตัวอย่าง (ข้อ 1) ───

/** ความสว่าง 0–1 ของสี #rrggbb */
export function lightness(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
const TEXT_ZONES = new Set(["headline", "subhead", "price", "cta", "pill", "textbar", "text"]);
const PLACEHOLDER: Record<string, string> = { product: "วางรูปสินค้า", image: "วางรูปประกอบ", logo: "โลโก้", badge: "ป้าย", icon: "ไอคอน", deco: "ตกแต่ง", line: "เส้น/กรอบ", barcode: "บาร์โค้ด" };
/** ข้อความในกรอบวางรูป — ส่ง Photoshop แล้วกลายเป็นกรอบตัดรูป (lib/creative-studio-ps) */
export const PLACEHOLDER_LABELS: ReadonlySet<string> = new Set(Object.values(PLACEHOLDER));

/** ผลอ่าน AI (กล่อง 0–1 · สี · ฟอนต์) → ผืนผ้าใบขนาดนี้ · กล่องรูป = กรอบสี่เหลี่ยมจาง + ป้ายบอกว่าวางอะไร */
/** รอบ 9: วางลำดับชั้น — กล่อง "หลังตัวแบบ" ก่อน → รูปสินค้า/รูปประกอบ → ที่เหลือ (ข้อความหลังคนจึงอยู่ใต้รูปคน) */
export function layerOrder(zones: RefZone[]): RefZone[] {
  const rank = (z: RefZone) => (z.layer === "back" ? 0 : z.t === "product" || z.t === "image" ? 1 : 2);
  return zones.map((z, i) => ({ z, i })).sort((a, b) => rank(a.z) - rank(b.z) || a.i - b.i).map((x) => x.z);
}
/** opts.uploads = ชื่อฟอนต์แบรนด์ → "upload:<id>" (ฟอนต์ที่ AI/คนเลือกจากคลังเรา) */
export function docFromRead(read: RefAiResult | null, size: Pick<StudioSize, "w" | "h">, opts: { uploads?: Record<string, string> } = {}): CardDoc {
  const base = blankDoc(size);
  if (!read) return base;
  const palette = read.palette.map((p) => p.hex);
  const bg = palette[0] ?? "#ffffff";
  const dark = lightness(bg) < 0.5;
  const ink = palette.find((c) => Math.abs(lightness(c) - lightness(bg)) > 0.45) ?? (dark ? "#ffffff" : "#1f2937");
  const accent = palette.find((c) => c !== bg && c !== ink) ?? ink;
  const fonts = read.fonts.map((f) => f.name).filter((n) => !!findCardFont(n));
  const headFont = fonts[0] ?? "Kanit", bodyFont = fonts[1] ?? fonts[0] ?? "Prompt";
  const els: CardEl[] = [];
  const fontOf = (name: string | undefined, fallback: string) => (name ? (findCardFont(name) ? name : opts.uploads?.[name]) : undefined) ?? fallback;
  for (const z of layerOrder(read.zones)) {
    if (els.length >= CARD_MAX_ELS) break;
    const x = r2(z.x * base.w), y = r2(z.y * base.h), w = r2(Math.max(2, z.w * base.w)), h = r2(Math.max(2, z.h * base.h));
    if (TEXT_ZONES.has(z.t)) {
      const lines = Math.max(1, (z.c.match(/\n/g)?.length ?? 0) + 1);
      const size = r2(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, (h * 0.62) / lines / PT_MM)));
      const isHead = z.t === "headline" || z.t === "price";
      // รอบ 8: กล่องราคาที่ดึงราคาจาก Parent SKU แล้ว = ราคาจริง (+ ราคาเต็มเล็ก ๆ ด้านบน)
      const priced = z.t === "price" && z.f?.price;
      const text = (priced ? baht(z.f!.price!) : z.c || zoneInfo(z.t).th).slice(0, 200);
      if (priced && z.f!.compare && y > 4) {
        const ch = r2(Math.max(3, h * 0.4));
        els.push({ id: newElId(), kind: "text", x, y: r2(Math.max(0, y - ch)), w, h: ch, rot: 0, opacity: 0.85, text: `ปกติ ${baht(z.f!.compare!)}`, role: null,
          style: { ...DEFAULT_TEXT_STYLE, font: bodyFont, size: r2(Math.max(FONT_SIZE_MIN, (ch * 0.6) / PT_MM)), color: ink, align: x + w / 2 < base.w * 0.4 ? "left" : "center" } });
      }
      if (z.t === "cta" || z.t === "price" || z.t === "textbar") {
        els.push({ id: newElId(), kind: "shape", x, y, w, h, rot: 0, opacity: 1, shape: "rect", fill: accent, stroke: "", strokeW: 0, radius: r2(h * (z.t === "cta" ? 0.5 : z.t === "textbar" ? 0.04 : 0.12)) });
      }
      if (z.t === "pill") {
        els.push({ id: newElId(), kind: "shape", x, y, w, h, rot: 0, opacity: 1, shape: "rect", fill: "", stroke: ink, strokeW: r2(Math.max(0.3, h * 0.05)), radius: r2(h * 0.5) });
      }
      const onAccent = z.t === "cta" || z.t === "price" || z.t === "textbar";
      const color = onAccent ? (lightness(accent) < 0.5 ? "#ffffff" : "#111827") : ink;
      const align = x + w / 2 < base.w * 0.4 ? "left" as const : "center" as const;
      // รอบ 9: ฟอนต์ของกล่อง · เอฟเฟกต์ (จาง = ความทึบต่ำ) · คำเดียวหลายฟอนต์ = แยกเป็นช่วง ๆ เรียงซ้ายไปขวา
      const fx = (z.fx ?? []).filter((f) => f !== "ghost");
      const opacity = z.fx?.includes("ghost") ? 0.18 : 1;
      const st = { ...DEFAULT_TEXT_STYLE, font: fontOf(z.font, isHead ? headFont : bodyFont), size, bold: isHead, color, align, ...(fx.length ? { fx } : {}) };
      if (z.spans && z.spans.length >= 2 && !priced) {
        const total = z.spans.reduce((n, sp) => n + Math.max(1, sp.s.length), 0);
        let cx = x;
        for (const sp of z.spans) {
          const sw = r2(Math.max(1, (w * Math.max(1, sp.s.length)) / total));
          els.push({ id: newElId(), kind: "text", x: cx, y, w: sw, h, rot: 0, opacity, text: sp.s.slice(0, 120), role: null, slot: "span", style: { ...st, font: fontOf(sp.font, st.font), align: "center" } });
          cx = r2(cx + sw);
        }
      } else {
        els.push({ id: newElId(), kind: "text", x, y, w, h, rot: 0, opacity, text, role: null, slot: z.t, style: st });
      }
    } else if (z.f?.r2) {
      // รอบ 8: ใส่ของจริงในกล่องแล้ว (โลโก้/สินค้า/รูปประกอบ/สติกเกอร์) → รูปจริง พอดีกรอบ ไม่บิดทรง
      els.push({ id: newElId(), kind: "image", x, y, w, h, rot: 0, opacity: 1, src: `r2:${z.f.r2}`, fit: "contain" });
    } else {
      els.push({ id: newElId(), kind: "shape", x, y, w, h, rot: 0, opacity: 0.35, shape: "rect", fill: dark ? "#ffffff" : "#94a3b8", stroke: zoneInfo(z.t).color, strokeW: r2(Math.max(0.3, Math.min(w, h) * 0.01)), radius: 1 });
      els.push({
        id: newElId(), kind: "text", x, y, w, h, rot: 0, opacity: 0.8, text: PLACEHOLDER[z.t] ?? zoneInfo(z.t).th, role: null,
        style: { ...DEFAULT_TEXT_STYLE, font: bodyFont, size: r2(Math.min(40, Math.max(FONT_SIZE_MIN, Math.min(w, h) * 0.12 / PT_MM))), color: ink },
      });
    }
  }
  return { ...base, bg: { ...base.bg, color: bg }, els };
}

/** เลขเวอร์ชันถัดไปในโปรเจกต์ */
export const nextVersionNo = (existing: number[]) => existing.reduce((m, n) => Math.max(m, n), 0) + 1;
