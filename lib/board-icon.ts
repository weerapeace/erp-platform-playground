// ตรรกะล้วนของตัวดึงโลโก้ "ไอคอนแอป" บนกระดาน (app/api/board-icon) — เทสต์ได้ lib/__tests__/board-icon.test.ts
import { isFetchableImageUrl } from "./creative-studio-refs";

export const BOARD_ICON_MAX = 1.5 * 1024 * 1024;
/** ชนิดรูปที่รับ → นามสกุล (ไม่รับ SVG — เปิดตรงในเบราว์เซอร์แล้วรันสคริปต์ได้) */
export const BOARD_ICON_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico" };

/** ชื่อเว็บที่พิมพ์ → https://โดเมน/ (ตัด http(s)/path/ช่องว่าง · ต้องมีจุด · ห้ามที่อยู่ภายใน) */
export function siteUrl(raw: string): string | null {
  const s = raw.trim().replace(/^https?:\/\//i, "").split(/[/?#\s]/)[0].toLowerCase();
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(s)) return null;
  const u = `https://${s}/`;
  return isFetchableImageUrl(u) ? u : null;
}

/** หน้าแรกของเว็บ → ลิงก์ไอคอนที่ดีที่สุด (apple-touch-icon ก่อน · แล้ว icon ที่ใหญ่สุด · ไม่มี = /favicon.ico) · ข้าม SVG / mask-icon */
export function pickIconHref(html: string, base: string): string {
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, "i"))?.[1] ?? "";
  const cands: { href: string; score: number }[] = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0], rel = attr(tag, "rel").toLowerCase(), href = attr(tag, "href");
    if (!href || !/\bicon\b|apple-touch-icon/.test(rel) || rel.includes("mask-icon") || /\.svg(\?|#|$)/i.test(href)) continue;
    const size = Math.max(0, ...attr(tag, "sizes").split(/\s+/).map((x) => Number(x.split("x")[0]) || 0));
    cands.push({ href, score: (rel.includes("apple-touch-icon") ? 1000 : 0) + (size || 32) });
  }
  cands.sort((a, b) => b.score - a.score);
  try { return new URL(cands[0]?.href ?? "/favicon.ico", base).href; } catch { return new URL("/favicon.ico", base).href; }
}
