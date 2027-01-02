/**
 * ประเภทชิ้นงานของแผน Mass (เจ้าของเลือก 2026-12-28 แบบ A ทีละช่องทาง + ข้อเสนอ 1-6) · docs/marketing-content-plan.md
 *   1 ประเภท = 1 แบบที่ลงได้ใน 1 ช่องทาง เช่น Instagram › Reels · Shopee › แบนเนอร์หลักหน้าร้าน
 *   ทีมเพิ่ม/แก้/เรียง/ลบเองได้ — เก็บใน ui_config PIECE_TYPES_KEY (/api/content-calendar/piece-types)
 *   สูตร (recipe) = ชุดประเภท + จำนวน ที่เซฟไว้ใช้เดือนหน้า — ui_config MASS_RECIPES_KEY (/api/content-calendar/mass-recipes)
 * ⚠️ pure ล้วน · import จาก mass-plan ได้เฉพาะ type (กันวงกลม)
 */
import { tr } from "@/lib/lang";
import { capsOf } from "@/lib/social-publish/capabilities";
import type { UiListRules } from "@/lib/ui-config-list";
import type { MassFreq } from "@/lib/marketing/mass-plan";

export const PIECE_TYPES_KEY = "content_mass_piece_types";
export const MASS_RECIPES_KEY = "content_mass_recipes";

export type PieceKind = "image" | "album" | "reel" | "video" | "story" | "text" | "banner" | "article";
export const PIECE_KINDS: { value: PieceKind; label: string; label_en: string }[] = [
  { value: "image", label: "รูปเดียว", label_en: "Single image" },
  { value: "album", label: "หลายรูป (อัลบั้ม)", label_en: "Album" },
  { value: "reel", label: "คลิปสั้นแนวตั้ง", label_en: "Short vertical clip" },
  { value: "video", label: "วิดีโอ", label_en: "Video" },
  { value: "story", label: "สตอรี่", label_en: "Story" },
  { value: "text", label: "ข้อความอย่างเดียว", label_en: "Text only" },
  { value: "banner", label: "แบนเนอร์", label_en: "Banner" },
  { value: "article", label: "บทความ", label_en: "Article" },
];
/** ไอคอน + สีประจำแบบ (ชิปในปฏิทินภาพรวม + รายการประเภท) */
export const PIECE_KIND_LOOK: Record<PieceKind, { icon: string; cls: string }> = {
  image: { icon: "i:photo", cls: "bg-sky-100 text-sky-800" },
  album: { icon: "i:photo", cls: "bg-emerald-100 text-emerald-800" },
  reel: { icon: "i:movie", cls: "bg-orange-100 text-orange-800" },
  video: { icon: "i:movie", cls: "bg-orange-100 text-orange-800" },
  story: { icon: "i:circle-dashed", cls: "bg-violet-100 text-violet-800" },
  text: { icon: "i:message-circle", cls: "bg-slate-200 text-slate-700" },
  banner: { icon: "i:ad", cls: "bg-amber-100 text-amber-800" },
  article: { icon: "i:file-text", cls: "bg-slate-200 text-slate-700" },
};
export type PieceType = {
  id: string; platform: string; name: string; name_en?: string | null; kind: PieceKind;
  /** ขนาด/สัดส่วนที่รับ คั่นด้วยจุลภาค เช่น "4:5, 1:1" หรือ "1200x600" · ว่าง = ไม่ตรวจ */
  ratios: string;
  /** แบนเนอร์ที่ลงประจำ — ใช้รับรอบจากเทมเพลตประจำก่อนตัวอื่น */
  regular?: boolean;
  sort_order: number; deleted_at?: string | null; updated_at?: string | null; updated_by?: string | null;
};

const D = (id: string, platform: string, name: string, name_en: string, kind: PieceKind, ratios: string, regular = false): Omit<PieceType, "sort_order"> => ({ id, platform, name, name_en, kind, ratios, regular });
export const DEFAULT_PIECE_TYPES: PieceType[] = [
  D("ig_single", "instagram", "โพสต์รูปเดียว", "Single post", "image", "4:5, 1:1"),
  D("ig_album", "instagram", "อัลบั้มหลายรูป", "Carousel", "album", "4:5, 1:1"),
  D("ig_reels", "instagram", "Reels", "Reels", "reel", "9:16"),
  D("ig_story", "instagram", "Story", "Story", "story", "9:16"),
  D("fb_single", "facebook", "โพสต์รูปเดียว", "Single post", "image", "4:5, 1:1"),
  D("fb_album", "facebook", "อัลบั้มหลายรูป", "Album", "album", "4:5, 1:1"),
  D("fb_reels", "facebook", "วิดีโอ / Reels", "Video / Reels", "reel", "9:16"),
  D("fb_story", "facebook", "Story", "Story", "story", "9:16"),
  D("tt_video", "tiktok", "วิดีโอ", "Video", "video", "9:16"),
  D("tt_album", "tiktok", "โพสต์รูปปัดดู", "Photo carousel", "album", "9:16, 4:5, 1:1"),
  D("x_image", "x", "ข้อความ + รูป", "Text + image", "image", ""),
  D("x_text", "x", "ข้อความอย่างเดียว", "Text only", "text", ""),
  D("x_video", "x", "วิดีโอ", "Video", "video", ""),
  D("sp_main", "shopee", "แบนเนอร์หลักหน้าร้าน", "Main shop banner", "banner", "", true),
  D("sp_double", "shopee", "แบนเนอร์โปรวันเลขเบิ้ล", "Double-day promo banner", "banner", "", true),
  D("sp_category", "shopee", "แบนเนอร์หมวดสินค้า", "Category banner", "banner", ""),
  D("sp_cover", "shopee", "รูปปกสินค้าใหม่", "New product cover", "image", "1:1"),
  D("lz_main", "lazada", "แบนเนอร์หลักหน้าร้าน", "Main shop banner", "banner", "", true),
  D("lz_campaign", "lazada", "แบนเนอร์แคมเปญ", "Campaign banner", "banner", "", true),
  D("lz_category", "lazada", "แบนเนอร์หมวดสินค้า", "Category banner", "banner", ""),
  D("web_hero", "website", "แบนเนอร์สไลด์หน้าแรก", "Homepage slide", "banner", "", true),
  D("web_category", "website", "แบนเนอร์หมวด", "Category banner", "banner", ""),
  D("web_article", "website", "บทความ", "Article", "article", ""),
  D("yt_short", "youtube", "Shorts", "Shorts", "reel", "9:16"),
  D("yt_video", "youtube", "วิดีโอยาว", "Long video", "video", "16:9"),
  D("pin_image", "pinterest", "พินรูป", "Image pin", "image", "2:3"),
  D("line_broadcast", "line_oa", "ข้อความบรอดแคสต์", "Broadcast", "image", ""),
  D("ls_banner", "line_shopping", "แบนเนอร์หน้าร้าน", "Shop banner", "banner", ""),
].map((x, i) => ({ ...x, sort_order: i }));

const ID_RE = /^[a-z0-9_-]{1,40}$/i;
const KINDS = new Set(PIECE_KINDS.map((k) => k.value));
const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const meta = (o: Record<string, unknown>) => ({
  sort_order: Number.isFinite(Number(o.sort_order)) ? Number(o.sort_order) : 0,
  deleted_at: typeof o.deleted_at === "string" ? o.deleted_at : null,
  updated_at: typeof o.updated_at === "string" ? o.updated_at : null,
  updated_by: typeof o.updated_by === "string" ? o.updated_by : null,
});

/** "4:5" · "1200x600" (รับ × / * / ช่องว่าง) → อัตราส่วน กว้าง÷สูง · อ่านไม่ออก = null */
export function parseRatio(token: string): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*[:x×*/]\s*(\d+(?:\.\d+)?)$/i.exec(token.trim());
  if (!m) return null;
  const w = Number(m[1]), h = Number(m[2]);
  return w > 0 && h > 0 ? w / h : null;
}
export const ratioTokens = (text: string) => (text ?? "").split(/[,，\n]+/).map((x) => x.trim()).filter(Boolean);
const RATIO_TOLERANCE = 0.03;
/** รูปนี้เข้ากับสัดส่วนที่ตั้งไว้ไหม · ไม่ได้ตั้ง / ไม่รู้ขนาดรูป = ผ่าน (ไม่เดา) */
export function ratioFits(ratios: string, size: { w?: number; h?: number }): boolean {
  const want = ratioTokens(ratios).map(parseRatio).filter((x): x is number => x != null);
  if (!want.length || !size.w || !size.h) return true;
  const r = size.w / size.h;
  return want.some((x) => Math.abs(r / x - 1) <= RATIO_TOLERANCE);
}

export function cleanPieceType(r: unknown): PieceType | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const id = s(o.id, 40), name = s(o.name, 60), platform = s(o.platform, 40);
  if (!ID_RE.test(id) || !name || !ID_RE.test(platform)) return null;
  return { id, platform, name, name_en: s(o.name_en, 60) || null, kind: KINDS.has(o.kind as PieceKind) ? (o.kind as PieceKind) : "image", ratios: ratioTokens(s(o.ratios, 80)).join(", "), regular: o.regular === true, ...meta(o) };
}
const listOf = (raw: unknown): unknown[] | null => (raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items) ? (raw as { items: unknown[] }).items : null);
function normalize<T extends { id: string; sort_order: number }>(raw: unknown, clean: (r: unknown) => T | null, fallback: T[]): T[] {
  const list = listOf(raw);
  if (!list) return fallback.map((x) => ({ ...x }));
  const out: T[] = [];
  for (const r of list) { const x = clean(r); if (x && !out.some((y) => y.id === x.id)) out.push(x); }
  return out.sort((a, b) => a.sort_order - b.sort_order);
}
export const normalizePieceTypes = (raw: unknown) => normalize(raw, cleanPieceType, DEFAULT_PIECE_TYPES);
const rnd = (p: string) => `${p}_${Math.random().toString(36).slice(2, 8)}`;
export const PIECE_TYPE_RULES: UiListRules<PieceType> = {
  noun: "ประเภทชิ้นงาน", clean: cleanPieceType, newId: () => rnd("pt"), scope: (x) => x.platform,
  validate: (x) => { const bad = ratioTokens(x.ratios).find((k) => parseRatio(k) == null); return bad ? `อ่านขนาด "${bad}" ไม่ออก — ใส่แบบ 4:5 หรือ 1200x600` : null; },
};
export const pieceName = (x: Pick<PieceType, "name" | "name_en">) => tr(x.name, x.name_en || x.name);
export const activePieces = (list: PieceType[]) => list.filter((x) => !x.deleted_at);
export const findPiece = (list: PieceType[], id: string | null | undefined) => (id ? list.find((x) => x.id === id) ?? null : null);

/** รูปแบบโพสต์ของระบบ (platform_formats) ที่ตรงกับประเภทนี้ — ไม่มี (ร้านค้า/เว็บ/ข้อความ) = null */
export function pieceFormat(x: Pick<PieceType, "platform" | "kind">): string | null {
  const caps = capsOf(x.platform);
  if (caps?.kind !== "social") return null;
  const has = (k: string) => caps.formats.some((f) => f.key === k);
  const want: Partial<Record<PieceKind, string[]>> = { image: ["single"], album: ["carousel"], reel: ["reels", "video"], video: ["video", "reels"], story: ["story"] };
  return (want[x.kind] ?? []).find(has) ?? null;
}
/** ประเภทคอนเทนต์ (post_type) ที่ตรงกัน — ไม่มี = null */
export const piecePostType = (k: PieceKind): string | null => ({ image: "image", album: "album", reel: "reel", video: "video", story: "story", banner: "image" } as Partial<Record<PieceKind, string>>)[k] ?? null;
/** รูปขั้นต่ำก่อนลงของจริง */
export const minPhotos = (k: PieceKind) => (k === "text" ? 0 : k === "album" ? 2 : 1);

const squash = (x: string) => x.toLowerCase().replace(/[\s_\-./()]/g, "");
/** ชื่อประเภทที่ AI/คนพิมพ์มา → ประเภทในช่องทางนั้น (ชื่อตรงก่อน แล้วค่อยดูคำที่อยู่ในกัน) */
export function matchPiece(raw: string, platform: string, types: PieceType[]): PieceType | null {
  const k = squash(raw ?? "");
  if (!k) return null;
  const mine = types.filter((x) => x.platform === platform);
  const names = (x: PieceType) => [x.id, x.name, x.name_en ?? ""].map(squash).filter(Boolean);
  return mine.find((x) => names(x).includes(k)) ?? mine.find((x) => names(x).some((n) => n.length > 3 && (k.includes(n) || n.includes(k)))) ?? null;
}
/** ประเภทที่รับรอบจากเทมเพลตประจำ: วันเลขเบิ้ล → ตัวที่ชื่อเกี่ยวกับโปร/แคมเปญ · นอกนั้น = แบนเนอร์ประจำตัวแรก */
export function pieceForRule(platform: string, ruleKind: string, types: PieceType[]): PieceType | null {
  const banners = types.filter((x) => x.platform === platform && x.kind === "banner").sort((a, b) => Number(!!b.regular) - Number(!!a.regular));
  const promo = /เลขเบิ้ล|แคมเปญ|โปร|double|campaign|promo/i;
  const isPromo = (x: PieceType) => promo.test(`${x.name} ${x.name_en ?? ""}`);
  return (ruleKind === "double_day" ? banners.find(isPromo) : banners.find((x) => !isPromo(x))) ?? banners[0] ?? null;
}

// ── จำนวนต่อประเภทในโจทย์ ──
export type PieceAsk = { id: string; platform: string; name: string; kind: PieceKind; ratios: string; freq: MassFreq };
/** จำนวนที่ตั้งไว้ต่อประเภท → รายการที่ใช้วางแผน (ตัดตัวที่ลบแล้ว/จำนวน 0) เรียงตามรายการ */
export const askedPieces = (types: PieceType[], freq: Record<string, MassFreq>): PieceAsk[] =>
  activePieces(types).filter((x) => (freq[x.id]?.n ?? 0) > 0).map((x) => ({ id: x.id, platform: x.platform, name: x.name, kind: x.kind, ratios: x.ratios, freq: freq[x.id] }));

// ── สูตร ──
export type MassRecipe = { id: string; name: string; name_en?: string | null; pieces: Record<string, MassFreq>; share: boolean; /** ประเภทที่เชื่อมเป็นโพสต์เดียวกัน (lib/marketing/mass-links) */ links?: string[][]; sort_order: number; deleted_at?: string | null; updated_at?: string | null; updated_by?: string | null };
export function cleanPieceFreqs(v: unknown): Record<string, MassFreq> {
  const out: Record<string, MassFreq> = {};
  for (const [id, f] of Object.entries((v && typeof v === "object" ? v : {}) as Record<string, { n?: unknown; unit?: unknown }>).slice(0, 100)) {
    const unit = f?.unit === "month" ? "month" as const : "week" as const, n = Math.round(Number(f?.n));
    if (ID_RE.test(id) && Number.isFinite(n) && n > 0) out[id] = { n: Math.min(unit === "week" ? 21 : 90, n), unit };
  }
  return out;
}
/** กลุ่มที่เชื่อมกัน: กลุ่มละ ≥ 2 · ประเภทหนึ่งอยู่ได้กลุ่มเดียว · ค่าเพี้ยนตัดทิ้ง */
export function cleanLinks(v: unknown): string[][] {
  const seen = new Set<string>(), out: string[][] = [];
  for (const g of (Array.isArray(v) ? v : []).slice(0, 50)) {
    const ids = [...new Set((Array.isArray(g) ? g : []).filter((x): x is string => typeof x === "string" && ID_RE.test(x) && !seen.has(x)))].slice(0, 20);
    if (ids.length > 1) { ids.forEach((x) => seen.add(x)); out.push(ids); }
  }
  return out;
}
export function cleanRecipe(r: unknown): MassRecipe | null {
  if (!r || typeof r !== "object") return null;
  const o = r as Record<string, unknown>;
  const id = s(o.id, 40), name = s(o.name, 60);
  if (!ID_RE.test(id) || !name) return null;
  return { id, name, name_en: s(o.name_en, 60) || null, pieces: cleanPieceFreqs(o.pieces), share: o.share !== false, links: cleanLinks(o.links), ...meta(o) };
}
export const normalizeRecipes = (raw: unknown) => normalize(raw, cleanRecipe, []);
export const RECIPE_RULES: UiListRules<MassRecipe> = {
  noun: "สูตร", clean: cleanRecipe, newId: () => rnd("rc"),
  validate: (x) => (Object.keys(x.pieces).length ? null : "ใส่จำนวนอย่างน้อย 1 ประเภทก่อนเซฟเป็นสูตร"),
};
