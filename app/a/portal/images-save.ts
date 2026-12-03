// พอร์ทัลลูกค้า — ส่วน "รูปสินค้า" · บันทึก / แชร์รูป (ฝั่งเบราว์เซอร์)
//   - ปกติ: ดาวน์โหลดเป็น JPG ด้วยของกลาง lib/image-clipboard
//   - ในแอป LINE (เบราว์เซอร์ในไลน์): ปุ่มดาวน์โหลดไฟล์มักไม่ทำงาน → ใช้ "แชร์" (ส่งรูปเข้าแชต/บันทึกลงเครื่องจากเมนูแชร์)
//     หรือ "เปิดในเบราว์เซอร์" (Safari/Chrome) แล้วกดค้างที่รูป → บันทึก
import { downloadImageAsJpg } from "@/lib/image-clipboard";
import { fetchR2Blob } from "@/lib/r2-image";
import { getLiff } from "@/lib/liff-client";

/** เปิดอยู่ในแอป LINE ไหม (LIFF / ลิงก์ในแชต) */
export const isLineInApp = (): boolean => typeof navigator !== "undefined" && /\bLine\//i.test(navigator.userAgent);

/** URL รูปเต็ม (ตัด &w= ที่ย่อไว้ดูออก) */
export const fullImageUrl = (u: string): string => u.replace(/([?&])w=\d+&?/, "$1").replace(/[?&]$/, "");

export const imageFileName = (label: string, i: number): string =>
  `${(label || "image").replace(/[^\w฀-๿-]+/g, "_").replace(/_+/g, "_").slice(0, 50)}_${i + 1}.jpg`;

/** เครื่องนี้แชร์ "ไฟล์รูป" ได้ไหม (มือถือส่วนใหญ่ได้ · PC ส่วนใหญ่ไม่ได้) */
export function canShareImageFiles(): boolean {
  try {
    if (typeof navigator === "undefined" || typeof navigator.share !== "function" || typeof navigator.canShare !== "function") return false;
    return navigator.canShare({ files: [new File([new Blob(["x"], { type: "image/jpeg" })], "x.jpg", { type: "image/jpeg" })] });
  } catch { return false; }
}

export async function saveImage(url: string, name: string): Promise<void> {
  await downloadImageAsJpg(fullImageUrl(url), name);
}

/** แชร์รูป (เมนูแชร์ของเครื่อง: ส่งเข้าไลน์ · บันทึกรูป · อัลบั้ม) — ผู้ใช้ปิดเมนูเอง = ไม่ถือว่าผิดพลาด */
export async function shareImage(url: string, name: string): Promise<void> {
  const blob = await fetchR2Blob(fullImageUrl(url));
  const file = new File([blob], name.replace(/\.jpg$/i, "") + extOf(blob.type), { type: blob.type || "image/jpeg" });
  try { await navigator.share({ files: [file] }); }
  catch (e) { if ((e as { name?: string })?.name !== "AbortError") throw e; }
}
const extOf = (t: string) => (t === "image/png" ? ".png" : t === "image/webp" ? ".webp" : ".jpg");

/** เปิดรูปเต็มในเบราว์เซอร์ของเครื่อง (ออกจากไลน์) — กดค้างที่รูปแล้วบันทึกได้ทุกเครื่อง */
export function openImageOutside(url: string): void {
  const abs = new URL(fullImageUrl(url), window.location.origin).toString();
  const lf = getLiff() as unknown as { openWindow?: (o: { url: string; external: boolean }) => void } | undefined;
  if (lf?.openWindow) { try { lf.openWindow({ url: abs, external: true }); return; } catch { /* ไม่ได้อยู่ใน LIFF */ } }
  window.open(abs, "_blank");
}
