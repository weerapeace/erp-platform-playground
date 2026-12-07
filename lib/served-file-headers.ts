/**
 * 🔒 ของกลาง — หัวความปลอดภัยของ "ไฟล์ที่เราส่งต่อให้เบราว์เซอร์" (รูป/วิดีโอ/ไฟล์จาก R2 หรือ Google Drive)
 *
 * ปัญหาที่กัน: เส้นที่เปิดไฟล์ได้โดยไม่ล็อกอิน (/api/r2-image · /api/drive-video · /api/post-image) ส่งชนิดไฟล์ตามต้นทาง
 *   ถ้าต้นทางเป็นไฟล์ HTML/SVG/XML/JS แล้วมีคนเปิดลิงก์ตรง ๆ → สคริปต์ในไฟล์จะรันบนโดเมน ERP
 *   (การล็อกอิน ERP เก็บใน localStorage → สคริปต์ขโมยไปได้) · audit 2026-12-07
 *
 * ใช้: ใส่ `...servedFileSafetyHeaders(contentType)` ในหัวตอบกลับทุกครั้งที่ส่งไฟล์ต่อ
 *   - ทุกไฟล์: nosniff = ห้ามเบราว์เซอร์เดาชนิดไฟล์เอง
 *   - ไฟล์ที่ "รันได้": CSP sandbox = เปิดเป็นหน้าได้แต่สคริปต์ไม่ทำงาน
 *   <img>/<video> แสดงผลเหมือนเดิม (หัวพวกนี้มีผลเฉพาะตอนเปิดไฟล์เป็นหน้า)
 * ไม่ใช้กับ: หน้าเว็บของ ERP เอง (มีหัวกลางใน next.config แล้ว)
 */

/** ชนิดไฟล์ที่เบราว์เซอร์ "รันได้" ถ้าเปิดเป็นหน้า */
export const ACTIVE_FILE_TYPE = /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/xml|application\/xml|text\/javascript|application\/javascript|application\/x-javascript|application\/ecmascript|text\/ecmascript)\b/i;

export const SANDBOX_CSP = "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'";

export function isActiveFileType(contentType: string | null | undefined): boolean {
  return ACTIVE_FILE_TYPE.test((contentType ?? "").trim());
}

/** หัวความปลอดภัยสำหรับไฟล์ที่ส่งต่อ — nosniff เสมอ + CSP sandbox ถ้าเป็นชนิดที่รันได้ (หรือไม่รู้ชนิด) */
export function servedFileSafetyHeaders(contentType: string | null | undefined): Record<string, string> {
  const ct = (contentType ?? "").trim();
  const headers: Record<string, string> = { "X-Content-Type-Options": "nosniff" };
  if (!ct || isActiveFileType(ct)) headers["Content-Security-Policy"] = SANDBOX_CSP;
  return headers;
}

/** รูปที่ส่งต่อแบบไฟล์เดิมได้ปลอดภัย (image/* ยกเว้น SVG ที่ฝังสคริปต์ได้) */
export function isPassThroughImageType(contentType: string | null | undefined): boolean {
  const ct = (contentType ?? "").trim().toLowerCase();
  return ct.startsWith("image/") && !isActiveFileType(ct);
}
