import { mainColor } from "@/lib/studio-tpl-swatches";

/** สีหลักของสินค้าในไฟล์รูป (ย่อเหลือ 96 px ก่อนนับ) · อ่านไม่ได้ = null */
export async function fileColor(f: Blob): Promise<string | null> {
  try {
    const b = await createImageBitmap(f), k = 96 / Math.max(b.width, b.height), w = Math.max(1, Math.round(b.width * k)), h = Math.max(1, Math.round(b.height * k));
    const c = document.createElement("canvas"); c.width = w; c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true }); if (!g) return null;
    g.drawImage(b, 0, 0, w, h); b.close();
    return mainColor(g.getImageData(0, 0, w, h).data, w, h);
  } catch { return null; }
}
/** กว้าง/สูงของรูปบนเว็บ */
export const urlRatio = (src: string) => new Promise<number>((ok, no) => { const i = new Image(); i.onload = () => ok(i.naturalWidth / Math.max(1, i.naturalHeight)); i.onerror = () => no(new Error("image")); i.src = src; });
