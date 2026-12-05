/**
 * 🧩 ส่วนเสริม Chrome "ปกหนังสือ" — ค่าที่ใช้ร่วมฝั่งเว็บ/เซิร์ฟเวอร์/เทสต์ (pure)
 *
 * รหัสจับคู่ = ข้อความเดียวที่ผู้ใช้คัดลอกจากหน้าคลังหนังสือไปวางในส่วนเสริม
 *   = "bookext1." + base64url(JSON { u: ที่อยู่เว็บ ERP, t: กุญแจ erp_ext_… })
 * กุญแจ erp_ext_ เก็บในตาราง erp_api_tokens (hash · เพิกถอนได้) แต่ใช้ได้เฉพาะ /api/book-library/ext
 *   ประตู Claude/Codex (/api/mcp) รับแค่ erp_pat_/erp_oat_ → กุญแจนี้เปิดประตูอื่นไม่ได้
 * คู่มือ: docs/book-cover-extension.md
 */

export const EXT_TOKEN_PREFIX = "erp_ext_";
const EXT_TOKEN_RE = /^erp_ext_[A-Za-z0-9]{32}$/;
export const isExtTokenShape = (v: string): boolean => EXT_TOKEN_RE.test(v);
export const EXT_TOKEN_DAYS = 365;
export const MAX_EXT_TOKENS = 5;
/** ชื่อเริ่มต้นของการเชื่อมต่อ (ผู้ใช้แก้ได้) */
export const EXT_TOKEN_NAME_PREFIX = "ส่วนเสริมปกหนังสือ";
/** ไฟล์ส่วนเสริมให้ดาวน์โหลด (สร้างด้วย npm run book-ext:zip) */
export const EXT_ZIP_PATH = "/downloads/book-cover-extension.zip";
/** ส่วนเสริมบอกหน้าเว็บว่าติดตั้งแล้ว: <html data-book-cover-ext="เวอร์ชัน"> · คุยกันด้วย window.postMessage source นี้ */
export const EXT_DATA_ATTR = "bookCoverExt";
export const EXT_MSG_SOURCE = "erp-book-cover";

const PAIR_PREFIX = "bookext1.";

const b64urlEncode = (s: string): string => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const b64urlDecode = (s: string): string => {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export function encodePairCode(baseUrl: string, token: string): string {
  return PAIR_PREFIX + b64urlEncode(JSON.stringify({ u: baseUrl.replace(/\/+$/, ""), t: token }));
}

/** อ่านรหัสจับคู่ · ใช้ไม่ได้ = null (ตัวเดียวกับที่ส่วนเสริมใช้ — extensions/book-cover-chrome/match.js) */
export function decodePairCode(code: string): { base: string; token: string } | null {
  const c = code.trim();
  if (!c.startsWith(PAIR_PREFIX)) return null;
  try {
    const o = JSON.parse(b64urlDecode(c.slice(PAIR_PREFIX.length))) as { u?: unknown; t?: unknown };
    const base = String(o.u ?? ""), token = String(o.t ?? "");
    if (!/^https?:\/\/[^/\s]+$/i.test(base) || !isExtTokenShape(token)) return null;
    if (base.startsWith("http://") && !/^http:\/\/localhost(:\d+)?$/i.test(base)) return null;   // http ได้เฉพาะเครื่องตัวเอง
    return { base, token };
  } catch { return null; }
}
