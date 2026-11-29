/**
 * 🔗 หน้าโพสต์ของแต่ละแอป (ของกลาง pure · มีเทสต์) — เจ้าของสั่ง 2026-11-29
 *   ใช้ตอนกดไอคอนแอปในปฏิทินคอนเทนต์ / ปุ่ม "ไปหน้าโพสต์" · ลำดับ:
 *     โพสต์แล้ว + มีลิงก์โพสต์ → เปิดโพสต์จริง
 *     ยังไม่โพสต์ → ลิงก์รายแบรนด์ (ตั้งค่าแพลตฟอร์ม) → ลิงก์กลาง → FB/IG ที่เชื่อมแล้ว = Meta Business Suite ของเพจแบรนด์ → หน้ามาตรฐานของแอป
 *   X = เติมข้อความให้ในหน้าโพสต์เลย (web intent ฟรี)
 */

/** หน้าโพสต์มาตรฐาน (ใช้เมื่อยังไม่ได้ตั้งลิงก์เอง) */
export const DEFAULT_POST_PAGE: Record<string, string> = {
  facebook: "https://business.facebook.com/latest/composer",
  instagram: "https://business.facebook.com/latest/composer",
  tiktok: "https://www.tiktok.com/tiktokstudio/upload",
  youtube: "https://studio.youtube.com",
  pinterest: "https://www.pinterest.com/pin-creation-tool/",
  x: "https://x.com/compose/post",
  line_oa: "https://manager.line.biz/",
  shopee: "https://seller.shopee.co.th/",
  lazada: "https://sellercenter.lazada.co.th/",
};

export type PostPageSetting = { post_url?: string | null; brand_post_urls?: Record<string, string> | null };
export type PostPageTarget = { url: string; kind: "posted" | "compose"; source: "posted" | "brand" | "global" | "page" | "default" };

const clean = (u: unknown) => { const s = typeof u === "string" ? u.trim() : ""; return /^https?:\/\//i.test(s) ? s : ""; };

export function postPageTarget(opts: {
  platform: string;
  posted?: boolean;
  postedUrl?: string | null;
  setting?: PostPageSetting | null;
  brandId?: string | null;
  /** page id ของเพจ FB ที่แบรนด์เชื่อมไว้ (เปิด Business Suite ตรงเพจนั้น) */
  fbPageId?: string | null;
  /** แคปชั่น — X เติมให้ในหน้าโพสต์ */
  captionText?: string | null;
}): PostPageTarget | null {
  const { platform: pf } = opts;
  const posted = clean(opts.postedUrl);
  if (opts.posted && posted) return { url: posted, kind: "posted", source: "posted" };
  const brand = opts.brandId ? clean(opts.setting?.brand_post_urls?.[opts.brandId]) : "";
  if (brand) return { url: brand, kind: "compose", source: "brand" };
  const global = clean(opts.setting?.post_url);
  if (global) return { url: global, kind: "compose", source: "global" };
  if (pf === "x") {
    const text = (opts.captionText ?? "").trim();
    return { url: text ? `https://x.com/intent/tweet?text=${encodeURIComponent(text.slice(0, 2000))}` : DEFAULT_POST_PAGE.x, kind: "compose", source: "default" };
  }
  if ((pf === "facebook" || pf === "instagram") && opts.fbPageId && /^\d+$/.test(opts.fbPageId))
    return { url: `${DEFAULT_POST_PAGE.facebook}?asset_id=${opts.fbPageId}`, kind: "compose", source: "page" };
  const def = DEFAULT_POST_PAGE[pf];
  return def ? { url: def, kind: "compose", source: "default" } : null;
}
