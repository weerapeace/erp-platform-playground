// ============================================================
// ✅ เช็คความพร้อมก่อนโพสต์ (ของกลาง · pure — ใช้ได้ทั้งหน้าเว็บ / API / เทสต์)
//  ข้อมูลเข้า = สิ่งที่ตัวโหลดฝั่งเซิร์ฟเวอร์รวบรวมไว้ (readiness-server.ts) → ผล = รายการ ผ่าน / เตือน / ติด พร้อมที่ไปแก้
//  ใช้ที่: ผู้ช่วย AI (MCP check_post_readiness + ก่อนโพสต์) · กล่องความพร้อมในลิ้นชักโพสต์ · ปุ่มเช็คบนการ์ดปฏิทิน
//  "ติด" (block) = โพสต์อัตโนมัติไม่ได้จนกว่าจะแก้ · "เตือน" (warn) = โพสต์ได้แต่ข้อมูลไม่ครบ (เช่น ไม่มีลิงก์ Lazada)
// ============================================================
import { captionLimitCheck } from "@/lib/caption-template";
import type { CaptionRules } from "@/lib/caption-platform-rules";
import { normalizeMedia } from "./rules";
import type { PostMedia } from "./media";

export type ReadyLevel = "ok" | "warn" | "block";
export type FixTarget = "post" | "product" | "accounts";
export type ReadyItem = {
  key: string;
  level: ReadyLevel;
  th: string; en: string;
  platform?: string;
  /** ไปแก้ที่ไหน — post = ลิ้นชักโพสต์ · product = หน้าสินค้า (Parent SKU) · accounts = หน้าบัญชีแพลตฟอร์ม */
  fix?: FixTarget;
};
export type Readiness = { ok: boolean; blocks: number; warns: number; items: ReadyItem[] };

export type ReadinessProduct = { code: string; name: string; skuCount: number; noPrice: string[]; noColor: string[]; hasImage: boolean };
export type ReadinessInput = {
  /** สินค้าในโพสต์ (ตัวหลักก่อน) — ว่าง = ยังไม่ผูกสินค้า */
  products: ReadinessProduct[];
  /** ลิงก์ร้านของสินค้าตัวหลัก { shopee: url|null, … } — เช็กเฉพาะร้านในรายการ shops */
  shopLinks: Record<string, string | null>;
  /** ร้านที่ต้องมีลิงก์ (ค่าเริ่ม: Shopee · Lazada · TikTok Shop · เว็บ) */
  shops: string[];
  /** แพลตฟอร์มที่จะโพสต์ + ข้อความที่ประกอบแล้ว + สื่อ + รูปแบบ */
  posts: { platform: string; caption: string; media: PostMedia[]; format: string; auto: boolean; connected: boolean | null; connectProblem?: string | null }[];
  rules: CaptionRules;
  labelOf: (platform: string) => string;
};

export const READY_SHOPS_DEFAULT = ["shopee", "lazada", "tiktok", "website"] as const;
const SHOP_TH: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok Shop", website: "เว็บไซต์", line_shopping: "LINE SHOPPING" };
const SHOP_EN: Record<string, string> = { ...SHOP_TH, website: "Website" };
const IG_MAX_IMAGES = 10;

const list = (xs: string[], n = 4) => (xs.length > n ? `${xs.slice(0, n).join(", ")} +${xs.length - n}` : xs.join(", "));

export function checkReadiness(i: ReadinessInput): Readiness {
  const items: ReadyItem[] = [];
  const push = (it: ReadyItem) => items.push(it);

  // 1) สินค้า
  if (!i.products.length) {
    push({ key: "product", level: "warn", th: "ยังไม่ได้ผูกสินค้า — แคปชั่นจะไม่มีราคา/สี/ลิงก์ร้าน", en: "No product linked — caption has no price/colours/shop links", fix: "post" });
  } else {
    const main = i.products[0];
    push({ key: "product", level: "ok", th: `ผูกสินค้าแล้ว ${i.products.map((p) => p.code || p.name).join(", ")}`, en: `Product linked: ${i.products.map((p) => p.code || p.name).join(", ")}` });
    const noPrice = i.products.flatMap((p) => p.noPrice);
    const noColor = i.products.flatMap((p) => p.noColor);
    push(noPrice.length
      ? { key: "price", level: "warn", th: `ยังไม่มีราคา: ${list(noPrice)}`, en: `No price: ${list(noPrice)}`, fix: "product" }
      : { key: "price", level: "ok", th: "ราคาครบ", en: "Prices set" });
    push(noColor.length
      ? { key: "color", level: "warn", th: `ยังไม่มีชื่อสี: ${list(noColor)}`, en: `No colour name: ${list(noColor)}`, fix: "product" }
      : { key: "color", level: "ok", th: `สีครบ ${main.skuCount > 1 ? `${main.skuCount} สี` : ""}`.trim(), en: "Colours set" });
    const noImg = i.products.filter((p) => !p.hasImage).map((p) => p.code || p.name);
    if (noImg.length) push({ key: "product_image", level: "warn", th: `สินค้ายังไม่มีรูป: ${list(noImg)}`, en: `Product has no photo: ${list(noImg)}`, fix: "product" });
    // ลิงก์ร้าน
    const missing = i.shops.filter((s) => !(i.shopLinks[s] ?? "").trim());
    push(missing.length
      ? { key: "shop_links", level: "warn", th: `ยังไม่มีลิงก์ร้าน: ${missing.map((s) => SHOP_TH[s] ?? s).join(", ")}`, en: `Missing shop links: ${missing.map((s) => SHOP_EN[s] ?? s).join(", ")}`, fix: "product" }
      : { key: "shop_links", level: "ok", th: "ลิงก์ร้านครบ", en: "Shop links set" });
  }

  // 2) ต่อแพลตฟอร์ม: แคปชั่น · ความยาว · สื่อ · การเชื่อมต่อ
  for (const p of i.posts) {
    const name = i.labelOf(p.platform) || p.platform;
    const text = (p.caption ?? "").trim();
    if (!text && p.format !== "story") {
      push({ key: `caption:${p.platform}`, level: "block", platform: p.platform, th: `แคปชั่น ${name} ยังว่าง`, en: `${name} caption is empty`, fix: "post" });
    } else if (text) {
      const rule = i.rules[p.platform];
      const lc = captionLimitCheck(p.platform, text, rule ? { chars: rule.chars, hashtags: rule.hashtags } : null);
      if (lc.over > 0) push({ key: `caption_len:${p.platform}`, level: "block", platform: p.platform, th: `แคปชั่น ${name} ยาวเกิน ${lc.over.toLocaleString("th-TH")} ตัวอักษร (สูงสุด ${lc.max?.toLocaleString("th-TH")})`, en: `${name} caption is ${lc.over} characters too long (max ${lc.max})`, fix: "post" });
      else if (lc.hashtagsOver > 0) push({ key: `caption_tags:${p.platform}`, level: "warn", platform: p.platform, th: `แฮชแท็ก ${name} เกิน ${lc.hashtagsOver} อัน (สูงสุด ${lc.maxHashtags})`, en: `${name} has ${lc.hashtagsOver} hashtags too many (max ${lc.maxHashtags})`, fix: "post" });
      else push({ key: `caption:${p.platform}`, level: "ok", platform: p.platform, th: `แคปชั่น ${name} พร้อม (${lc.chars.toLocaleString("th-TH")} ตัวอักษร)`, en: `${name} caption ready (${lc.chars} chars)` });
    }
    const nm = normalizeMedia(p.format, p.media);
    if ("error" in nm) {
      push({ key: `media:${p.platform}`, level: p.auto ? "block" : "warn", platform: p.platform, th: `${name}: ${nm.error}`, en: `${name}: photo/video not ready`, fix: "post" });
    } else {
      const imgs = nm.media.filter((m) => m.type === "image").length;
      const vid = nm.media.some((m) => m.type === "video");
      if (p.platform === "instagram" && imgs > IG_MAX_IMAGES) push({ key: `media_count:${p.platform}`, level: "warn", platform: p.platform, th: `Instagram ลงได้สูงสุด ${IG_MAX_IMAGES} รูป — เลือกไว้ ${imgs} รูป`, en: `Instagram takes up to ${IG_MAX_IMAGES} photos — ${imgs} selected`, fix: "post" });
      else push({ key: `media:${p.platform}`, level: "ok", platform: p.platform, th: `${name}: ${vid ? "วิดีโอ 1 ไฟล์" : `รูป ${imgs} รูป`}${p.platform === "instagram" && !vid ? " · สัดส่วนไม่ผ่าน ระบบเติมขอบให้" : ""}`, en: `${name}: ${vid ? "1 video" : `${imgs} photo(s)`}` });
    }
    if (p.auto && p.connected === false) push({ key: `conn:${p.platform}`, level: "block", platform: p.platform, th: p.connectProblem || `แบรนด์นี้ยังไม่ได้เชื่อมต่อ ${name}`, en: `${name} is not connected for this brand`, fix: "accounts" });
  }

  const blocks = items.filter((x) => x.level === "block").length;
  const warns = items.filter((x) => x.level === "warn").length;
  return { ok: blocks === 0, blocks, warns, items };
}

/** สรุปสั้น 1 บรรทัด */
export function readinessSay(r: Readiness, en = false): string {
  if (r.ok && !r.warns) return en ? "Ready to post." : "พร้อมโพสต์";
  if (r.ok) return en ? `Can post — ${r.warns} thing(s) still missing.` : `โพสต์ได้ — ยังขาด ${r.warns} อย่าง`;
  return en ? `Not ready — ${r.blocks} thing(s) must be fixed first.` : `ยังโพสต์ไม่ได้ — ต้องแก้ ${r.blocks} อย่างก่อน${r.warns ? ` (และยังขาดอีก ${r.warns})` : ""}`;
}
