/**
 * ✨ "ให้ AI ร่าง" แคปชั่น — ของกลาง pure (ใช้ได้ทั้งหน้าจอ + server · มีเทสต์) · เจ้าของสั่ง 2026-12-14
 *
 *   สไตล์ (STYLE_PRESETS) — ทุกแพลตฟอร์มเลือกได้ทุกแบบ + มีคำอธิบาย/ตัวอย่าง · แบรนด์เพิ่มสไตล์เองได้ (custom_styles)
 *   ตั้งค่า (DraftSettings) — จำต่อแบรนด์ (ui_config caption_draft_settings) · ปรับเฉพาะโพสต์ได้ (ui_config caption_draft_post:<id>)
 *   แฮชแท็ก — ต้องมีอะไร · กี่อันต่อแพลตฟอร์ม · แท็กที่ต้องใส่ทุกครั้ง
 *   ป้ายเตือน (captionIssues / hasCaptionIssue) — ลิงก์ร้านหาย (แดง) · ข้อมูลสินค้าไม่ครบ (เหลือง) · ปฏิทินใช้ hasCaptionIssue ขึ้นจุดแดง
 *
 * ที่เก็บ: ui_config เท่านั้น (ไม่มีตารางใหม่) · server = lib/caption-draft-server.ts · หน้าจอเรียก = lib/caption-draft-client.ts
 */

export const DRAFT_SETTINGS_KEY = "caption_draft_settings";          // { brands: { [brand_id | "*"]: DraftSettings } }
export const draftPostKey = (contentId: string) => `caption_draft_post:${contentId}`;   // DraftSettings (เฉพาะโพสต์นี้)
export const BEST_CAPTIONS_KEY = "caption_best_examples";            // { [brand_id]: BestCaption[] }
export const BEST_PER_BRAND = 30;

export type StylePreset = { key: string; th: string; en: string; desc_th: string; desc_en: string; example: string; prompt: string; custom?: boolean };

/** สไตล์ที่มีให้ทุกแบรนด์ — ลำดับ = ลำดับที่โชว์ในป๊อป */
export const STYLE_PRESETS: StylePreset[] = [
  { key: "product_link", th: "Product Link", en: "Product link",
    desc_th: "ข้อความนำสั้น ๆ แล้วตามด้วยลิงก์ร้านทุกร้านเป็นรายการ ให้คนกดซื้อทันที",
    desc_en: "A short intro, then every shop link as a list so people can buy right away",
    example: "กระเป๋าใบเล็กหนังแท้ ⬇ Shopee: … Lazada: …",
    prompt: "สไตล์ Product Link: ข้อความนำ 1-3 บรรทัดบอกว่าสินค้าคืออะไร จุดเด่นเดียว แล้วจบด้วยชวนกดลิงก์ · ไม่ต้องพิมพ์ลิงก์เอง (ระบบเติมลิงก์ร้านต่อท้ายให้)" },
  { key: "story", th: "เล่าเรื่องยาว", en: "Long story",
    desc_th: "เล่าที่มา/การใช้งานจริง 3-4 ย่อหน้า สร้างอารมณ์ร่วม เหมาะ Facebook",
    desc_en: "Tell the story or real use in 3–4 paragraphs to build feeling — good for Facebook",
    example: "เช้าวันจันทร์ที่รีบที่สุด กระเป๋าใบนี้…",
    prompt: "สไตล์เล่าเรื่องยาว: 3-4 ย่อหน้า เปิดด้วยสถานการณ์ที่คนอ่านเจอจริง เล่าการใช้งาน แล้วปิดด้วยชวนซื้อแบบไม่ยัดเยียด" },
  { key: "short", th: "สั้น กระชับ", en: "Short",
    desc_th: "1-2 ประโยค บอกจุดเด่นเดียว + ชวนกด",
    desc_en: "1–2 sentences with one key point and a call to action",
    example: "เบา บาง ใส่การ์ดได้ 8 ใบ",
    prompt: "สไตล์สั้น: 1-2 ประโยคเท่านั้น บอกจุดเด่นที่ชัดที่สุดเรื่องเดียว + ชวนกด" },
  { key: "short_tags", th: "สั้น + แฮชแท็ก", en: "Short + hashtags",
    desc_th: "ประโยคสั้น ตามด้วยแฮชแท็กชุดใหญ่ เหมาะ Instagram",
    desc_en: "A short line followed by a big hashtag set — good for Instagram",
    example: "ใบเล็ก ใช้ได้ทุกวัน #กระเป๋าหนังแท้ …",
    prompt: "สไตล์สั้น + แฮชแท็ก: 1-3 บรรทัดสั้น อ่านง่าย มีอีโมจิได้เล็กน้อย · แฮชแท็กส่งแยกใน hashtags (ไม่ต้องใส่ในแคปชั่น)" },
  { key: "hook", th: "ฮุกบรรทัดแรก", en: "Hook first line",
    desc_th: "บรรทัดแรกต้องหยุดนิ้ว (คำถาม/ตัวเลข/ข้อห้าม) แล้วค่อยเล่า เหมาะ TikTok/Reels",
    desc_en: "The first line must stop the scroll (question, number, warning), then explain — good for TikTok/Reels",
    example: "อย่าซื้อกระเป๋าสตางค์ ถ้ายังไม่รู้ 3 ข้อนี้",
    prompt: "สไตล์ฮุกบรรทัดแรก: บรรทัดแรกสั้นไม่เกิน 60 ตัวอักษร ต้องทำให้คนหยุดดู (คำถาม ตัวเลข หรือข้อห้าม) แล้วค่อยอธิบาย 1-3 บรรทัด" },
  { key: "features", th: "ลิสต์จุดเด่น", en: "Feature list",
    desc_th: "หัวข้อเป็นข้อ ๆ วัสดุ/ขนาด/การใช้งาน อ่านเร็ว",
    desc_en: "Bullet points for material, size and use — quick to read",
    example: "✓ หนังวัวแท้ ✓ 11×9 ซม. ✓ 8 ช่องการ์ด",
    prompt: "สไตล์ลิสต์จุดเด่น: ประโยคนำ 1 บรรทัด แล้วเป็นข้อ ๆ 3-6 ข้อ (ขึ้นต้นด้วย ✓ หรือ •) ใช้เฉพาะข้อมูลสินค้าที่ให้มาจริง" },
  { key: "promo", th: "โปรโมชัน/ด่วน", en: "Promo / urgent",
    desc_th: "เน้นราคา/ส่วนลด/เวลาจำกัด ใช้ตอนแคมเปญ",
    desc_en: "Focus on price, discount and limited time — for campaigns",
    example: "12.12 ลดเหลือ 990 ถึงเที่ยงคืนนี้เท่านั้น",
    prompt: "สไตล์โปรโมชัน: เน้นราคา/ส่วนลด/ช่วงเวลาที่ให้มา สร้างความรู้สึกต้องรีบ · ถ้าไม่มีข้อมูลราคาหรือโปร ห้ามแต่งตัวเลขเอง" },
  { key: "question", th: "ชวนคอมเมนต์", en: "Ask for comments",
    desc_th: "ปิดด้วยคำถามให้คนตอบ เพิ่มการมองเห็น",
    desc_en: "End with a question people want to answer, for more reach",
    example: "ชอบสีไหนมากกว่ากัน น้ำตาลหรือดำ?",
    prompt: "สไตล์ชวนคอมเมนต์: เล่าสั้น ๆ 1-3 บรรทัด แล้วปิดด้วยคำถามที่ตอบง่าย (เลือก A/B, ประสบการณ์ตัวเอง)" },
  { key: "review", th: "รีวิว/บอกต่อ", en: "Review style",
    desc_th: "เขียนเหมือนลูกค้าเล่าประสบการณ์ ดูจริงใจ",
    desc_en: "Written like a customer sharing their experience — feels genuine",
    example: "ใช้มา 3 เดือน หนังนิ่มขึ้นเรื่อย ๆ",
    prompt: "สไตล์รีวิว: เขียนเหมือนคนใช้จริงเล่าให้เพื่อนฟัง เป็นกันเอง · ห้ามอ้างว่าเป็นรีวิวของลูกค้าจริงหรือแต่งตัวเลขยอดขาย" },
];

/** สไตล์เริ่มต้นต่อแพลตฟอร์ม (เจ้าของเลือก: FB = Product Link · IG = สั้น+แฮชแท็ก · TikTok = ฮุก) */
export const DEFAULT_STYLE: Record<string, string> = { facebook: "product_link", instagram: "short_tags", tiktok: "hook", tiktok_shop: "hook", x: "short", threads: "short", line_oa: "promo", pinterest: "features", youtube: "story", lemon8: "review" };
export const styleFor = (platform: string, s: DraftSettings): string => s.styles[platform] || DEFAULT_STYLE[platform] || "short";

export type DraftSource = "brief" | "product" | "images" | "brand" | "best" | "trends";
export const DRAFT_SOURCES: { key: DraftSource; th: string; en: string; hint_th: string; hint_en: string }[] = [
  { key: "brief", th: "brief / โน้ตในแผน", en: "Plan brief / notes", hint_th: "เป้าหมาย · brief · โน้ตของโพสต์", hint_en: "Goal, brief and post notes" },
  { key: "product", th: "ข้อมูลสินค้า", en: "Product data", hint_th: "ราคา · ขนาด · วัสดุ · สี", hint_en: "Price, size, material, colour" },
  { key: "images", th: "รูปในโพสต์", en: "Post photos", hint_th: "อ่านรูปได้สูงสุด 7 ใบ (มีค่าใช้จ่ายมากสุด)", hint_en: "Up to 7 photos (the costliest part)" },
  { key: "brand", th: "การ์ดแบรนด์ / โทน", en: "Brand card / tone", hint_th: "จุดขาย · ลูกค้า · โทน · ห้ามพูด", hint_en: "USPs, customers, tone, don'ts" },
  { key: "best", th: "แคปชั่นดีที่สุดของแบรนด์", en: "Brand's best captions", hint_th: "ที่กดดาวไว้ + ที่ทีมเขียนล่าสุด", hint_en: "Starred ones + the team's latest" },
  { key: "trends", th: "เทรนด์ที่บันทึกไว้", en: "Saved trends", hint_th: "บอร์ดเทรนด์ที่ยังเปิดอยู่", hint_en: "Active trends board" },
];

export type DraftLang = "th" | "en" | "both";
export type ExistingMode = "skip" | "overwrite" | "alternative";
export type HashtagMust = "brand" | "product" | "library" | "trend" | "english";
export const HASHTAG_MUSTS: { key: HashtagMust; th: string; en: string }[] = [
  { key: "brand", th: "แท็กแบรนด์", en: "Brand tag" },
  { key: "product", th: "ประเภทสินค้า", en: "Product type" },
  { key: "library", th: "จากคลังแฮชแท็ก", en: "From hashtag library" },
  { key: "trend", th: "แท็กเทรนด์ที่บันทึกไว้", en: "Saved trend tags" },
  { key: "english", th: "แท็กภาษาอังกฤษ", en: "English tags" },
];
export const DEFAULT_HASHTAG_COUNT: Record<string, number> = { facebook: 3, instagram: 15, tiktok: 5, x: 2, threads: 3, pinterest: 5, youtube: 5, lemon8: 5, line_oa: 0 };

/** ตั้งละเอียดต่อแพลตฟอร์ม (เจ้าของเลือก 2026-12-15) — ไม่ตั้ง = ตามค่ารวม/แพลตฟอร์ม */
export type DraftLength = "xs" | "s" | "m" | "l";
export type DraftEmoji = "none" | "few" | "many";
export type DraftInclude = "price" | "link" | "color" | "size";
export type PlatformTune = { length?: DraftLength; lang?: DraftLang; emoji?: DraftEmoji; include?: DraftInclude[] };
export const LENGTH_OPTS: { key: DraftLength; th: string; en: string; ai: string }[] = [
  { key: "xs", th: "สั้นมาก", en: "Very short", ai: "สั้นมาก 1–2 บรรทัด" },
  { key: "s", th: "สั้น", en: "Short", ai: "สั้น 2–4 บรรทัด" },
  { key: "m", th: "กลาง", en: "Medium", ai: "ยาวปานกลาง 4–7 บรรทัด" },
  { key: "l", th: "ยาว", en: "Long", ai: "ยาว เล่ารายละเอียดได้ 8 บรรทัดขึ้นไป" },
];
export const EMOJI_OPTS: { key: DraftEmoji; th: string; en: string; ai: string }[] = [
  { key: "none", th: "ไม่ใส่", en: "None", ai: "ห้ามใส่อีโมจิ" },
  { key: "few", th: "น้อย", en: "A few", ai: "ใส่อีโมจิไม่เกิน 3 ตัว" },
  { key: "many", th: "มาก", en: "Many", ai: "ใส่อีโมจิได้เยอะ ให้ดูสนุก" },
];
export const INCLUDE_OPTS: { key: DraftInclude; th: string; en: string; ai: string }[] = [
  { key: "price", th: "ราคา", en: "Price", ai: "ราคา" },
  { key: "link", th: "ลิงก์ร้าน", en: "Shop link", ai: "ชวนกดลิงก์ร้าน" },
  { key: "color", th: "สี", en: "Colours", ai: "สีที่มี" },
  { key: "size", th: "ไซซ์/ขนาด", en: "Size", ai: "ขนาด" },
];

/** ความจำ AI (ชอบ/ไม่ชอบ) ต่อแบรนด์ — เก็บ ui_config caption_ai_memory { [brand_id]: AiMemory[] } · AI อ่านทุกครั้งที่ร่าง */
export const AI_MEMORY_KEY = "caption_ai_memory";
export const AI_MEMORY_PER_BRAND = 60;
export type AiMemory = { id: string; kind: "like" | "dislike"; text: string; platform: string | null; at: string; by?: string | null };
export function normalizeMemory(raw: unknown): AiMemory | null {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const text = str(o.text, 300); if (!text) return null;
  const platform = str(o.platform, 30);
  return { id: /^[a-z0-9_-]{4,40}$/i.test(str(o.id, 40)) ? str(o.id, 40) : `m_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    kind: o.kind === "dislike" ? "dislike" : "like", text, platform: isKey(platform) ? platform : null, at: str(o.at, 40) || new Date().toISOString(), by: str(o.by, 120) || null };
}
/** บรรทัดสำหรับใส่ในคำสั่ง AI (ของแพลตฟอร์มนี้ + ทุกแพลตฟอร์ม) */
export function memoryLines(list: AiMemory[], platform: string): string {
  const mine = list.filter((m) => !m.platform || m.platform === platform).slice(0, 20);
  const likes = mine.filter((m) => m.kind === "like").map((m) => `- ${m.text}`);
  const bad = mine.filter((m) => m.kind === "dislike").map((m) => `- ${m.text}`);
  return [likes.length ? `ทีมชอบแบบนี้ (ทำตาม):\n${likes.join("\n")}` : "", bad.length ? `ทีมไม่ชอบแบบนี้ (ห้ามทำ):\n${bad.join("\n")}` : ""].filter(Boolean).join("\n");
}

export type DraftSettings = {
  styles: Record<string, string>;          // platform → style key
  extra: Record<string, string>;           // platform → คำสั่งเพิ่ม (ไม่บังคับ)
  template: string | null;                 // key ของแม่แบบแคปชั่น (null = ไม่ใช้)
  sources: DraftSource[];
  lang: DraftLang;
  existing: ExistingMode;
  hashtags: { must: HashtagMust[]; required: string; counts: Record<string, number> };
  custom_styles: StylePreset[];            // สไตล์ที่แบรนด์เพิ่มเอง (key ขึ้นต้น c_)
  per: Record<string, PlatformTune>;       // ตั้งละเอียดต่อแพลตฟอร์ม: ความยาว · ภาษา · อีโมจิ · ใส่อะไรบ้าง
  variants: 1 | 3;                         // ปุ่มใหญ่: เขียน 1 แบบใส่เลย / 3 แบบให้เลือก (เดิมปุ่ม "AI เขียนหลายแบบ")
};

export const DEFAULT_DRAFT_SETTINGS: DraftSettings = {
  styles: {}, extra: {}, template: null,
  sources: ["brief", "product", "images", "brand"],
  lang: "th", existing: "skip",
  hashtags: { must: ["brand", "product", "library"], required: "", counts: {} },
  custom_styles: [], per: {}, variants: 1,
};

const str = (v: unknown, max = 400) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isKey = (k: string) => /^[a-z0-9_]{1,40}$/.test(k);

/** ทำความสะอาดค่าที่อ่านจาก DB / ส่งมาจากหน้าจอ — ค่าผิด = ใช้ค่าเริ่ม */
export function normalizeDraftSettings(raw: unknown): DraftSettings {
  const o = (raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {}) as Record<string, unknown>;
  const map = (v: unknown, max: number) => {
    const out: Record<string, string> = {};
    if (v && typeof v === "object" && !Array.isArray(v)) for (const [k, x] of Object.entries(v as Record<string, unknown>)) { const s = str(x, max); if (isKey(k) && s) out[k] = s; }
    return out;
  };
  const sources = Array.isArray(o.sources) ? (o.sources as unknown[]).filter((x): x is DraftSource => DRAFT_SOURCES.some((d) => d.key === x)) : DEFAULT_DRAFT_SETTINGS.sources;
  const h = (o.hashtags && typeof o.hashtags === "object" ? o.hashtags : {}) as Record<string, unknown>;
  const counts: Record<string, number> = {};
  if (h.counts && typeof h.counts === "object") for (const [k, x] of Object.entries(h.counts as Record<string, unknown>)) {
    const n = Number(x); if (isKey(k) && Number.isFinite(n)) counts[k] = Math.max(0, Math.min(30, Math.round(n)));
  }
  const custom: StylePreset[] = [];
  if (Array.isArray(o.custom_styles)) for (const c of o.custom_styles as Record<string, unknown>[]) {
    const th = str(c?.th, 60); const prompt = str(c?.prompt, 800);
    if (!th || !prompt) continue;
    const key = isKey(str(c?.key, 40)) && str(c?.key, 40).startsWith("c_") ? str(c?.key, 40) : `c_${custom.length + 1}`;
    if (custom.some((x) => x.key === key)) continue;
    custom.push({ key, th, en: str(c?.en, 60) || th, desc_th: str(c?.desc_th, 200), desc_en: str(c?.desc_en, 200), example: str(c?.example, 160), prompt, custom: true });
    if (custom.length >= 20) break;
  }
  return {
    styles: map(o.styles, 40), extra: map(o.extra, 400),
    template: str(o.template, 60) || null,
    sources: [...new Set(sources)],
    lang: o.lang === "en" || o.lang === "both" ? o.lang : "th",
    existing: o.existing === "overwrite" || o.existing === "alternative" ? o.existing : "skip",
    hashtags: {
      must: Array.isArray(h.must) ? [...new Set((h.must as unknown[]).filter((x): x is HashtagMust => HASHTAG_MUSTS.some((m) => m.key === x)))] : DEFAULT_DRAFT_SETTINGS.hashtags.must,
      required: str(h.required, 300), counts,
    },
    custom_styles: custom,
    per: (() => {
      const out: Record<string, PlatformTune> = {};
      if (o.per && typeof o.per === "object" && !Array.isArray(o.per)) for (const [k, x] of Object.entries(o.per as Record<string, unknown>)) {
        if (!isKey(k) || !x || typeof x !== "object") continue;
        const v = x as Record<string, unknown>; const tune: PlatformTune = {};
        if (LENGTH_OPTS.some((l) => l.key === v.length)) tune.length = v.length as DraftLength;
        if (v.lang === "th" || v.lang === "en" || v.lang === "both") tune.lang = v.lang;
        if (EMOJI_OPTS.some((l) => l.key === v.emoji)) tune.emoji = v.emoji as DraftEmoji;
        if (Array.isArray(v.include)) tune.include = [...new Set((v.include as unknown[]).filter((i): i is DraftInclude => INCLUDE_OPTS.some((l) => l.key === i)))];
        if (Object.keys(tune).length) out[k] = tune;
      }
      return out;
    })(),
    variants: o.variants === 3 ? 3 : 1,
  };
}

/** สไตล์ทั้งหมดที่เลือกได้ (ของกลาง + ของแบรนด์) */
export const allStyles = (s: DraftSettings): StylePreset[] => [...STYLE_PRESETS, ...s.custom_styles];
export const styleMeta = (key: string, s: DraftSettings): StylePreset => allStyles(s).find((x) => x.key === key) ?? STYLE_PRESETS[2];
export const hashtagCount = (platform: string, s: DraftSettings): number => s.hashtags.counts[platform] ?? DEFAULT_HASHTAG_COUNT[platform] ?? 5;

/** แท็กที่ต้องใส่ทุกครั้ง (พิมพ์คั่นเว้นวรรค/จุลภาค) → ["#a", "#b"] */
export function requiredTags(s: DraftSettings): string[] {
  return [...new Set(s.hashtags.required.split(/[\s,]+/).map((x) => x.trim().replace(/^#*/, "")).filter(Boolean).map((x) => `#${x}`))].slice(0, 15);
}

/** รวมแฮชแท็กเดิม + ใหม่ (ตัดซ้ำไม่สนตัวพิมพ์) แล้วตัดให้ไม่เกิน max (แท็กบังคับอยู่หน้าเสมอ) */
export function mergeHashtags(required: string[], tags: string[], max: number | null): string[] {
  const seen = new Set<string>(); const out: string[] = [];
  for (const t of [...required, ...tags]) {
    const v = t.trim(); if (!v) continue;
    const tag = v.startsWith("#") ? v : `#${v}`;
    const k = tag.toLowerCase(); if (seen.has(k)) continue;
    seen.add(k); out.push(tag);
  }
  return max != null ? out.slice(0, Math.max(max, required.length)) : out;
}

// ── ป้ายเตือน ────────────────────────────────────────────────────────────────────

export type FactKey = "price" | "size" | "material" | "color";
export const FACT_LABEL: Record<FactKey, { th: string; en: string }> = {
  price: { th: "ราคา", en: "price" }, size: { th: "ขนาด", en: "size" }, material: { th: "วัสดุ", en: "material" }, color: { th: "สี", en: "colour" },
};
export type ProductFacts = { parent_id: string | null; parent_code: string | null; price: number | null; size: string | null; material: string | null; colors: string[] };

export type CaptionIssueInput = {
  platforms: string[];                       // แพลตฟอร์มที่ติ๊ก "ลงที่:"
  styles?: Record<string, string>;           // สไตล์ต่อแพลตฟอร์ม (ไม่ส่ง = ค่าเริ่ม)
  expectedShops: string[];                   // ร้านที่แบรนด์เปิดอยู่ (shopee/lazada/tiktok/line_shopping)
  links: { platform: string; url?: string | null; off?: boolean }[];   // product_links ของโพสต์
  shopLinks: { platform: string; url: string | null }[];               // ลิงก์ที่หาได้จากร้านจริง / Parent
  facts: ProductFacts | null;                // null = โพสต์ไม่ได้ผูกสินค้า (ไม่เตือนข้อมูลสินค้า)
};
export type CaptionIssues = { missingLinks: string[]; missingFacts: FactKey[]; linkPlatforms: string[] };

/** แพลตฟอร์มที่ใช้สไตล์ Product Link (ต้องมีลิงก์ร้าน) */
export function productLinkPlatforms(platforms: string[], styles?: Record<string, string>): string[] {
  return platforms.filter((p) => (styles?.[p] || DEFAULT_STYLE[p]) === "product_link");
}

/** ลิงก์ร้านหาย (แดง) + ข้อมูลสินค้าไม่ครบ (เหลือง) — pure ใช้ได้ทั้งลิ้นชักและปฏิทิน */
export function captionIssues(i: CaptionIssueInput): CaptionIssues {
  const linkPlatforms = productLinkPlatforms(i.platforms, i.styles);
  let missingLinks: string[] = [];
  if (linkPlatforms.length && i.facts) {
    missingLinks = i.expectedShops.filter((shop) => {
      const e = i.links.find((l) => l.platform === shop);
      if (e?.off) return false;                                          // ตัดร้านนั้นออกแล้ว
      if ((e?.url ?? "").trim()) return false;
      return !i.shopLinks.some((s) => s.platform === shop && (s.url ?? "").trim());
    });
  }
  const missingFacts: FactKey[] = [];
  if (i.facts) {
    if (i.facts.price == null) missingFacts.push("price");
    if (!i.facts.size) missingFacts.push("size");
    if (!i.facts.material) missingFacts.push("material");
    if (!i.facts.colors.length) missingFacts.push("color");
  }
  return { missingLinks, missingFacts, linkPlatforms };
}

/** จุดแดงบนการ์ดปฏิทิน — มีอะไรขาดไหม (ลิงก์ร้านหาย หรือข้อมูลสินค้าไม่ครบ) */
export const hasCaptionIssue = (x: CaptionIssues | null | undefined): boolean => !!x && (x.missingLinks.length > 0 || x.missingFacts.length > 0);

/** ข้อความสั้นสำหรับ title ของจุดแดง */
export function captionIssueText(x: CaptionIssues, en = false): string {
  const shop: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE SHOPPING", website: en ? "Website" : "เว็บไซต์" };
  return [
    x.missingLinks.length ? (en ? `Missing shop links: ${x.missingLinks.map((s) => shop[s] ?? s).join(", ")}` : `ขาดลิงก์ร้าน: ${x.missingLinks.map((s) => shop[s] ?? s).join(", ")}`) : "",
    x.missingFacts.length ? (en ? `Missing product ${x.missingFacts.map((f) => FACT_LABEL[f].en).join(", ")}` : `ข้อมูลสินค้าไม่ครบ: ${x.missingFacts.map((f) => FACT_LABEL[f].th).join(", ")}`) : "",
  ].filter(Boolean).join(" · ");
}

// ── ผลลัพธ์ AI ─────────────────────────────────────────────────────────────────

export type DraftResult = { platform: string; caption: string; hashtags: string[]; skipped?: "has_caption" | "caption_off"; alternative?: boolean; shortened?: boolean };
export type BestCaption = { content_id: string; platform: string; text: string; at: string; by?: string | null };
