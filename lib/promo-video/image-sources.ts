/**
 * รูปทุกแหล่งของสินค้า (pure) — ใช้ร่วม: GET /api/promo-video/images + หน้าต่างสินค้าในสตูดิโอ
 *   keyFromImageUrl  = "/api/r2-image?key=…" → r2 key (ลิงก์นอกระบบ = null)
 *   mergeImageGroups = ตัดรูปซ้ำข้ามกลุ่ม (กลุ่มแรกชนะ) + ทิ้งกลุ่มว่าง
 *   ImageGroup.web   = กลุ่มรูปบนเว็บ (key ขึ้นต้น "web:")
 */
export type ImageSourceImg = { key: string; title: string };
export type ImageGroup = { key: string; label: string; label_en: string; images: ImageSourceImg[] };
export type ItemImagesData = { sku: { id: string; code: string; parent_id: string | null; parent_code: string | null }; groups: ImageGroup[] };

export function keyFromImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = url.match(/[?&]key=([^&]+)/);
  if (!m) return null;
  try { return decodeURIComponent(m[1]) || null; } catch { return null; }
}

export function mergeImageGroups(groups: ImageGroup[]): ImageGroup[] {
  const seen = new Set<string>();
  const out: ImageGroup[] = [];
  for (const g of groups) {
    const images = g.images.filter((im) => { if (!im.key || seen.has(im.key)) return false; seen.add(im.key); return true; });
    if (images.length) out.push({ ...g, images });
  }
  return out;
}

/** แหล่งใหญ่ของกลุ่ม (ใช้ทำชิปกรอง): ระบบ · เว็บ */
export function imageGroupSource(groupKey: string): "system" | "web" {
  return groupKey.startsWith("web:") ? "web" : "system";
}
