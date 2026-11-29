/**
 * 🔗 ลิงก์สินค้าในแคปชั่น (ตัวแปร {link} + {link_shopee} …) — ของกลาง pure (มีเทสต์) · เจ้าของสั่ง 2026-11-29
 *   ลิงก์ร้านที่สินค้าลงขายอยู่ (lib/product-shop-links → ชิปร้าน) เติมให้เองทุกร้าน · ลิงก์ที่พิมพ์เองในกล่อง "ลิงก์สินค้า" ใช้ก่อน
 *   เปิด/ปิดรายร้าน: ต่อโพสต์ (product_links แถว { platform, off:true } / { platform, on:true }) ทับ ค่าเริ่มของแม่แบบ (CAPTION_TPL_LINKS_KEY)
 *   บรรทัด: "Shopee: ลิงก์" · เว็บไซต์ = ลิงก์อย่างเดียว · ร้านที่ไม่ได้ลงขาย = ข้ามเอง · ย่อลิงก์ = สวิตช์เดิมใน drawer (lib/short-links)
 */

/** ลำดับร้านในแคปชั่น */
export const LINK_ORDER = ["shopee", "lazada", "tiktok", "line_shopping", "website"] as const;
export const LINK_LABEL: Record<string, string> = { shopee: "Shopee", lazada: "Lazada", tiktok: "TikTok", line_shopping: "LINE SHOPPING", website: "Website" };
/** ตัวแปรรายร้านในแม่แบบ */
export const LINK_VAR: Record<string, string> = { shopee: "link_shopee", lazada: "link_lazada", tiktok: "link_tiktok", line_shopping: "link_line", website: "link_website" };
/** ค่าเริ่มของแม่แบบ (ui_config): { [brand_id | "*"]: { [templateKey]: platform[] } } · ไม่มี = ทุกร้าน */
export const CAPTION_TPL_LINKS_KEY = "caption_tpl_link_platforms";

export type ProductLinkEntry = { platform: string; url?: string | null; off?: boolean; on?: boolean };
export type ShopLinkLite = { platform: string; url: string | null };
export type LinkItem = { platform: string; url: string; source: "manual" | "shop"; force: boolean };

/** ลิงก์ที่ใช้ได้ของโพสต์ (ยังไม่กรองตามแม่แบบ) — ปิดต่อโพสต์ = ตัดออก · เปิดต่อโพสต์ = force (ชนะแม่แบบ) */
export function linkItems(entries: ProductLinkEntry[] | null | undefined, shop: ShopLinkLite[] | null | undefined): LinkItem[] {
  const list = (entries ?? []).filter((e) => e && typeof e.platform === "string");
  const byPf = new Map<string, ProductLinkEntry>();
  for (const e of list) { const cur = byPf.get(e.platform); byPf.set(e.platform, { ...cur, ...e, url: (e.url ?? "").trim() || cur?.url || "" }); }
  const shopUrl = new Map((shop ?? []).filter((s) => s.url).map((s) => [s.platform, String(s.url)]));
  const out: LinkItem[] = [];
  const seen = new Set<string>();
  const push = (pf: string) => {
    if (seen.has(pf)) return; seen.add(pf);
    const e = byPf.get(pf);
    if (e?.off) return;
    const manual = (e?.url ?? "").trim();
    const url = manual || shopUrl.get(pf) || "";
    if (!url) return;
    out.push({ platform: pf, url, source: manual ? "manual" : "shop", force: !!e?.on });
  };
  for (const pf of LINK_ORDER) push(pf);
  for (const e of list) push(e.platform);   // แพลตฟอร์มอื่นที่พิมพ์เอง (ต่อท้าย)
  return out;
}

/** ร้านที่แม่แบบนี้โชว์ (null = ทุกร้าน) */
export function tplLinkPlatforms(map: Record<string, Record<string, string[]>> | null | undefined, brandId: string | null | undefined, tplKey: string | null | undefined): string[] | null {
  if (!map || !tplKey) return null;
  const b = brandId ? map[brandId]?.[tplKey] : undefined;
  const g = map["*"]?.[tplKey];
  const v = b ?? g;
  return Array.isArray(v) ? v : null;
}

const lineOf = (i: LinkItem, label?: (pf: string) => string) =>
  i.platform === "website" ? i.url : `${(label?.(i.platform)) || LINK_LABEL[i.platform] || i.platform}: ${i.url}`;

/** {link} = บรรทัดละร้าน (กรองตามแม่แบบ ยกเว้นที่เปิดเองต่อโพสต์) + ตัวแปรรายร้าน (ไม่กรองตามแม่แบบ) */
export function linkVars(items: LinkItem[], allowed: string[] | null, label?: (pf: string) => string): Record<string, string | null> {
  const shown = items.filter((i) => i.force || !allowed || allowed.includes(i.platform));
  const out: Record<string, string | null> = { link: shown.map((i) => lineOf(i, label)).join("\n") || null };
  for (const pf of LINK_ORDER) out[LINK_VAR[pf]] = items.find((i) => i.platform === pf)?.url ?? null;
  return out;
}

/** ค่าที่อ่านจาก ui_config → รูปแบบถูกต้อง */
export function normalizeTplLinks(raw: unknown): Record<string, Record<string, string[]>> {
  const out: Record<string, Record<string, string[]>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [scope, m] of Object.entries(raw as Record<string, unknown>)) {
    if (!m || typeof m !== "object") continue;
    const inner: Record<string, string[]> = {};
    for (const [k, v] of Object.entries(m as Record<string, unknown>)) if (Array.isArray(v)) inner[k.slice(0, 60)] = v.map(String).filter((x) => /^[a-z_]{2,30}$/.test(x));
    out[scope] = inner;
  }
  return out;
}
