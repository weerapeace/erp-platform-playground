import { hexToHsl, hslToHex } from "@/lib/erp-theme-palettes";

/** ปรับสี: มืด–สว่าง (−40…+40 จุดความสว่าง) · หม่น–สด (−100…+100 % ของความสด) */
export function toneColor(hex: string, light: number, sat: number): string {
  if (!light && !sat) return hex;
  const [h, s, l] = hexToHsl(hex);
  return hslToHex(h, s * (1 + sat / 100), l + light / 100);
}

const RECENT_KEY = "fl_recent_colors";
/** สีที่ใช้ล่าสุด (จำในเครื่อง · 8 สี) */
export const readRecent = (): string[] => { try { const a = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]"); return Array.isArray(a) ? a.filter((x) => typeof x === "string" && /^#[0-9a-f]{6}$/.test(x)).slice(0, 8) : []; } catch { return []; } };
export const pushRecent = (hex: string) => { const next = [hex, ...readRecent().filter((x) => x !== hex)].slice(0, 8); try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* ไม่มีที่เก็บ */ } };
