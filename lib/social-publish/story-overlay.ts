// ============================================================
// 📲 ข้อความ + ลิงก์บนภาพ Story (สเปกโพสต์ทุกแพลตฟอร์ม รอบ 2 · เจ้าของเลือกแบบ A "แถบขาวล่าง" 2026-12-07)
//  ทำไม: API ของ Meta ใส่ "สติกเกอร์ลิงก์" ใน Story ไม่ได้ → วางข้อความ + ลิงก์สั้นลงบนภาพแทน แล้วโพสต์อัตโนมัติ
//  pure (เว็บ + เซิร์ฟเวอร์) — ตัววาดจริง = /api/post-image (&ot=&ol=&oy=) · ฟอนต์ไทย = story-font-server
//  ตั้งค่าต่อคอนเทนต์ = erp_creative_content.story_settings (StorySettings)
// ============================================================

/** สติกเกอร์จากคลังกลางบนภาพ Story: x/y = กึ่งกลาง (0–1 ของภาพ) · w = ความกว้างเทียบภาพ · r = หมุน (องศา) */
export type StorySticker = { key: string; x: number; y: number; w: number; r: number };
export const STORY_MAX_STICKERS = 8;
export type StoryOverlay = { text: string; link: string; y: number; stickers?: StorySticker[] };   // y = กึ่งกลางกล่อง (0 บนสุด – 1 ล่างสุด)
export type StoryMode = "auto" | "manual";
export type StorySettings = {
  text: string; link_platform: string | null; link_url: string | null; y: number; mode: StoryMode;
  /** รูปที่จะลงตามลำดับ (1–5) · ว่าง = ใช้รูปแรกของโพสต์ */
  keys: string[];
  /** ชิป "Story FB / Story IG" ในแถว ลงที่: ของลิ้นชักโพสต์ (ติ๊กไว้ = โพสต์นี้มี Story · นับเป้า Story + ขึ้นโหมด Story ในปฏิทิน) */
  platforms: StoryPlatform[];
  /** เวลาลง Story (เวลาไทยตามนาฬิกา "YYYY-MM-DDTHH:MM") แยกจากเวลาโพสต์ · null = ยังไม่ตั้ง */
  at: string | null;
  /** สติกเกอร์บนภาพ (ใส่ทุกภาพของ Story นี้ · โหมดระบบลงให้เท่านั้น) */
  stickers?: StorySticker[];
};
export type StoryPlatform = "facebook" | "instagram";
export const STORY_MAX_IMAGES = 5;
export const STORY_TEXT_MAX = 80;
export const STORY_DEFAULT_Y = 0.84;
export const DEFAULT_STORY_SETTINGS: StorySettings = { text: "", link_platform: null, link_url: null, y: STORY_DEFAULT_Y, mode: "auto", keys: [], platforms: [], at: null };

const clampY = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.min(0.92, Math.max(0.08, n)) : STORY_DEFAULT_Y; };
const cleanText = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const cleanLink = (v: unknown) => { const s = cleanText(v, 120); return /^(https?:\/\/)?[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s) ? s : ""; };

// เฉพาะรูปในคลังกลาง / Creative Studio (ตัววาดเปิดได้โดยไม่ล็อกอิน — ห้ามดึงไฟล์โฟลเดอร์อื่นผ่านทางนี้)
const STICKER_KEY = /^(library|library-full|studio-type)\/[\w.\-/]{1,180}\.(png|webp|jpe?g)$/i;
const num = (v: unknown, lo: number, hi: number, def: number) => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? Math.round(Math.min(hi, Math.max(lo, n)) * 1000) / 1000 : def; };
export function sanitizeStickers(v: unknown): StorySticker[] {
  if (!Array.isArray(v)) return [];
  return v.map((x) => (x ?? {}) as Record<string, unknown>)
    .filter((x) => typeof x.key === "string" && STICKER_KEY.test(x.key) && !x.key.includes(".."))
    .slice(0, STORY_MAX_STICKERS)
    .map((x) => ({ key: x.key as string, x: num(x.x, 0, 1, 0.5), y: num(x.y, 0, 1, 0.3), w: num(x.w, 0.05, 1, 0.3), r: num(x.r, -180, 180, 0) }));
}

export function sanitizeStorySettings(raw: unknown): StorySettings {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const keys = Array.isArray(r.keys) ? [...new Set((r.keys as unknown[]).filter((k): k is string => typeof k === "string" && /^[a-zA-Z0-9._/:-]{3,300}$/.test(k)))].slice(0, STORY_MAX_IMAGES) : [];
  const stickers = sanitizeStickers(r.stickers);
  return {
    ...(stickers.length ? { stickers } : {}),
    text: cleanText(r.text, STORY_TEXT_MAX),
    link_platform: typeof r.link_platform === "string" && /^[a-z_]{2,30}$/.test(r.link_platform) ? r.link_platform : null,
    link_url: cleanLink(r.link_url) || null,
    y: clampY(r.y), mode: r.mode === "manual" ? "manual" : "auto", keys,
    platforms: Array.isArray(r.platforms) ? (["facebook", "instagram"] as const).filter((p) => (r.platforms as unknown[]).includes(p)) : [],
    at: typeof r.at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(r.at) ? r.at.slice(0, 16) : null,
  };
}

/** ลิงก์ที่จะแสดงบนภาพ (ตัด https:// ออกให้สั้น) */
export const displayLink = (url: string) => url.replace(/^https?:\/\//i, "").replace(/\/$/, "");

export function overlayOf(s: StorySettings): StoryOverlay | null {
  const link = s.link_url ? displayLink(s.link_url) : "";
  if (!s.text && !link && !s.stickers?.length) return null;
  return { text: s.text, link, y: s.y, ...(s.stickers?.length ? { stickers: s.stickers } : {}) };
}

// ── ส่งผ่าน URL ของตัววาดรูป ──
export function overlayQuery(o: StoryOverlay): string {
  const q = new URLSearchParams();
  if (o.text) q.set("ot", o.text);
  if (o.link) q.set("ol", o.link);
  q.set("oy", String(Math.round(o.y * 1000) / 1000));
  if (o.stickers?.length) q.set("os", o.stickers.map((s) => [s.key, s.x, s.y, s.w, s.r].join("~")).join("|"));
  return q.toString();
}
export function parseOverlayQuery(sp: URLSearchParams): StoryOverlay | null {
  const text = cleanText(sp.get("ot"), STORY_TEXT_MAX);
  const link = cleanText(sp.get("ol"), 120);
  const stickers = sanitizeStickers((sp.get("os") ?? "").split("|").filter(Boolean).map((p) => { const [key, x, y, w, r] = p.split("~"); return { key, x, y, w, r }; }));
  if (!text && !link && !stickers.length) return null;
  return { text, link, y: clampY(sp.get("oy")), ...(stickers.length ? { stickers } : {}) };
}
export function sanitizeOverlay(v: unknown): StoryOverlay | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const text = cleanText(r.text, STORY_TEXT_MAX); const link = cleanText(r.link, 120);
  const stickers = sanitizeStickers(r.stickers);
  return text || link || stickers.length ? { text, link, y: clampY(r.y), ...(stickers.length ? { stickers } : {}) } : null;
}

/** ตัดบรรทัดภาษาไทย (ไม่มีช่องว่างระหว่างคำ) ด้วยตัวแบ่งคำของเบราว์เซอร์/Node · ไม่เกิน maxLines บรรทัด */
export function wrapText(text: string, maxChars: number, maxLines = 3): string[] {
  if (!text) return [];
  const words: string[] = [];
  try {
    const seg = new Intl.Segmenter("th", { granularity: "word" });
    for (const s of seg.segment(text)) words.push(s.segment);
  } catch { words.push(...text.split(/(\s+)/)); }
  const lines: string[] = []; let cur = "";
  for (const w of words) {
    if ((cur + w).length > maxChars && cur.trim()) { lines.push(cur.trim()); cur = w.trimStart(); }
    else cur += w;
    while (cur.length > maxChars) { lines.push(cur.slice(0, maxChars)); cur = cur.slice(maxChars); }
  }
  if (cur.trim()) lines.push(cur.trim());
  if (lines.length > maxLines) { const keep = lines.slice(0, maxLines); keep[maxLines - 1] = `${keep[maxLines - 1].slice(0, Math.max(1, maxChars - 1))}…`; return keep; }
  return lines;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** SVG ของแบบ A (กล่องขาวมุมมน · ข้อความดำ + ลิงก์ฟ้า) ขนาดเท่าภาพ W×H · family = ชื่อฟอนต์ที่โหลดไว้ */
export function overlaySvg(W: number, H: number, o: StoryOverlay, family = "Prompt"): string {
  const pad = Math.round(W * 0.05);
  const boxW = W - pad * 2;
  const fs = Math.round(W * 0.052);           // ~56px ที่กว้าง 1080
  const lfs = Math.round(fs * 0.82);
  const lh = Math.round(fs * 1.45);
  const maxChars = Math.max(10, Math.floor(boxW / (fs * 0.56)));
  const lines = wrapText(o.text, maxChars);
  const inner = Math.round(fs * 0.7);
  const boxH = inner * 2 + lines.length * lh + (o.link ? Math.round(lfs * 1.5) : 0) - (lines.length && !o.link ? Math.round(lh - fs) : 0);
  const top = Math.min(H - pad - boxH, Math.max(pad, Math.round(o.y * H - boxH / 2)));
  let y = top + inner + fs;
  const t = lines.map((l) => { const s = `<text x="${W / 2}" y="${y}" font-family="${family}" font-size="${fs}" font-weight="500" fill="#1f1f1f" text-anchor="middle">${esc(l)}</text>`; y += lh; return s; }).join("");
  const linkY = lines.length ? y - lh + Math.round(lfs * 1.55) : top + inner + lfs;
  const l = o.link ? `<text x="${W / 2}" y="${linkY}" font-family="${family}" font-size="${lfs}" font-weight="500" fill="#185FA5" text-anchor="middle">${esc(o.link)}</text>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect x="${pad}" y="${top}" width="${boxW}" height="${boxH}" rx="${Math.round(fs * 0.45)}" fill="#ffffff" fill-opacity="0.96"/>${t}${l}</svg>`;
}
