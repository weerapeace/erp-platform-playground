/**
 * กติกาข้อความต่อร้าน (ของกลาง · pure มีเทสต์) — เพดานความยาว "ชื่อสินค้า" + "ชื่อตัวเลือก/สี" + สัญลักษณ์ที่ร้านไม่รับ
 * เจ้าของเลือก 2026-12-14 (เช็กชื่อแพลตฟอร์ม ข้อ 1-4 · เช็กชื่อสี ข้อ 1-4 · เพดานสี Shopee 20 / Lazada 50 / TikTok 50 / LINE 30)
 *   • เก็บที่ ui_config key PLATFORM_TEXT_RULES_KEY (แก้ในป๊อปตั้งค่า components/platform-text-check · ย้อนกลับได้ · audit ฝั่ง /api/ui-config)
 *   • นับความยาวแบบที่ร้านนับ: Shopee = ตัวที่คนเห็น (สระ/วรรณยุกต์ไทยรวมกับตัวหน้า) · ร้านอื่น = ตามตัวอักษร
 *   • ใช้คู่กับ lib/banned-words (คำต้องห้าม) — ไฟล์นี้ดูแค่ความยาว + สัญลักษณ์
 * ห้ามใช้: ตรวจตอนส่งขึ้นร้านจริง (ตัวส่งแต่ละร้านมีกติกาของ API เอง เช่น lib/shopee-listing-edit) — ไฟล์นี้ไว้เตือนตอนพิมพ์
 */

export const PLATFORM_TEXT_RULES_KEY = "platform_text_rules";

export type ShopTextRule = {
  code: string;
  label: string;
  /** เพดานชื่อสินค้า (0 = ไม่ตรวจ) */
  title: number;
  /** เพดานชื่อตัวเลือก/ชื่อสี (0 = ไม่ตรวจ) */
  option: number;
  /** สัญลักษณ์ที่ร้านไม่รับ (พิมพ์ติดกัน เช่น "★♥<>") */
  symbols: string;
  /** ไม่รับ emoji */
  noEmoji: boolean;
  /** ใช้ชื่อภาษาอังกฤษไหม (เช็กช่อง EN ด้วย) */
  en: boolean;
};

export const DEFAULT_TEXT_RULES: ShopTextRule[] = [
  { code: "shopee", label: "Shopee", title: 120, option: 20, symbols: "★☆♥♡❤✓✔<>", noEmoji: true, en: false },
  // Lazada ค่าตัวเลือก (ชั้นกำหนดเอง) ≤ 20 ตัวอักษร นับทุกตัวรวมวรรณยุกต์ — ตรงกับตัวลงสินค้า lib/lazada-create-plan (เจ้าของสั่ง 2026-12-14 · เดิม 50)
  { code: "lazada", label: "Lazada", title: 255, option: 20, symbols: "<>", noEmoji: true, en: true },
  { code: "tiktok", label: "TikTok", title: 255, option: 50, symbols: "<>", noEmoji: false, en: false },
  { code: "line_shopping", label: "LINE", title: 100, option: 30, symbols: "", noEmoji: false, en: false },
];

const num = (v: unknown, d: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 5000 ? n : d; };

/** ค่าจาก ui_config → กติกาที่ใช้ได้เสมอ (ว่าง/เสีย = ค่าเริ่มต้น) */
export function normalizeTextRules(raw: unknown): ShopTextRule[] {
  const list = (raw && typeof raw === "object" && Array.isArray((raw as { shops?: unknown }).shops)) ? (raw as { shops: unknown[] }).shops : null;
  if (!list) return DEFAULT_TEXT_RULES.map((r) => ({ ...r }));
  const out: ShopTextRule[] = [];
  for (const it of list) {
    if (!it || typeof it !== "object") continue;
    const o = it as Partial<ShopTextRule>;
    const code = String(o.code ?? "").trim().slice(0, 40);
    if (!code || out.some((x) => x.code === code)) continue;
    const def = DEFAULT_TEXT_RULES.find((d) => d.code === code);
    out.push({
      code, label: String(o.label ?? def?.label ?? code).trim().slice(0, 40) || code,
      title: num(o.title, def?.title ?? 0), option: num(o.option, def?.option ?? 0),
      symbols: String(o.symbols ?? def?.symbols ?? "").slice(0, 200),
      noEmoji: typeof o.noEmoji === "boolean" ? o.noEmoji : (def?.noEmoji ?? false),
      en: typeof o.en === "boolean" ? o.en : (def?.en ?? false),
    });
  }
  return out.length ? out : DEFAULT_TEXT_RULES.map((r) => ({ ...r }));
}

/** นับแบบที่ร้านนับ */
export function shopTextLength(code: string, s: string): number {
  if (code === "shopee") {
    try { return [...new Intl.Segmenter("th", { granularity: "grapheme" }).segment(s)].length; } catch { return [...s].length; }
  }
  return [...s].length;
}

const EMOJI_RE = /\p{Extended_Pictographic}/u;

/** ตัดข้อความที่ตำแหน่ง "นับครบเพดาน" ของร้าน → [ส่วนที่พอดี, ส่วนที่ล้น] */
export function splitAtLimit(code: string, s: string, limit: number): [string, string] {
  if (!limit || shopTextLength(code, s) <= limit) return [s, ""];
  let units: string[];
  if (code === "shopee") {
    try { units = [...new Intl.Segmenter("th", { granularity: "grapheme" }).segment(s)].map((x) => x.segment); } catch { units = [...s]; }
  } else units = [...s];
  return [units.slice(0, limit).join(""), units.slice(limit).join("")];
}

export type TextIssue = {
  code: string; label: string;
  /** ความยาวที่ร้านนับ · เพดาน (0 = ไม่ตรวจ) */
  len: number; limit: number;
  over: number;
  /** สัญลักษณ์/emoji ที่ร้านนี้ไม่รับ (ไม่ซ้ำ) */
  bad: string[];
};

/** ตรวจข้อความ 1 ชิ้น กับทุกร้าน · kind = ชื่อสินค้า / ชื่อตัวเลือก · lang = ช่องไทยหรืออังกฤษ (ช่อง EN ตรวจเฉพาะร้านที่ใช้ EN) */
export function checkShopText(text: string, rules: ShopTextRule[], kind: "title" | "option", lang: "th" | "en" = "th"): TextIssue[] {
  const s = String(text ?? "");
  const out: TextIssue[] = [];
  for (const r of rules) {
    if (lang === "en" && !r.en) continue;
    const limit = kind === "title" ? r.title : r.option;
    const len = shopTextLength(r.code, s);
    const bad = new Set<string>();
    for (const ch of [...s]) {
      if (r.symbols && r.symbols.includes(ch)) bad.add(ch);
      else if (r.noEmoji && EMOJI_RE.test(ch)) bad.add(ch);
    }
    out.push({ code: r.code, label: r.label, len, limit, over: limit ? Math.max(0, len - limit) : 0, bad: [...bad] });
  }
  return out;
}

/** ย่อชื่อตัวเลือกให้พอดีทุกร้าน (เจ้าของสั่ง 2026-12-14) — ลองทีละขั้น: เว้นวรรคซ้อน → ช่องว่างชิดวงเล็บ → ตัดวงเล็บ
 *  suffix = ส่วนที่ระบบต่อท้ายเอง (เช่น " (07)" จากรหัส SKU) นับรวมด้วย · คืน { name, fits } (fits = พอดีทุกร้านที่ตรวจ) — ไม่พอดี = ผู้ใช้ต้องย่อเอง */
export function suggestShortOption(name: string, suffix: string, rules: ShopTextRule[], lang: "th" | "en" = "th"): { name: string; fits: boolean } {
  const fits = (n: string) => checkShopText(n + suffix, rules, "option", lang).every((i) => i.over === 0);
  const steps: ((s: string) => string)[] = [
    (s) => s.replace(/\s{2,}/g, " ").trim(),
    (s) => s.replace(/\s*\(\s*/g, "(").replace(/\s*\)/g, ")").trim(),
    (s) => s.replace(/\(([^()]*)\)/g, "$1").replace(/\s+/g, "").trim(),
  ];
  let cur = name.trim();
  if (fits(cur)) return { name: cur, fits: true };
  for (const f of steps) { cur = f(cur); if (fits(cur)) return { name: cur, fits: true }; }
  return { name: cur, fits: false };
}

/** เพดานต่ำสุดที่ล้น (ไว้ระบายสีส่วนที่ล้น) — null = ไม่ล้นร้านไหน */
export function tightestOver(issues: TextIssue[]): TextIssue | null {
  const over = issues.filter((i) => i.over > 0).sort((a, b) => a.limit - b.limit);
  return over[0] ?? null;
}
