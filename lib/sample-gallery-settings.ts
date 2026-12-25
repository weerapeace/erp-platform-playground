// ============================================================
// sample-gallery-settings — กติกาล้วนของ "ตั้งค่าหน้าลูกค้า" (หน้าตั้งค่าของทีม + หน้าลูกค้า + หลังบ้าน)
//   ตั้งครั้งเดียวใช้ทุกลิงก์ของแบรนด์ · ลิงก์ที่ตั้งชื่อ/ข้อความ/ช้างของตัวเองไว้ ใช้ของตัวเองก่อน
//   เจ้าของเลือกแบบ A + ข้อเสนอ 1-4 (2026-12-24) · เทสต์ lib/__tests__/sample-gallery-settings.test.ts · คู่มือ docs/sample-customer-gallery.md
// ============================================================
import { CARD_REF_RE, type CardStage } from "@/lib/sample-cards";
import { GALLERY_MESSAGE_MAX, GALLERY_TITLE_MAX, cleanElephants } from "@/lib/sample-gallery";

/** หมวดที่ระบบมีให้ (ลบไม่ได้ ซ่อนได้ ยกเว้น "ทั้งหมด") · months = แตกเป็นแท็บละเดือน */
export const SYSTEM_CATS = ["all", "liked", "waiting", "making", "approved", "months"] as const;
export type SystemCat = (typeof SYSTEM_CATS)[number];
export const isSystemCat = (k: string): k is SystemCat => (SYSTEM_CATS as readonly string[]).includes(k);
export const systemCatLabel = (k: SystemCat): { th: string; en: string } => ({
  all: { th: "ทั้งหมด", en: "All" }, liked: { th: "ที่ถูกใจ", en: "Liked" }, waiting: { th: "รอคุณตอบ", en: "Waiting for you" },
  making: { th: "กำลังทำ", en: "In progress" }, approved: { th: "อนุมัติแล้ว", en: "Approved" }, months: { th: "แยกตามเดือน", en: "By month" },
})[k];

// ── ฉากเปิด Good Goods: แบบขยับ + คำพูดของคนในภาพ (เจ้าของเลือก 2026-12-24) ──
/** parts = คน ใบไม้ บัว ช้าง ขยับจริงทีละชิ้น ผลัดกันเด่น · soft = แบบเดิม ภาพไหวเบา ๆ ไม่มีคำพูด */
export type GalleryMotion = "parts" | "soft";
/** ภาพเลื่อนขึ้นลงชมวิวเองระหว่างอยู่หน้ากล่อง (วินาทีต่อรอบ · off = อยู่นิ่ง) */
export const PAN_SECONDS = { slow: 80, medium: 50, off: 0 } as const;
export type GalleryPan = keyof typeof PAN_SECONDS;
/** ฉากเปิดเล่นกี่วินาทีจนจบ */
export const INTRO_MIN = 3, INTRO_MAX = 12, INTRO_DEFAULT = 5;
export const cleanIntroSeconds = (v: unknown): number => { const n = typeof v === "number" ? Math.round(v) : NaN; return n >= INTRO_MIN && n <= INTRO_MAX ? n : INTRO_DEFAULT; };
/** กลางวันสลับกลางคืนเอง: อยู่หน้ากล่องกี่วินาทีแล้วมืด */
export const NIGHT_MIN = 4, NIGHT_MAX = 40, NIGHT_DEFAULT = 8;
export const cleanNightAfter = (v: unknown): number => { const n = typeof v === "number" ? Math.round(v) : NaN; return n >= NIGHT_MIN && n <= NIGHT_MAX ? n : NIGHT_DEFAULT; };
export const SPEECH_MAX = 28;
export const SPEECH = [
  { key: "teach", who: "ครูสอนสานกระเป๋า", who_en: "Weaving teacher", th: "สานแบบนี้นะ", en: "Weave it like this" },
  { key: "reply", who: "คนตอบ", who_en: "Reply", th: "สวยจัง", en: "So pretty" },
  { key: "trade", who: "คนซื้อหน้าบ้าน", who_en: "Buyer in the yard", th: "ใบนี้น่ารักจัง", en: "I love this one" },
  { key: "boat", who: "คนพายเรือทักทาย", who_en: "Boat greeting", th: "สวัสดีจ้า", en: "Hello there" },
  { key: "chant", who: "ตอนพระสวดมนต์", who_en: "While the monks chant", th: "สาธุ", en: "Sadhu" },
] as const;
export type SpeechKey = (typeof SPEECH)[number]["key"];
/** เฉพาะคำที่ทีมแก้เอง (ไม่มี = คำเริ่มต้น) */
export type GallerySpeech = Partial<Record<SpeechKey, { th: string | null; en: string | null }>>;
export const cleanSpeech = (raw: unknown): GallerySpeech => {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, { th?: unknown; en?: unknown } | null>;
  return Object.fromEntries(SPEECH.flatMap(({ key }) => { const th = text(r[key]?.th, SPEECH_MAX), en = text(r[key]?.en, SPEECH_MAX); return th || en ? [[key, { th, en }]] : []; }));
};
/** คำที่โชว์จริง: แก้แค่ไทย = ภาษาอังกฤษใช้คำไทยที่แก้ (ไม่ใช่คำเริ่มต้นที่ความหมายไม่ตรงแล้ว) */
export const speechText = (s: GallerySpeech | undefined, key: SpeechKey, en: boolean): string => { const d = SPEECH.find((x) => x.key === key)!, own = s?.[key]; return own ? (en ? own.en ?? own.th : own.th ?? own.en)! : en ? d.en : d.th; };

/** หมวดของทีม: key "own:<uuid>" · refs = การ์ดในหมวด · deleted = ลบแบบเก็บไว้ก่อน */
export type GalleryCategory = { key: string; show: boolean; name?: string; name_en?: string | null; refs?: string[]; deleted?: boolean };
export type GallerySettings = {
  title: string | null; title_en: string | null; message: string | null; message_en: string | null;
  elephants: string[] | null;
  /** จำนวนชุดต่อแถวบนคอมตอนเปิดครั้งแรก (ลูกค้าปรับเองได้) */
  cols: number;
  /** เล่นฉากเปิดครั้งแรกของวันที่เข้า · เล่นกี่วินาที */
  intro: boolean; intro_seconds: number;
  /** ฉากเปิด Good Goods */
  motion: GalleryMotion; speech: GallerySpeech; pan: GalleryPan; night: boolean; night_after: number;
  categories: GalleryCategory[];
};
export const CAT_NAME_MAX = 60, CAT_MAX = 40, CAT_REFS_MAX = 2000;
export const COLS_MIN = 2, COLS_MAX = 6, COLS_DEFAULT = 3;
export const DEFAULT_TITLE = { th: "ตัวอย่างงานของคุณพร้อมให้ชมแล้ว", en: "Your samples are ready to view" };
const OWN_RE = /^own:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const defaultSettings = (): GallerySettings => ({ title: null, title_en: null, message: null, message_en: null, elephants: null, cols: COLS_DEFAULT, intro: true, intro_seconds: INTRO_DEFAULT, motion: "parts", speech: {}, pan: "slow", night: true, night_after: NIGHT_DEFAULT, categories: SYSTEM_CATS.map((key) => ({ key, show: true })) });

const text = (v: unknown, max: number): string | null => (typeof v === "string" ? v.trim().slice(0, max) || null : null);

/** ค่าที่อ่านจากที่เก็บ/ที่หน้าจอส่งมา → ค่าที่ใช้ได้เสมอ (หมวดระบบครบทุกตัว · หมวดซ้ำ/ผิดรูปตัดทิ้ง) */
export function cleanSettings(raw: unknown): GallerySettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>(), categories: GalleryCategory[] = [];
  let own = 0;
  for (const x of Array.isArray(r.categories) ? r.categories : []) {
    const c = (x ?? {}) as Record<string, unknown>, key = typeof c.key === "string" ? c.key : "";
    if (seen.has(key)) continue;
    if (isSystemCat(key)) { seen.add(key); categories.push({ key, show: key === "all" || c.show !== false }); continue; }
    const name = text(c.name, CAT_NAME_MAX), name_en = text(c.name_en, CAT_NAME_MAX);
    if (!OWN_RE.test(key) || !(name ?? name_en) || own >= CAT_MAX) continue;
    own++; seen.add(key);
    const refs = [...new Set((Array.isArray(c.refs) ? c.refs : []).filter((v): v is string => typeof v === "string" && CARD_REF_RE.test(v)))].slice(0, CAT_REFS_MAX);
    categories.push({ key, show: c.show !== false, name: (name ?? name_en)!, name_en, refs, ...(c.deleted === true ? { deleted: true } : {}) });
  }
  // หมวดระบบที่ยังไม่มีในค่าที่บันทึก (เช่น เพิ่มใหม่ในโค้ด) ต่อท้าย
  for (const key of SYSTEM_CATS) if (!seen.has(key)) categories.push({ key, show: true });
  const cols = Math.round(Number(r.cols));
  return {
    title: text(r.title, GALLERY_TITLE_MAX), title_en: text(r.title_en, GALLERY_TITLE_MAX), message: text(r.message, GALLERY_MESSAGE_MAX), message_en: text(r.message_en, GALLERY_MESSAGE_MAX),
    elephants: cleanElephants(r.elephants), cols: cols >= COLS_MIN && cols <= COLS_MAX ? cols : COLS_DEFAULT, intro: r.intro !== false, intro_seconds: cleanIntroSeconds(r.intro_seconds), pan: r.pan === "medium" || r.pan === "off" ? r.pan : "slow", motion: r.motion === "soft" ? "soft" : "parts", speech: cleanSpeech(r.speech), night: r.night !== false, night_after: cleanNightAfter(r.night_after), categories,
  };
}

/** ปัญหาที่ต้องแก้ก่อนบันทึก (หมวดไม่มีชื่อจะถูกตัดทิ้งเงียบ ๆ ไม่ได้) */
export function settingsProblem(s: Pick<GallerySettings, "categories">): "name" | "same" | "many" | null {
  const own = s.categories.filter((c) => !isSystemCat(c.key)), live = own.filter((c) => !c.deleted);
  if (own.some((c) => !c.name?.trim() && !c.name_en?.trim())) return "name";
  const names = live.map((c) => (c.name?.trim() || c.name_en?.trim() || "").toLowerCase());
  return new Set(names).size !== names.length ? "same" : own.length > CAT_MAX ? "many" : null;
}

/** หมวดของการ์ด · การ์ดสินค้า (จับคู่ SKU แล้ว) ได้หมวดของอัลบั้มเดิมด้วย — จับคู่แล้วหมวดไม่หาย */
export function catsOf(card: { ref: string; album_id: string }, categories: readonly GalleryCategory[]): string[] {
  const from = card.ref.startsWith("sku:") && card.album_id ? `album:${card.album_id}` : null;
  return categories.filter((c) => c.refs && !c.deleted && (c.refs.includes(card.ref) || (!!from && c.refs.includes(from)))).map((c) => c.key);
}

/** หมวดที่ส่งให้หน้าลูกค้า: เฉพาะที่เปิดโชว์ ตามลำดับ (ไม่มีรายการการ์ดของหมวดที่ซ่อนหลุดไป) */
export type CustomerTab = { key: string; name?: string; name_en?: string | null };
export const customerTabs = (categories: readonly GalleryCategory[]): CustomerTab[] =>
  categories.filter((c) => c.show && !c.deleted).map((c) => (isSystemCat(c.key) ? { key: c.key } : { key: c.key, name: c.name!, name_en: c.name_en ?? null }));

export const monthOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" }).slice(0, 7);
export type TabCard = { cats?: readonly string[]; date: string; liked: boolean; stage: Pick<CardStage, "group"> | null };
export const inTab = (key: string, c: TabCard): boolean =>
  key === "all" || (key === "liked" ? c.liked : key.startsWith("own:") ? !!c.cats?.includes(key) : c.stage?.group === key || monthOf(c.date) === key);
/** แท็บที่ลูกค้าเห็นจริง: หมวดที่ไม่มีชุดซ่อนเอง (keep = แท็บที่เปิดอยู่ ไม่ให้หายไปจากมือ) · เดือนเดียวไม่ต้องแยก */
export function visibleTabs(tabs: readonly CustomerTab[], cards: readonly TabCard[], keep?: string): (CustomerTab & { n: number })[] {
  const months = [...new Set(cards.map((c) => monthOf(c.date)))].sort().reverse();
  return tabs.flatMap((x) => (x.key === "months" ? (months.length > 1 ? months.map((key): CustomerTab => ({ key })) : []) : [x]))
    .map((x) => ({ ...x, n: cards.filter((c) => inTab(x.key, c)).length })).filter((x) => x.n > 0 || x.key === "all" || x.key === keep);
}

/** ผลของการบันทึก (ฝั่งหน้าจอ) */
export type StoredLike = { ready: boolean; settings: GallerySettings; version: number };

/** ชุดที่เลือกในหน้าต่างเลือกชุด → refs ใหม่ของหมวด · ชุดที่ตอนนี้ไม่อยู่บนหน้า (อัลบั้มในถังขยะ) ยังอยู่ในหมวด · เอาการ์ดสินค้าออก = เลิกตามอัลบั้มเดิม */
export function pickedRefs(old: readonly string[], cards: readonly { ref: string; album_id: string }[], picked: ReadonlySet<string>): string[] {
  const here = new Set(cards.map((c) => c.ref)), dropped = new Set(cards.filter((c) => c.ref.startsWith("sku:") && !picked.has(c.ref)).map((c) => `album:${c.album_id}`));
  return [...old.filter((r) => !here.has(r) && !dropped.has(r)), ...picked].filter((r, i, all) => all.indexOf(r) === i);
}

// ── ระบบเสนอหมวด (ทีมยืนยันก่อนเสมอ) ──
/** ดูจากคำในชื่อรุ่น — หมวดสินค้าในระบบของแบรนด์ลูกค้าเป็นหมวดเดียวกันหมด ("แบรนด์ลูกค้า") ใช้แยกไม่ได้ · เรียงจากเฉพาะเจาะจงไปกว้าง */
export const CAT_RULES: readonly { name: string; name_en: string; re: RegExp }[] = [
  { name: "พวงกุญแจ", name_en: "Keychains", re: /พวงกุญแจ|ช้างห้อย|key\s?(chain|ring)|charm/i },
  { name: "กระเป๋าใบเล็ก", name_en: "Pouches & small bags", re: /pouch|ใส่การ์ด|กระเป๋าการ์ด|ใส่เหรียญ|card holder|coin/i },
  { name: "กระเป๋าเดินทาง", name_en: "Travel bags", re: /เดินทาง|overnight|travel|duffle/i },
  { name: "กระเป๋า Hobo", name_en: "Hobo bags", re: /hobo|โฮโบ/i },
  { name: "กระเป๋า Tote", name_en: "Tote bags", re: /tote|โท้ท|โท๊ท|ถุงผ้า|shopping/i },
  { name: "กระเป๋าทรงหมอน", name_en: "Pillow bags", re: /ทรงหมอน|pillow/i },
  { name: "กระเป๋าสะพาย", name_en: "Shoulder & crossbody bags", re: /สะพาย|crossbody|shoulder/i },
  { name: "กระเป๋าถือ", name_en: "Handbags", re: /กระเป๋าถือ|ทรงถือ|hand\s?bag/i },
];
export type SuggestCard = { ref: string; album_id: string; /** ชื่อที่ยืนยันแล้ว */ names: readonly (string | null)[]; /** ชื่อ SKU ที่ระบบเดาจากรูป ยังไม่มีคนยืนยัน */ guess: string | null };
export type CatSuggestion = { name: string; name_en: string; /** หมวดเดิมชื่อเดียวกัน (มี = เพิ่มเข้าหมวดนั้น) */ key: string | null; items: { ref: string; sure: boolean }[] };
/** เสนอเฉพาะชุดที่ยังไม่อยู่หมวดไหน */
export function suggestCategories(cards: readonly SuggestCard[], categories: readonly GalleryCategory[]): CatSuggestion[] {
  const out = new Map<string, CatSuggestion>(), rule = (s: string) => CAT_RULES.find((r) => r.re.test(s));
  for (const c of cards) {
    if (catsOf(c, categories).length) continue;
    const known = rule(c.names.filter(Boolean).join(" ")), hit = known ?? (c.guess ? rule(c.guess) : undefined);
    if (!hit) continue;
    const g = out.get(hit.name) ?? { name: hit.name, name_en: hit.name_en, key: categories.find((x) => !x.deleted && x.name?.trim().toLowerCase() === hit.name.toLowerCase())?.key ?? null, items: [] };
    g.items.push({ ref: c.ref, sure: !!known });
    out.set(hit.name, g);
  }
  return [...out.values()].sort((a, b) => b.items.length - a.items.length);
}
/** ใส่ชุดเข้าหมวด (หมวดใหม่ = ต่อท้ายหมวดของทีม ก่อนหมวดเดือน) */
export function addToCategory(categories: readonly GalleryCategory[], cat: { key: string; name: string; name_en: string | null }, refs: readonly string[]): GalleryCategory[] {
  if (categories.some((c) => c.key === cat.key)) return categories.map((c) => (c.key === cat.key ? { ...c, refs: [...new Set([...(c.refs ?? []), ...refs])] } : c));
  const row: GalleryCategory = { ...cat, show: true, refs: [...new Set(refs)] }, at = categories.findIndex((c) => c.key === "months");
  return at < 0 ? [...categories, row] : [...categories.slice(0, at), row, ...categories.slice(at)];
}

/** ค่าที่ลิงก์ใช้จริง: ของลิงก์เองก่อน → ค่ากลางของแบรนด์ → ค่าเริ่มต้น */
export function effectiveText(link: { title: string | null; message: string | null; elephants: unknown }, s: GallerySettings) {
  return {
    own_title: !!(link.title ?? s.title), title: link.title ?? s.title ?? DEFAULT_TITLE.th, title_en: link.title ? null : s.title ? s.title_en : s.title_en ?? DEFAULT_TITLE.en,
    message: link.message ?? s.message, message_en: link.message ? null : s.message_en, elephants: cleanElephants(link.elephants) ?? s.elephants,
  };
}

/** ค่าที่ลงประวัติ (หมวด = ชื่อ + จำนวนชุด อ่านง่ายกว่ารายการรหัส) */
export const settingsForAudit = (s: GallerySettings): Record<string, unknown> => ({
  title: s.title, title_en: s.title_en, message: s.message, message_en: s.message_en, elephants: s.elephants?.join(" ") ?? null, cols: s.cols, intro: s.intro, intro_seconds: s.intro_seconds, pan: s.pan, motion: s.motion, night: s.night, night_after: s.night_after,
  ...Object.fromEntries(SPEECH.map(({ key }) => [`speech ${key}`, s.speech[key] ? [s.speech[key].th, s.speech[key].en].filter(Boolean).join(" / ") : null])),
  order: s.categories.filter((c) => !c.deleted).map((c) => (isSystemCat(c.key) ? systemCatLabel(c.key).th : c.name)).join(" > "),
  hidden: s.categories.filter((c) => !c.show && !c.deleted).map((c) => (isSystemCat(c.key) ? systemCatLabel(c.key).th : c.name)).join(", ") || null,
  ...Object.fromEntries(s.categories.filter((c) => c.refs).map((c) => [`category ${c.key.slice(4, 12)}`, c.deleted ? null : `${c.name}${c.name_en ? ` / ${c.name_en}` : ""} (${c.refs!.length}: ${[...c.refs!].sort().map((r) => r.slice(0, 14)).join(" ")})`])),
});
