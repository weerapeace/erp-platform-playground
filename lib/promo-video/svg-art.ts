/**
 * แท็บ "สร้าง" ของสตูดิโอวิดีโอโปรโมท — ส่วน pure (เจ้าของเลือก 2026-12-16 · Claude วาด + Gemini/ChatGPT + แยกชิ้น · ข้อเสนอ 1-6)
 *
 *   Claude วาด   = Claude เขียนภาพเส้น (SVG) 1–4 แบบ → ล้างโค้ด (sanitizeSvg) → เบราว์เซอร์แปลงเป็น PNG พื้นใส → เข้าคลัง + ลงฉาก
 *                  ศูนย์ AI: "ai.promo_svg_art" (สวย · Opus) / "ai.promo_svg_art_cheap" (ประหยัด · Haiku) · จ่ายจากเครดิต Claude
 *                  แก้แบบที่เลือกด้วยคำพูดได้ (edit) · Claude เสนอ "ท่าขยับวน" (loop) ให้แต่ละแบบ = ภาพขยับได้ในวิดีโอ (ข้อเสนอ 5)
 *   Gemini/ChatGPT = prompt คัดลอกอย่างเดียว (copy.promo_* · lib/promo-video/create-prompts) → ผู้ใช้วางรูปกลับ
 *   แยกชิ้น      = lib/promo-video/split-image (ใช้ตัวหาชิ้นกลาง lib/vector-split)
 * หน้าจอ app/marketing/promo-video/create-tab.tsx · API /api/promo-video/svg-art · เทสต์ lib/__tests__/promo-video-svg-art.test.ts
 */
import { EL_LOOPS, type ElLoop } from "@/lib/promo-video/elements";

export const SVG_ART_KEY = "ai.promo_svg_art";
export const SVG_ART_CHEAP_KEY = "ai.promo_svg_art_cheap";
export type SvgArtQuality = "best" | "cheap";
export const svgArtKey = (q: SvgArtQuality) => (q === "cheap" ? SVG_ART_CHEAP_KEY : SVG_ART_KEY);
/** รุ่นตั้งต้นในโค้ด (ผู้ดูแลเปลี่ยนได้ที่ศูนย์ AI) */
export const svgArtModel = (q: SvgArtQuality) => (q === "cheap" ? "claude-haiku-5-5" : "claude-opus-5-5");

export const SVG_ART_KINDS = [
  { key: "price", th: "ป้ายราคา", en: "Price tag", hint: "price / discount badge or tag with bold readable text" },
  { key: "sticker", th: "สติกเกอร์", en: "Sticker", hint: "flat sticker illustration with a thick white outline" },
  { key: "text", th: "ตัวหนังสือแต่ง", en: "Text art", hint: "decorated display lettering (outline, layered shadow, fill) — the words are the main subject" },
  { key: "frame", th: "กรอบ/ริบบิ้น", en: "Frame / ribbon", hint: "ribbon banner, label frame or decorative border with empty space or short text" },
  { key: "pattern", th: "ลายพื้นหลัง", en: "Background pattern", hint: "decorative background / backdrop for a tall 9:16 phone video — use viewBox 0 0 576 1024 and fill the whole canvas (no transparency), keep the centre calm for the product" },
] as const;
export type SvgArtKind = (typeof SVG_ART_KINDS)[number]["key"];
export const isSvgArtKind = (v: unknown): v is SvgArtKind => SVG_ART_KINDS.some((k) => k.key === v);

export const SVG_MAX_CHARS = 40_000;
export const SVG_ART_MAX_N = 4;
export type SvgArtVariant = { name: string; svg: string; loop: ElLoop };
export type SvgArtRequest = {
  request: string; kind: SvgArtKind; n: number;
  colors?: string[]; brandName?: string | null; brandProfile?: string | null;
  /** แก้แบบเดิม: โค้ดเดิม + คำสั่งแก้ → ได้ n แบบที่แก้แล้ว */
  edit?: { svg: string; instruction: string } | null;
  /** ขอท่าขยับวน (ข้อเสนอ 5) */
  animated?: boolean;
};

/* ───────── ล้างโค้ด SVG (ฝั่งเซิร์ฟเวอร์ + หน้าจอ · ไม่ใช้ DOM) ───────── */
const ALLOWED_TAGS = new Set([
  "svg", "g", "defs", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "textpath",
  "lineargradient", "radialgradient", "stop", "clippath", "mask", "pattern", "use", "symbol", "title", "desc",
  "filter", "fegaussianblur", "feoffset", "feflood", "fecomposite", "femerge", "femergenode", "fedropshadow", "feblend", "fecolormatrix", "femorphology",
]);
/**
 * คืนโค้ด SVG ที่ปลอดภัย หรือ null (ไม่ใช่ SVG / ยาวเกิน)
 * ตัด: สคริปต์ · foreignObject · style · รูป/ลิงก์ภายนอก · on…= · url(...) ที่ไม่ชี้ #id ภายในไฟล์ · แท็กนอกรายการ · ท่าขยับ SMIL (แปลงเป็น PNG อยู่แล้ว)
 * ใส่ xmlns + width/height ให้เสมอ (Firefox วาด SVG ลงผ้าใบไม่ได้ถ้าไม่มีขนาด)
 */
export function sanitizeSvg(raw: unknown, px = 1024): string | null {
  if (typeof raw !== "string") return null;
  let s = raw.replace(/<!--[\s\S]*?-->/g, "").replace(/<\?xml[\s\S]*?\?>/gi, "").replace(/<!DOCTYPE[\s\S]*?>/gi, "").replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, "");
  const a = s.search(/<svg[\s>]/i), b = s.toLowerCase().lastIndexOf("</svg>");
  if (a < 0 || b < a) return null;
  s = s.slice(a, b + 6);
  if (s.length > SVG_MAX_CHARS) return null;
  // ก้อนที่ต้องทิ้งทั้งเนื้อใน
  s = s.replace(/<(script|style|foreignObject|iframe|object|embed|audio|video|image|a|animate\w*|set)\b[\s\S]*?<\/\1\s*>/gi, "");
  // แท็ก: เก็บเฉพาะที่อยู่ในรายการ · แอตทริบิวต์อันตรายตัดทิ้ง
  s = s.replace(/<\/?([a-zA-Z][\w:-]*)([^>]*)>/g, (m, name: string, attrs: string) => {
    const n = name.toLowerCase();
    if (!ALLOWED_TAGS.has(n)) return "";
    if (m.startsWith("</")) return `</${name}>`;
    const selfClose = /\/\s*$/.test(attrs);
    const kept: string[] = [];
    for (const am of attrs.matchAll(/([a-zA-Z_:][\w:.-]*)\s*=\s*("[^"]*"|'[^']*')/g)) {
      const an = am[1].toLowerCase();
      const v = am[2].slice(1, -1);
      if (an.startsWith("on") || an === "style" && /url\(|expression|javascript:|@import/i.test(v)) continue;
      if ((an === "href" || an === "xlink:href") && !v.startsWith("#")) continue;
      if (/javascript:|data:|vbscript:/i.test(v)) continue;
      if (/url\(/i.test(v) && !/^\s*url\(\s*['"]?#[\w-]+['"]?\s*\)\s*$/i.test(v)) continue;
      if (n === "svg" && (an === "width" || an === "height" || an === "xmlns" || an === "xmlns:xlink")) continue;
      kept.push(`${am[1]}="${v.replace(/"/g, "&quot;")}"`);
    }
    if (n === "svg") {
      const vb = /viewBox="\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/i.exec(kept.join(" "));
      const vw = vb ? Number(vb[1]) : 0, vh = vb ? Number(vb[2]) : 0;
      if (!vb) kept.push(`viewBox="0 0 ${px} ${px}"`);
      const ratio = vw > 0 && vh > 0 ? vh / vw : 1;
      kept.unshift(`xmlns="http://www.w3.org/2000/svg"`, `width="${px}"`, `height="${Math.max(1, Math.round(px * ratio))}"`);
    }
    return `<${name}${kept.length ? " " + kept.join(" ") : ""}${selfClose ? " /" : ""}>`;
  });
  // เหลือ <svg> จริงไหม + มีของให้เห็น
  if (!/^<svg\s/i.test(s) || !/<(path|rect|circle|ellipse|polygon|polyline|line|text|use)\b/i.test(s)) return null;
  return s;
}

/* ───────── prompt ให้ Claude ───────── */
const cleanColors = (c: unknown): string[] => (Array.isArray(c) ? c : []).filter((x): x is string => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x)).slice(0, 6);

export const SVG_ART_SYSTEM = [
  "You are a senior flat-vector illustrator who designs eye-catching graphics for short promotional product videos (TikTok / Reels) for an online shop in Thailand.",
  "You draw by writing clean, valid SVG code. Rules for every SVG:",
  "- Root <svg> with a viewBox (square 0 0 512 512 unless the kind needs another shape, e.g. a wide banner 0 0 768 384 or a tall background 0 0 576 1024). No width/height needed.",
  "- Transparent background (do NOT draw a full-canvas background rect), except the 'background pattern' kind, which must fill the whole canvas.",
  "- Only basic shapes, paths, groups, gradients, clipPath and text. NO <image>, <foreignObject>, <style>, <script>, scripts, external links, CSS classes or animation tags.",
  "- Bold, high-contrast, readable at small size on a phone. Thick outlines, solid fills, at most one subtle gradient per element.",
  "- Text: keep it short. Thai text is fine — use font-family=\"Kanit, Prompt, sans-serif\" and font-weight=\"700\". Centre text with text-anchor=\"middle\". Make sure text fits inside its shape.",
  "- Each variant must look clearly different (shape, composition, accent), not just a colour swap.",
  "- Keep each SVG under 8000 characters.",
].join("\n");

export function svgArtUserText(r: SvgArtRequest): string {
  const kind = SVG_ART_KINDS.find((k) => k.key === r.kind) ?? SVG_ART_KINDS[0];
  const colors = cleanColors(r.colors);
  const n = Math.max(1, Math.min(SVG_ART_MAX_N, Math.round(r.n) || 1));
  const loops = EL_LOOPS.filter((l) => l !== "none").join(", ");
  const lines = [
    r.brandProfile ? `Brand profile (match its tone):\n${r.brandProfile}` : r.brandName ? `Brand: ${r.brandName}` : "",
    colors.length ? `Use these brand colours as the main palette (plus white/black if needed): ${colors.join(", ")}` : "No brand colours given — choose a lively, harmonious palette.",
    `Kind of graphic: ${kind.hint}.`,
  ];
  if (r.edit) {
    lines.push("", `Here is the current design (SVG):\n${r.edit.svg.slice(0, SVG_MAX_CHARS)}`, "", `Change it like this: ${r.edit.instruction}`,
      `Return ${n} edited variant(s). Keep everything the user did not ask to change.`);
  } else {
    lines.push("", `What the user wants: ${r.request}`, `Return ${n} different variant(s).`);
  }
  lines.push(
    r.animated
      ? `For each variant also pick the idle motion that suits it best for the video, one of: ${loops}. ("blink" = twinkle on and off, "swing" = pendulum, "float" = gentle up-down.)`
      : `Set "loop" to "none" for every variant.`,
    "",
    'Reply JSON: {"variants":[{"name":"short Thai name (≤ 30 chars)","svg":"<svg ...>...</svg>","loop":"none"}]}',
  );
  return lines.filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
}

/** อ่านคำตอบ Claude → แบบที่ใช้ได้ (ล้างโค้ดแล้ว) · แบบที่โค้ดพัง/อันตราย = ทิ้ง */
export function cleanSvgArtReply(o: Record<string, unknown>, n: number): SvgArtVariant[] {
  const arr = Array.isArray(o.variants) ? o.variants : [];
  const out: SvgArtVariant[] = [];
  for (const x of arr) {
    if (out.length >= Math.min(SVG_ART_MAX_N, Math.max(1, n))) break;
    const r = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const svg = sanitizeSvg(r.svg);
    if (!svg) continue;
    const loop = (EL_LOOPS as readonly string[]).includes(String(r.loop)) ? (r.loop as ElLoop) : "none";
    out.push({ name: (typeof r.name === "string" ? r.name.trim() : "").slice(0, 40) || `แบบ ${out.length + 1}`, svg, loop });
  }
  return out;
}
