"use client";
/** ✂️ ตัดพื้นหลังรูปที่โยนลงเทมเพลต — ใช้ร่วมกันระหว่างอัลบั้มกับแบนเนอร์แผ่นเดียวที่มีช่องไดคัต */
import { apiFetch } from "@/lib/api";
import { r2ImageUrl } from "@/lib/r2-image";

/** รูปในคลัง → รูปพื้นใสไฟล์ใหม่ (ทำในเครื่องผู้ใช้ ฟรี) */
export async function cutOut(key: string, label: string, fail: string): Promise<string> {
  const { removeBackground } = await import("@/lib/remove-bg");
  const f = await removeBackground(r2ImageUrl(key, 2400) ?? "", { trim: true }), fd = new FormData();
  fd.append("file", f); fd.append("title", `${label || "photo"} (cut-out)`); fd.append("tags", "Creative Studio");
  const res = await apiFetch("/api/assets", { method: "POST", body: fd }), j = await res.json().catch(() => ({}));
  if (!res.ok || j.error || !j.data?.r2_key) throw new Error(j.error || fail);
  return j.data.r2_key as string;
}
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
