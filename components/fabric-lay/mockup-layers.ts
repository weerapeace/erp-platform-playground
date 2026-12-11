/**
 * ✂️ โหลดเลเยอร์ภาพจำลองจาก Photoshop ของรูปด้านหนึ่ง (รูปทรงชิ้น · เงา · แสง · ทับบนสุด) → ส่งให้ renderMockup
 *   โหลดรูปเต็ม (ไม่ย่อผ่านตัวย่อรูป — กันพื้นใสของ PNG หาย) · รูปไหนโหลดไม่ได้ = ข้ามชั้นนั้น
 */
import { loadImageEl } from "@/components/image-crop-picker";
import type { BagView } from "@/lib/fabric-lay";
import type { MockExtra } from "./mockup";
import { bagImgUrl } from "./shared";

const cache = new Map<string, Promise<HTMLImageElement | null>>();
function img(key: string | undefined): Promise<HTMLImageElement | null> {
  if (!key) return Promise.resolve(null);
  let p = cache.get(key);
  if (!p) { const src = bagImgUrl(key); p = src ? loadImageEl(src).catch(() => null) : Promise.resolve(null); cache.set(key, p); }
  return p;
}

export async function loadMockExtra(view: Pick<BagView, "regions" | "layers">): Promise<MockExtra> {
  const rs = (view.regions ?? []).filter((r) => r.mask);
  const [masks, shadow, light, top] = await Promise.all([
    Promise.all(rs.map(async (r) => [r.id, await img(r.mask)] as const)),
    img(view.layers?.shadow), img(view.layers?.light), img(view.layers?.top),
  ]);
  const m = new Map<string, CanvasImageSource>();
  for (const [id, im] of masks) if (im) m.set(id, im);
  return { masks: m, shadow, light, top, k: view.layers?.k ?? 1 };
}
