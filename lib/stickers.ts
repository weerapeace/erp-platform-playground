// ============================================================
// คลังสติกเกอร์กลาง — กติกา (pure · เว็บ + เซิร์ฟเวอร์) · เจ้าของเลือกแบบ A1 + ข้อเสนอ 1-9 · 2026-12-24
//   สติกเกอร์ = ไฟล์ในคลังกลาง (assets) + แถวใน asset_stickers · 1 ชิ้นมีได้หลายไฟล์ (PNG เสมอ · SVG · Lottie)
//   หน้าจอ = components/sticker-library · API = /api/stickers · คู่มือ docs/sticker-library.md
// ============================================================
import type { AssetRow } from "@/app/api/assets/shared";
import { ELEMENT_CATEGORIES } from "@/lib/creative-studio-elements";
import { cleanColorMap, normColor } from "@/lib/svg-recolor";

export const STICKER_TABLE = "asset_stickers";
export const STICKER_TAG = "สติกเกอร์";
export const STICKER_PALETTE_MAX = 20;
export const STICKER_BULK_MAX = 200;

/** ประเภทไฟล์ (แถบบน): lottie/svg = มีไฟล์ชนิดนั้น · png = มีแต่รูป (ทุกชิ้นมี PNG อยู่แล้ว) */
export type StickerKind = "lottie" | "svg" | "png";
export const STICKER_KINDS: { key: StickerKind; th: string; en: string; icon: string }[] = [
  { key: "lottie", th: "ขยับได้ (Lottie)", en: "Animated (Lottie)", icon: "player-play" },
  { key: "svg", th: "ลายเส้น (SVG)", en: "Line art (SVG)", icon: "vector" },
  { key: "png", th: "รูปอย่างเดียว (PNG)", en: "Image only (PNG)", icon: "photo" },
];

/** หมวด = หมวดป้ายของ Studio + หมวดของคลังนี้ */
export const STICKER_CATEGORIES: { key: string; th: string; en: string; icon: string }[] = [
  ...ELEMENT_CATEGORIES.map((c) => ({ key: c.key as string, th: c.th, en: c.en, icon: c.icon as string })),
  { key: "heart", th: "หัวใจ / โบว์", en: "Hearts & bows", icon: "i:heart" },
  { key: "character", th: "ตัวการ์ตูน / สัตว์", en: "Characters & animals", icon: "i:paw" },
  { key: "food", th: "ขนม / เครื่องดื่ม", en: "Food & drinks", icon: "i:cake" },
  { key: "nature", th: "ดอกไม้ / ธรรมชาติ", en: "Flowers & nature", icon: "i:flower" },
  { key: "bag", th: "กระเป๋า / เครื่องหนัง", en: "Bags & leather", icon: "i:shopping-bag" },
  { key: "fashion", th: "แฟชั่น / เครื่องประดับ", en: "Fashion & accessories", icon: "i:diamond" },
  { key: "travel", th: "ท่องเที่ยว", en: "Travel", icon: "i:plane" },
  { key: "craft", th: "งานฝีมือ", en: "Craft", icon: "i:scissors" },
  { key: "other", th: "อื่น ๆ", en: "Other", icon: "i:mood-smile" },
];
export const cleanStickerCategory = (v: unknown): string => (typeof v === "string" && STICKER_CATEGORIES.some((c) => c.key === v) ? v : "other");
export const stickerCategory = (k: string) => STICKER_CATEGORIES.find((c) => c.key === k) ?? STICKER_CATEGORIES[STICKER_CATEGORIES.length - 1];

export type StickerOrigin = "set" | "upload" | "ai" | "freepik" | "library";
export const STICKER_ORIGINS: { key: StickerOrigin; th: string; en: string }[] = [
  { key: "set", th: "ชุดแบรนด์ (Claude วาด)", en: "Brand set (drawn by Claude)" },
  { key: "upload", th: "อัปโหลดเอง", en: "Uploaded" },
  { key: "ai", th: "AI สร้าง", en: "AI made" },
  { key: "freepik", th: "Freepik", en: "Freepik" },
  { key: "library", th: "หยิบจากคลังไฟล์", en: "From the file library" },
];
export const cleanStickerOrigin = (v: unknown): StickerOrigin => STICKER_ORIGINS.find((o) => o.key === v)?.key ?? "upload";

/** เพิ่มจากหน้าไหน */
export const STICKER_PAGES: { key: string; th: string; en: string }[] = [
  { key: "import", th: "นำเข้าชุดแรก", en: "First import" },
  { key: "studio", th: "Creative Studio", en: "Creative Studio" },
  { key: "story", th: "หน้าลงสตอรี่", en: "Story posting" },
  { key: "library", th: "คลังไฟล์", en: "File library" },
  { key: "picker", th: "ตัวเลือกจากคลังกลาง", en: "Library picker" },
];
export const cleanStickerPage = (v: unknown): string | null => STICKER_PAGES.find((p) => p.key === v)?.key ?? null;
export const labelOf = (list: { key: string; th: string; en: string }[], key: string | null | undefined) => list.find((x) => x.key === key) ?? null;

/** ชุดสีที่บันทึกไว้: map = สีเดิม → สีใหม่ · "*" = ทาสีเดียวทั้งชิ้น (ชิ้นที่มีแต่ PNG) */
export type StickerPalette = { id: string; name: string; name_en: string | null; map: Record<string, string> };
export function cleanStickerMap(v: unknown): Record<string, string> | null {
  if (!v || typeof v !== "object") return null;
  const all = normColor(String((v as Record<string, unknown>)["*"] ?? ""));
  if (all) return { "*": all };
  return cleanColorMap(v) ?? null;
}
export const cleanStickerName = (v: unknown, max = 120): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
export function cleanPalettes(v: unknown): StickerPalette[] {
  if (!Array.isArray(v)) return [];
  const out: StickerPalette[] = [];
  for (const x of v) {
    const o = (x ?? {}) as Record<string, unknown>;
    const id = String(o.id ?? ""), name = cleanStickerName(o.name, 60), map = cleanStickerMap(o.map);
    if (!/^[\w-]{4,40}$/.test(id) || !name || !map || out.some((p) => p.id === id)) continue;
    out.push({ id, name, name_en: cleanStickerName(o.name_en, 60) || null, map });
  }
  return out.slice(0, STICKER_PALETTE_MAX);
}
export const sameMap = (a: Record<string, string>, b: Record<string, string>) => {
  const n = (m: Record<string, string>) => Object.entries(m).filter(([k, v]) => k !== v).map(([k, v]) => `${k}>${v}`).sort().join();
  return n(a) === n(b);
};

export type StickerRow = {
  id: string;                 // = assets.id
  asset: AssetRow;
  name_en: string | null;
  category: string;
  lottie_key: string | null;
  has_svg: boolean;
  origin: StickerOrigin;
  origin_page: string | null;
  brand_id: string | null;
  palettes: StickerPalette[];
  created_at: string;
};
export const stickerFiles = (s: Pick<StickerRow, "lottie_key" | "has_svg">): string[] => [...(s.lottie_key ? ["Lottie"] : []), ...(s.has_svg ? ["SVG"] : []), "PNG"];
export const isKind = (s: Pick<StickerRow, "lottie_key" | "has_svg">, k: StickerKind) =>
  k === "lottie" ? !!s.lottie_key : k === "svg" ? s.has_svg : !s.lottie_key && !s.has_svg;

export type StickerFilter = { q?: string; kind?: string; category?: string; origin?: string; brand?: string };
export type StickerCounts = { all: number } & Record<StickerKind, number>;
/** กรอง + นับต่อประเภทไฟล์ (ตัวนับไม่โดนตัวกรองประเภทเอง — สลับแถบแล้วเลขไม่กระโดด) */
export function filterStickers(rows: StickerRow[], f: StickerFilter): { rows: StickerRow[]; counts: StickerCounts; /** จำนวนต่อหมวด (ไม่โดนตัวกรองหมวดเอง) */ categories: Record<string, number> } {
  const words = (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  const wide = rows.filter((s) => {
    if (f.origin && s.origin !== f.origin) return false;
    if (f.brand && s.brand_id !== f.brand) return false;
    if (!words.length) return true;
    const c = stickerCategory(s.category);
    const hay = `${s.asset.title} ${s.name_en ?? ""} ${s.asset.keywords ?? ""} ${c.th} ${c.en}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  const categories: Record<string, number> = {};
  for (const s of wide) categories[s.category] = (categories[s.category] ?? 0) + 1;
  const base = f.category ? wide.filter((s) => s.category === f.category) : wide;
  const counts: StickerCounts = { all: base.length, lottie: 0, svg: 0, png: 0 };
  for (const s of base) for (const k of STICKER_KINDS) if (isKind(s, k.key)) counts[k.key]++;
  const kind = STICKER_KINDS.find((k) => k.key === f.kind)?.key;
  return { rows: kind ? base.filter((s) => isKind(s, kind)) : base, counts, categories };
}

// ── สีแบรนด์ทั้งชุด ──
type Hsl = [number, number, number];
export function hexToHsl(hex: string): Hsl {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
export function hslToHex([h, s, l]: Hsl): string {
  const f = (n: number) => { const k = (n + h / 30) % 12; const a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
/** เปลี่ยนทั้งชิ้นไปโทนสีแบรนด์: คงความเข้ม-อ่อนของแต่ละสี เปลี่ยนแค่เฉด · ขาว/เกือบขาวคงเดิม (ขอบไดคัท) */
export function brandColorMap(colors: string[], brandHex: string): Record<string, string> {
  const brand = normColor(brandHex);
  if (!brand) return {};
  const [bh, bs] = hexToHsl(brand);
  const map: Record<string, string> = {};
  for (const raw of colors) {
    const c = normColor(raw);
    if (!c) continue;
    const [, s, l] = hexToHsl(c);
    if (l > 0.96) continue;
    const next = hslToHex([bh, bs < 0.05 ? 0 : Math.min(1, s * 0.35 + bs * 0.65), l]);
    if (next !== c) map[c] = next;
  }
  return map;
}
