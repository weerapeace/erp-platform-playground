/**
 * กฎแคปชั่นต่อแพลตฟอร์ม + ชุดช่องทาง (ของกลาง · pure ใช้ได้ทั้งหน้าจอ / API / test) — เจ้าของขอ 2026-12-06 (สเปก 3 ข้อ 6-10)
 *
 *   CAPTION_PLATFORMS = 6 แพลตฟอร์มที่มีช่องแคปชั่นในอัลบั้ม (Shopee/Lazada/เว็บ ไม่มี — ข้อความอยู่ในหน้าสินค้า)
 *   กฎ = ค่าเริ่มต้นในโค้ด (DEFAULT_CAPTION_RULES) + ค่าที่เจ้าของแก้เอง (ui_config CAPTION_RULES_KEY) → resolveCaptionRules
 *   captionLimitCheck (lib/caption-template) รับกฎที่ resolve แล้วเป็นตัวที่ 3 → ตัวนับตัวอักษร/แฮชแท็กในการ์ดแคปชั่นตามค่าที่ตั้ง
 *   ชุดช่องทาง (presets) = ui_config ALBUM_PRESETS_KEY · ชิปในฟอร์มอัลบั้ม เลือกแล้วติ๊กแพลตฟอร์มให้
 *   ความจำ AI แยกแพลตฟอร์ม = ใส่ป้าย "[Instagram] " หน้าข้อความ (เก็บในความจำแคปชั่นกลาง desc-memory kind=caption)
 * ⚠️ ตัวเลขค่าเริ่มต้นยังไม่ได้ยืนยันกับแพลตฟอร์มล่าสุด — เจ้าของแก้ได้ที่ปุ่มตั้งค่ากฎ
 */

export const CAPTION_PLATFORMS = ["instagram", "tiktok", "facebook", "pinterest", "line_shopping", "x"] as const;
export const isCaptionPlatform = (code: string) => (CAPTION_PLATFORMS as readonly string[]).includes(code);

export type CaptionRule = {
  chars: number | null;      // ตัวอักษรสูงสุด (รวมแฮชแท็ก)
  hashtags: number | null;   // แฮชแท็กสูงสุด
  hook: number | null;       // ตัวอักษรที่เห็นก่อนแอปตัด "ดูเพิ่มเติม" (บรรทัดแรกควรอยู่ในนี้)
  link: string;              // กฎลิงก์
  style: string;             // อีโมจิ / ขึ้นบรรทัด
  tone: string;              // โทนที่เหมาะ
};
export type CaptionRules = Record<string, CaptionRule>;

const R = (chars: number | null, hashtags: number | null, hook: number | null, link: string, style: string, tone: string): CaptionRule => ({ chars, hashtags, hook, link, style, tone });
export const DEFAULT_CAPTION_RULES: CaptionRules = {
  instagram: R(2200, 30, 125, "ลิงก์ในแคปชั่นกดไม่ได้ (ใช้ 'ลิงก์ในไบโอ')", "ขึ้นบรรทัดใหม่ได้ · อีโมจิได้", "ภาพนำ ข้อความสั้น อ่านง่าย"),
  tiktok: R(4000, 5, 70, "ลิงก์กดไม่ได้", "สั้น · อีโมจิได้", "ฮุกในบรรทัดแรก · ระบบไม่โพสต์ให้ ลงเองในแอป"),
  facebook: R(63206, null, 125, "ลิงก์กดได้", "ขึ้นบรรทัดใหม่ได้ · อีโมจิได้", "เล่าเรื่อง เป็นกันเอง · เห็นก่อนกดดูเพิ่ม ≈ 3 บรรทัด"),
  pinterest: R(500, null, 50, "ใส่ลิงก์ปลายทางของพินแยกช่อง", "ไม่ต้องใช้อีโมจิเยอะ", "บอกว่าคืออะไร ใช้ทำอะไร มีคีย์เวิร์ด"),
  line_shopping: R(null, null, null, "ลิงก์กดได้", "ขึ้นบรรทัดใหม่ได้", "บอกราคา/โปรชัด ๆ (ยังไม่มีตัวเลขลิมิตยืนยัน — ตั้งเองได้)"),
  x: R(280, 2, null, "ลิงก์กดได้ (นับ 23 ตัวอักษร)", "สั้นที่สุด", "ประโยคเดียวจบ"),
};

export const CAPTION_RULES_KEY = "caption_platform_rules";

const num = (v: unknown): number | null | undefined => {
  if (v === null || v === "") return null;
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), 100000) : undefined;
};
const txt = (v: unknown): string | undefined => (typeof v === "string" ? v.trim().slice(0, 200) : undefined);

/** ค่าที่เจ้าของแก้ (เก็บเฉพาะช่องที่ต่างจากค่าเริ่มต้นก็ได้) — รูปแบบผิด = ข้าม */
export function normalizeCaptionRules(raw: unknown): Record<string, Partial<CaptionRule>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, Partial<CaptionRule>> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!/^[a-z0-9_-]{1,40}$/i.test(k) || !v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>; const o: Partial<CaptionRule> = {};
    for (const f of ["chars", "hashtags", "hook"] as const) { const n = num(r[f]); if (n !== undefined) o[f] = n; }
    for (const f of ["link", "style", "tone"] as const) { const s = txt(r[f]); if (s !== undefined) o[f] = s; }
    if (Object.keys(o).length) out[k] = o;
  }
  return out;
}

/** กฎที่ใช้จริง = ค่าเริ่มต้น + ค่าที่แก้ */
export function resolveCaptionRules(overrides: Record<string, Partial<CaptionRule>> | null | undefined): CaptionRules {
  const out: CaptionRules = {};
  const keys = new Set([...Object.keys(DEFAULT_CAPTION_RULES), ...Object.keys(overrides ?? {})]);
  for (const k of keys) out[k] = { ...(DEFAULT_CAPTION_RULES[k] ?? R(null, null, null, "", "", "")), ...(overrides?.[k] ?? {}) };
  return out;
}

/** ข้อความกฎสั้น ๆ ใต้ช่องแคปชั่น / ใน prompt */
export function ruleSummary(r: CaptionRule | undefined, en = false): string {
  if (!r) return "";
  return [
    r.chars ? (en ? `max ${r.chars.toLocaleString("en-US")} chars` : `ไม่เกิน ${r.chars.toLocaleString("th-TH")} ตัวอักษร`) : "",
    r.hashtags ? (en ? `max ${r.hashtags} hashtags` : `แฮชแท็กไม่เกิน ${r.hashtags}`) : "",
    r.hook ? (en ? `first ${r.hook} chars show before "more"` : `เห็นก่อนกดดูเพิ่ม ${r.hook} ตัวแรก`) : "",
    r.link, r.style, r.tone,
  ].filter(Boolean).join(" · ");
}

// ── ความจำ AI แยกแพลตฟอร์ม ──
export const platformTag = (label: string) => `[${label}]`;
/** ข้อความความจำนี้ใช้กับแพลตฟอร์มนี้ไหม — ไม่มีป้าย = ใช้ทุกแพลตฟอร์ม */
export function memoryAppliesTo(text: string, label: string): boolean {
  const m = /^\[([^\]]{1,40})\]/.exec(text.trim());
  return !m || m[1].trim().toLowerCase() === label.trim().toLowerCase();
}
export const stripPlatformTag = (text: string) => text.trim().replace(/^\[[^\]]{1,40}\]\s*/, "");

// ── วางคำตอบ ChatGPT ทีเดียว แยกตามหัวข้อแพลตฟอร์ม ──
export type PastedCaption = { caption: string; hashtags: string };
/**
 * แยกข้อความที่วางกลับ เช่น
 *   ## Instagram\nแคปชั่น...\n#a #b\n\n## TikTok\n...
 * หัวข้อ = บรรทัดที่มีแค่ชื่อแพลตฟอร์ม (มี #, **, :, [] ครอบได้) · แฮชแท็ก = บรรทัดท้ายที่เป็นแฮชแท็กล้วน
 */
export function splitPastedCaptions(text: string, platforms: { code: string; label: string }[]): Record<string, PastedCaption> {
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ก-๙]/g, "");
  const alias = (p: { code: string; label: string }) => [norm(p.label), norm(p.code), ...(p.code === "x" ? ["twitter", "xtwitter"] : []), ...(p.code === "line_shopping" ? ["lineshopping", "line"] : [])];
  const find = (line: string) => {
    const head = line.trim().replace(/^[#>*\-\s\d.)]+/, "").replace(/[*_:：\[\]()【】]/g, "").trim();
    if (!head || head.length > 30) return null;
    const n = norm(head);
    return platforms.find((p) => alias(p).includes(n)) ?? null;
  };
  const out: Record<string, PastedCaption> = {};
  let cur: string | null = null; let buf: string[] = [];
  const flush = () => {
    if (!cur) return;
    const lines = buf.join("\n").trim().split("\n");
    const tags: string[] = [];
    while (lines.length && /^\s*(#[^\s#]+\s*)+$/.test(lines[lines.length - 1])) tags.unshift(lines.pop()!.trim());
    const caption = lines.join("\n").replace(/^(แคปชั่น|caption)\s*[:：]\s*/i, "").trim();
    if (caption || tags.length) out[cur] = { caption, hashtags: tags.join(" ") };
  };
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const p = find(line);
    if (p) { flush(); cur = p.code; buf = []; } else if (cur) buf.push(line);
  }
  flush();
  return out;
}

// ── ชุดช่องทาง (ฟอร์มอัลบั้ม) ──
export type AlbumPreset = { id: string; label: string; label_en: string; platforms: string[]; default_for?: "album" | "wish" | null };
export const ALBUM_PRESETS_KEY = "content_album_platform_presets";
export const DEFAULT_ALBUM_PRESETS: AlbumPreset[] = [
  { id: "photo", label: "อัลบั้มรูป", label_en: "Photo album", platforms: ["facebook", "tiktok", "instagram"] },
  { id: "video", label: "อัปโหลดวิดีโอ", label_en: "Video", platforms: ["facebook", "instagram", "pinterest", "tiktok"] },
  { id: "shop", label: "แต่งร้าน", label_en: "Shop decoration", platforms: ["lazada", "facebook", "tiktok"] },
];
export function normalizePresets(raw: unknown): AlbumPreset[] {
  if (!Array.isArray(raw)) return DEFAULT_ALBUM_PRESETS;
  const out: AlbumPreset[] = [];
  for (const v of raw.slice(0, 20)) {
    if (!v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const label = txt(r.label) ?? "";
    if (!label) continue;
    const id = (txt(r.id) || `p${out.length}`).slice(0, 40);
    const platforms = Array.isArray(r.platforms) ? [...new Set(r.platforms.filter((x): x is string => typeof x === "string" && /^[a-z0-9_-]{1,40}$/i.test(x)))] : [];
    out.push({ id, label, label_en: txt(r.label_en) ?? "", platforms, default_for: r.default_for === "album" || r.default_for === "wish" ? r.default_for : null });
  }
  return out;
}
/** ชุดที่ตรงกับแพลตฟอร์มที่ติ๊กอยู่ (ลำดับไม่สำคัญ) · ไม่มี = null (= คัสตอม ถ้ามีติ๊ก) */
export function matchPreset(presets: AlbumPreset[], platforms: string[]): AlbumPreset | null {
  const key = [...platforms].sort().join(",");
  if (!key) return null;
  return presets.find((p) => [...p.platforms].sort().join(",") === key) ?? null;
}

// ── ชื่ออัลบั้มอัตโนมัติ <ParentSKU>-N ──
/** เลขถัดไปจากชื่ออัลบั้มที่มีอยู่ (นับทุกอัลบั้ม รวมที่ปิด/ลบไปแล้ว — เลขไม่ซ้ำ) */
export function nextAlbumName(parentCode: string, existingNames: string[]): string {
  const code = parentCode.trim();
  if (!code) return "";
  const re = new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-(\\d+)\\b`, "i");
  let max = 0;
  for (const n of existingNames) { const m = re.exec(n.trim()); if (m) max = Math.max(max, Number(m[1])); }
  return `${code}-${max + 1}`;
}
