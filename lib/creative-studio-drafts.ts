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
import { cleanSizes, type StudioSize } from "@/lib/creative-studio";
import { zoneInfo, type RefAiResult } from "@/lib/creative-studio-refs";
import type { Tone } from "@/lib/tone";

export const STUDIO_DRAFTS_TABLE = "studio_drafts";
export const STUDIO_DRAFTS_MAX = 50;
export const STUDIO_TEMPLATES_MAX = 200;

export type DraftStatus = "draft" | "review" | "approved" | "changes";
export const DRAFT_STATUSES: { key: DraftStatus; th: string; tone: Tone }[] = [
  { key: "draft", th: "ร่าง", tone: "neutral" },
  { key: "review", th: "ส่งตรวจ", tone: "warning" },
  { key: "approved", th: "อนุมัติ", tone: "success" },
  { key: "changes", th: "ส่งกลับแก้", tone: "danger" },
];
export const isDraftStatus = (v: unknown): v is DraftStatus => DRAFT_STATUSES.some((s) => s.key === v);
export const draftStatusInfo = (s: string) => DRAFT_STATUSES.find((x) => x.key === s) ?? DRAFT_STATUSES[0];

/** เปลี่ยนสถานะแบบร่าง: ทีมส่งตรวจ/ถอนกลับเป็นร่างได้ · อนุมัติ/ส่งกลับแก้ ต้องสิทธิ์อนุมัติ · แบบที่อนุมัติแล้วถอยได้เฉพาะคนอนุมัติ */
export function canSetDraftStatus(from: DraftStatus, to: DraftStatus, perms: { approve: boolean }): { ok: true } | { ok: false; error: string } {
  if (from === to) return { ok: true };
  if ((to === "approved" || to === "changes" || from === "approved") && !perms.approve) return { ok: false, error: "ต้องมีสิทธิ์อนุมัติงาน Studio" };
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
  if (r.sizes.length > 6) return { ok: false, error: "แบบร่าง 1 เวอร์ชันทำได้ไม่เกิน 6 ขนาด" };
  return r;
}

export function cleanDraftName(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().slice(0, 120) : "";
  return s || null;
}

// ─── ขนาดอื่นจากขนาดแรก (ข้อ 2) ───

/** จัดงานขนาดหนึ่งลงอีกขนาด: จุดกลางชิ้นอยู่ตำแหน่งสัดส่วนเดิม · ชิ้นย่อ/ขยายเท่ากันทุกด้าน (ไม่บิดรูป) · ดันเข้าในกรอบ */
export function adaptDoc(src: CardDoc, size: Pick<StudioSize, "w" | "h">): CardDoc {
  const dst = unitSize(size);
  const k = Math.min(dst.w / src.w, dst.h / src.h);
  const els = src.els.map((e): CardEl => {
    const w = e.w * k, h = e.h * k;
    let cx = ((e.x + e.w / 2) / src.w) * dst.w, cy = ((e.y + e.h / 2) / src.h) * dst.h;
    if (w <= dst.w) cx = Math.min(Math.max(cx, w / 2), dst.w - w / 2);
    if (h <= dst.h) cy = Math.min(Math.max(cy, h / 2), dst.h - h / 2);
    return {
      ...e, id: newElId(), x: r2(cx - w / 2), y: r2(cy - h / 2), w: r2(w), h: r2(h),
      ...(e.style ? { style: { ...e.style, size: r2(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, e.style.size * k))), letterSpacing: r2(e.style.letterSpacing * k) } } : {}),
      ...(e.strokeW !== undefined ? { strokeW: r2(e.strokeW * k) } : {}),
      ...(e.radius !== undefined ? { radius: r2(e.radius * k) } : {}),
    };
  });
  return { ...src, w: dst.w, h: dst.h, els };
}

// ─── เริ่มจากผังรูปตัวอย่าง (ข้อ 1) ───

/** ความสว่าง 0–1 ของสี #rrggbb */
export function lightness(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 1;
  const n = parseInt(m[1], 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}
const TEXT_ZONES = new Set(["headline", "subhead", "price", "cta", "text"]);
const PLACEHOLDER: Record<string, string> = { product: "วางรูปสินค้า", image: "วางรูปประกอบ", logo: "โลโก้", badge: "ป้าย" };
/** ข้อความในกรอบวางรูป — ส่ง Photoshop แล้วกลายเป็นกรอบตัดรูป (lib/creative-studio-ps) */
export const PLACEHOLDER_LABELS: ReadonlySet<string> = new Set(Object.values(PLACEHOLDER));

/** ผลอ่าน AI (กล่อง 0–1 · สี · ฟอนต์) → ผืนผ้าใบขนาดนี้ · กล่องรูป = กรอบสี่เหลี่ยมจาง + ป้ายบอกว่าวางอะไร */
export function docFromRead(read: RefAiResult | null, size: Pick<StudioSize, "w" | "h">): CardDoc {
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
  for (const z of read.zones) {
    if (els.length >= CARD_MAX_ELS) break;
    const x = r2(z.x * base.w), y = r2(z.y * base.h), w = r2(Math.max(2, z.w * base.w)), h = r2(Math.max(2, z.h * base.h));
    if (TEXT_ZONES.has(z.t)) {
      const lines = Math.max(1, (z.c.match(/\n/g)?.length ?? 0) + 1);
      const size = r2(Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, (h * 0.62) / lines / PT_MM)));
      const isHead = z.t === "headline" || z.t === "price";
      const text = (z.c || zoneInfo(z.t).th).slice(0, 200);
      if (z.t === "cta" || z.t === "price") {
        els.push({ id: newElId(), kind: "shape", x, y, w, h, rot: 0, opacity: 1, shape: "rect", fill: accent, stroke: "", strokeW: 0, radius: r2(h * (z.t === "cta" ? 0.5 : 0.12)) });
      }
      const onAccent = z.t === "cta" || z.t === "price";
      els.push({
        id: newElId(), kind: "text", x, y, w, h, rot: 0, opacity: 1, text, role: null,
        style: { ...DEFAULT_TEXT_STYLE, font: isHead ? headFont : bodyFont, size, bold: isHead, color: onAccent ? (lightness(accent) < 0.5 ? "#ffffff" : "#111827") : ink, align: x + w / 2 < base.w * 0.4 ? "left" : "center" },
      });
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
