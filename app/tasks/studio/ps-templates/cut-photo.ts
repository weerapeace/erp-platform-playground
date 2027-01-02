"use client";
/** ✂️ ตัดพื้นหลังรูปที่โยนลงเทมเพลต — ใช้ร่วมกันระหว่างอัลบั้มกับแบนเนอร์แผ่นเดียวที่มีช่องไดคัต */
import { apiFetch } from "@/lib/api";
import { resizeAndCap } from "@/components/upload-resize";
import { r2ImageUrl } from "@/lib/r2-image";
import type { ResizeDecision } from "@/lib/image-upload-rules";

/** เซิร์ฟเวอร์รับไฟล์ต่อครั้งได้ราว 4.5 MB → ใหญ่กว่านี้บีบเป็น webp (พื้นใสยังอยู่) */
async function fit(b: Blob): Promise<Blob> {
  if (b.size < 4e6) return b;
  const im = await createImageBitmap(b), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; c.getContext("2d")?.drawImage(im, 0, 0); im.close();
  return new Promise((ok) => c.toBlob((x) => ok(x && x.size < b.size ? x : b), "image/webp", 0.9));
}
/** เก็บรูปเข้าคลังไฟล์กลาง (ใส่อัลบั้มได้) */
export async function uploadPicture(blob: Blob, title: string, fail: string, album?: string): Promise<{ id: string; key: string }> {
  const b = await fit(blob), ext = /png/.test(b.type) ? "png" : /webp/.test(b.type) ? "webp" : "jpg", fd = new FormData();
  fd.append("file", new File([b], `studio-${Date.now()}.${ext}`, { type: b.type })); fd.append("title", title); fd.append("tags", "Creative Studio"); if (album) fd.append("collection_id", album);
  const res = await apiFetch("/api/assets", { method: "POST", body: fd }), j = await res.json().catch(() => ({}));
  if (!res.ok || j.error || !j.data?.r2_key) throw new Error(j.error || fail);
  return { id: j.data.id as string, key: j.data.r2_key as string };
}
/** รูปในคลัง → รูปพื้นใสไฟล์ใหม่ (ทำในเครื่องผู้ใช้ ฟรี) */
export async function cutOut(key: string, label: string, fail: string): Promise<string> {
  const { removeBackground } = await import("@/lib/remove-bg");
  return (await uploadPicture(await removeBackground(r2ImageUrl(key, 2400) ?? "", { trim: true }), `${label || "photo"} (cut-out)`, fail)).key;
}
/** รูปที่โยนมาเป็นชิ้นส่วน → ไฟล์พร้อมเก็บ: ตัดพื้นให้ถ้าเลือกไว้และพื้นยังไม่ใส */
export async function pieceBlob(f: File, cut: boolean, d: ResizeDecision): Promise<Blob> {
  const clear = await hasAlpha(f);
  if (clear) return f.size < 4e6 ? f : (await resizeAndCap(f, d, "long")).file;
  const small = (await resizeAndCap(f, d, "long")).file;
  if (!cut) return small;
  const { removeBackground } = await import("@/lib/remove-bg"), url = URL.createObjectURL(small);
  try { return await removeBackground(url, { trim: true }); } finally { URL.revokeObjectURL(url); }
}
/** กว้าง ÷ สูงของไฟล์ */
export const blobRatio = async (b: Blob): Promise<number> => { const im = await createImageBitmap(b), r = im.width / Math.max(1, im.height); im.close(); return r; };
/** PNG/WebP ที่พื้นใสอยู่แล้วไม่ต้องตัดซ้ำ */
export async function hasAlpha(f: File): Promise<boolean> {
  if (!/png|webp/.test(f.type)) return false;
  try {
    const b = await createImageBitmap(f, { resizeWidth: 64, resizeHeight: 64 }), c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d"); if (!g) return false;
    g.drawImage(b, 0, 0); const d = g.getImageData(0, 0, 64, 64).data; let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 128) n++;
    return n > 120;
  } catch { return false; }
}
