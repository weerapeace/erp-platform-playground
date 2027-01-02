// ข้อมูลตัวอย่างของลิงก์อ้างอิง (หัวข้อ + รูป) — จำไว้ทั้งหน้า ไม่ยิงซ้ำ · ใช้ที่ช่อง Ref (brief-ref-slots) และโหมดดูรูปของปฏิทิน
import { fetchSocialInfo } from "@/components/canvas-sketch/social-embed-frame";
import { refProvider } from "@/lib/content-album-refs";
import { getLinkPreview } from "../data";

export const hostOf = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return url; } };
const previewCache = new Map<string, Promise<{ title: string | null; image: string | null }>>();
export const previewOf = (url: string) => {
  let p = previewCache.get(url);
  if (!p) {
    p = getLinkPreview(url).then((r) => ({ title: r.title === hostOf(url) || r.title === new URL(url).hostname ? null : r.title, image: r.image })).catch(() => ({ title: null, image: null }))
      // Pinterest บางครั้งไม่ให้รูปหน้าเว็บ → ใช้รูปจากข้อมูลพิน (ตัวเดียวกับกระดาน)
      .then(async (r) => (r.image || refProvider(url) !== "pinterest" ? r : { ...r, image: (await fetchSocialInfo(url))?.image ?? null }));
    previewCache.set(url, p);
  }
  return p;
};
