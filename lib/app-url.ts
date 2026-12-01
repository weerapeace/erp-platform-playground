/**
 * ที่อยู่เว็บ ERP แบบเต็ม (https://…) — ใช้ตอนสร้างลิงก์ที่ออกไปนอกระบบ (อีเมล / LINE / ลิงก์ให้ AI) ซึ่งลิงก์แบบ "/path" ใช้ไม่ได้
 * ตั้งได้ด้วย env NEXT_PUBLIC_APP_URL หรือ APP_BASE_URL · ไม่ตั้ง = โดเมนหลักของบริษัท (APP_URL_DEFAULT)
 * ⚠️ ห้ามเขียนสูตร process.env… || "https://…" ซ้ำในไฟล์อื่น — import ตัวนี้ (ย้ายโดเมน 2026-12-01 ต้องไล่แก้ 15 จุด)
 * คู่มือย้ายโดเมน: docs/domain-move.md
 */

/** โดเมนหลักของ ERP (ย้ายมาจาก Vercel 2026-12-01) */
export const APP_URL_DEFAULT = "https://isgtrading.com";
/** ที่อยู่เดิมบน Vercel — ยังเปิดใช้คู่กันได้ (ลิงก์/QR เก่าที่ส่งออกไปแล้ว + บริการนอกที่ยังลงทะเบียนที่อยู่นี้) ห้ามปิด */
export const APP_URL_LEGACY = "https://erp-platform-playground.vercel.app";

const trimUrl = (u: string) => u.trim().replace(/\/+$/, "");

export function appBaseUrl(): string {
  return trimUrl(process.env.NEXT_PUBLIC_APP_URL || process.env.APP_BASE_URL || APP_URL_DEFAULT);
}

/**
 * ที่อยู่ "พากลับหลังกดเชื่อมร้าน" ของ Shopee / Lazada / TikTok / Meta — ต้องตรงกับที่ลงทะเบียนไว้ในหน้าแอปของแต่ละเจ้า
 * แยกจาก appBaseUrl เพื่อย้ายโดเมนได้โดยปุ่มเชื่อมร้านไม่พัง · 2026-12-01 เจ้าของแก้หน้าแอปครบ 4 เจ้าแล้ว → ค่าเริ่ม = โดเมนหลัก
 * ย้อนกลับฉุกเฉิน (ถ้าเชื่อมร้านไม่ผ่าน): ตั้ง env PLATFORM_OAUTH_BASE_URL = APP_URL_LEGACY แล้ว redeploy
 */
export function platformOAuthBaseUrl(): string {
  return trimUrl(process.env.PLATFORM_OAUTH_BASE_URL || APP_URL_DEFAULT);
}

/** แปลงลิงก์ในระบบ ("/api/…", "/master/…") เป็นลิงก์เต็ม · ลิงก์เต็มอยู่แล้ว = คืนเดิม */
export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return `${appBaseUrl()}${path.startsWith("/") ? "" : "/"}${path}`;
}
