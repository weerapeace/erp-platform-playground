/**
 * avatar-zones — โซนสีของชิ้นส่วนตัวละคร (ของกลาง components/avatar-maker · pure เทสต์ได้ใน node)
 *   แผนที่โซน = 1 ค่า/จุด ขนาดเท่าชั้นชิ้นส่วน (362×620): 0 คงสีเดิม · 1 สีหลัก · 2 สีหลักเข้ม · 3 สีผิว · 4 สีที่ 2 · 5 สีที่ 3
 *   เก็บเป็น PNG เทา (R = โซน×50 · ทึบทุกจุด กันเบราว์เซอร์ทิ้งสีจุดโปร่ง) — encodeZones / decodeZones
 *   autoZones = เดาโซนแบบที่ระบบระบายสีอยู่วันนี้ (tintCloth/tintHair) ใช้เป็นจุดตั้งต้นให้คนแก้
 *   tintZones = ระบายตามโซน (สีหลัก/เข้ม/ผิว/สีที่ 2 ใช้ไล่เฉดแบบผม เก็บเงา+เส้นขอบ · คงสีเดิม = รูปเดิม)
 *   ZoneInfo = สีตั้งต้น + ชื่อโซน (ไทย/อังกฤษ) ต่อชิ้น ที่คนอัปโหลดตั้ง (เก็บใน meta.zone_info) — normalizeZoneInfo
 *   ชิ้นที่ไม่มีแผนที่โซน = ระบายอัตโนมัติแบบเดิม (ไม่กระทบของเก่า)
 */
import { hexToRgb, tintFlat, tintHair } from "@/lib/avatar-tint";

export const ZONE_KEEP = 0, ZONE_MAIN = 1, ZONE_DARK = 2, ZONE_SKIN = 3, ZONE_2 = 4, ZONE_3 = 5;
export type ZoneValue = 0 | 1 | 2 | 3 | 4 | 5;
const ZMAX = 5;
export const ZONE_DARK_DEFAULT = 0.65;
type Px = Uint8ClampedArray | Uint8Array;

/** แผนที่โซน → RGBA (PNG เทาทึบ) */
export function encodeZones(z: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(z.length * 4);
  for (let i = 0; i < z.length; i++) { const v = Math.min(ZMAX, z[i]) * 50; out[i * 4] = v; out[i * 4 + 1] = v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255; }
  return out;
}
/** RGBA → แผนที่โซน (ทนสีเพี้ยนจากการบีบอัดเล็กน้อย) */
export function decodeZones(px: Px): Uint8Array {
  const z = new Uint8Array(px.length / 4);
  for (let i = 0; i < z.length; i++) z[i] = Math.max(0, Math.min(ZMAX, Math.round(px[i * 4] / 50)));
  return z;
}
export const hasZone = (z: Uint8Array | null | undefined, v: ZoneValue) => !!z && z.includes(v);

/** เดาโซนจากรูป ตามกติการะบายสีอัตโนมัติวันนี้ · mode: cloth = ชุด/หมวก/ตา · hair = ผม · flat = ทั้งชิ้น */
export function autoZones(d: Px, mode: "cloth" | "hair" | "flat", w = 362): Uint8Array {
  const n = d.length / 4, z = new Uint8Array(n);
  if (mode === "flat") { for (let p = 0; p < n; p++) if (d[p * 4 + 3]) z[p] = ZONE_MAIN; return z; }
  const keep = new Uint8Array(n), amb = new Uint8Array(n);
  if (mode === "cloth") {
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i], b = d[i + 1], e = d[i + 2], l = (a + b + e) / 3, s = Math.max(a, b, e) - Math.min(a, b, e);
      if (s > 24 || l > 224 || l < 60) keep[i / 4] = 1;
      if (s >= 12 && s <= 40 && l >= 60 && l <= 224) amb[i / 4] = 1;
    }
  }
  const R = 5;
  for (let p = 0; p < n; p++) {
    const i = p * 4;
    if (!d[i + 3]) continue;
    if ((d[i] + d[i + 1] + d[i + 2]) / 3 <= 60) continue;   // เส้นขอบเข้ม = คงเดิม (ตาม tintHair)
    let k = keep[p];
    if (mode === "cloth" && amb[p]) {
      const x = p % w, y = (p / w) | 0; let c1 = 0, t = 0;
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const q = (y + dy) * w + x + dx; if (q < 0 || q >= n || !amb[q]) continue; t++; c1 += keep[q]; }
      k = c1 * 2 > t ? 1 : 0;
    }
    if (!k) z[p] = ZONE_MAIN;
  }
  return z;
}

const toHex = (c: number[]) => "#" + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
/** สีหลักเข้ม = สีหลัก × ความเข้ม (0.3–0.95) */
export const darkerHex = (hex: string, k = ZONE_DARK_DEFAULT) => toHex(hexToRgb(hex).map((v) => v * Math.max(0.3, Math.min(0.95, k))));
export const clampDark = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0.3, Math.min(0.95, Math.round(n * 100) / 100)) : ZONE_DARK_DEFAULT; };

/** ระบายสีชิ้นตามโซน (แก้ d ในที่) · main ว่าง = ไม่ระบายสีหลัก/เข้ม (คงเดิม) */
export function tintZones(d: Px, z: Uint8Array, o: { main: string; dark?: number; skin: string; c2?: string; c3?: string; flat?: boolean }) {
  const orig = Uint8ClampedArray.from(d);
  const layer = (hex: string | null) => {
    if (!hex) return null;
    const c = Uint8ClampedArray.from(orig);
    if (o.flat) tintFlat(c, hex); else tintHair(c, hex);
    return c;
  };
  const used = new Set(z);
  const L: (Uint8ClampedArray | null)[] = [
    null,
    used.has(ZONE_MAIN) ? layer(o.main || null) : null,
    used.has(ZONE_DARK) ? layer(o.main ? darkerHex(o.main, o.dark) : null) : null,
    used.has(ZONE_SKIN) ? layer(o.skin) : null,
    used.has(ZONE_2) ? layer(o.c2 || null) : null,
    used.has(ZONE_3) ? layer(o.c3 || null) : null,
  ];
  const n = Math.min(z.length, d.length / 4);
  for (let p = 0; p < n; p++) {
    const s = L[z[p]] ?? orig, i = p * 4;
    d[i] = s[i]; d[i + 1] = s[i + 1]; d[i + 2] = s[i + 2];
  }
}

// ── สีตั้งต้น + ชื่อโซนต่อชิ้น ───────────────────────────────────────────────────────────
/** โซนที่ผู้ใช้เลือกสีเองได้ (สูงสุด 3 สีต่อชิ้น) */
export const USER_ZONES = ["main", "c2", "c3"] as const;
export type UserZone = (typeof USER_ZONES)[number];
export const USER_ZONE_VALUE: Record<UserZone, ZoneValue> = { main: ZONE_MAIN, c2: ZONE_2, c3: ZONE_3 };
export type ZoneName = { th: string; en: string };
export type ZoneInfo = { colors?: Partial<Record<UserZone, string>>; names?: Partial<Record<UserZone, ZoneName>> };
const HEX = /^#[0-9a-f]{6}$/i;
const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/s+/g, " ").trim().slice(0, 30) : "");
/** ทำความสะอาด ZoneInfo จาก meta/ฟอร์ม · ไม่มีอะไรเลย = undefined */
export function normalizeZoneInfo(raw: unknown): ZoneInfo | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as { colors?: Record<string, unknown>; names?: Record<string, unknown> };
  const colors: ZoneInfo["colors"] = {}, names: ZoneInfo["names"] = {};
  for (const k of USER_ZONES) {
    const c = r.colors?.[k]; if (typeof c === "string" && HEX.test(c)) colors[k] = c.toLowerCase();
    const n = r.names?.[k] as { th?: unknown; en?: unknown } | undefined;
    if (n && typeof n === "object") { const th = cleanName(n.th), en = cleanName(n.en); if (th || en) names[k] = { th: th || en, en: en || th }; }
  }
  const out: ZoneInfo = {};
  if (Object.keys(colors).length) out.colors = colors;
  if (Object.keys(names).length) out.names = names;
  return out.colors || out.names ? out : undefined;
}
