/**
 * avatar-zones — โซนสีของชิ้นส่วนตัวละคร (ของกลาง components/avatar-maker · pure เทสต์ได้ใน node)
 *   แผนที่โซน = 1 ค่า/จุด ขนาดเท่าชั้นชิ้นส่วน (362×620): 0 คงสีเดิม · 1 สีหลัก · 2 สีหลักเข้ม · 3 สีผิว · 4 สีที่ 2 · 5 สีที่ 3
 *   เก็บเป็น PNG เทา (R = โซน×50 · ทึบทุกจุด กันเบราว์เซอร์ทิ้งสีจุดโปร่ง) — encodeZones / decodeZones
 *   autoZones = เดาโซนแบบที่ระบบระบายสีอยู่วันนี้ (tintCloth/tintHair) ใช้เป็นจุดตั้งต้นให้คนแก้
 *   tintZones = ระบายตามโซน (สีหลัก/เข้ม/ผิว/สีที่ 2 ใช้ไล่เฉดแบบผม เก็บเงา+เส้นขอบ · คงสีเดิม = รูปเดิม)
 *   ZoneInfo = สีตั้งต้น + ชื่อโซน (ไทย/อังกฤษ) ต่อชิ้น ที่คนอัปโหลดตั้ง (เก็บใน meta.zone_info) — normalizeZoneInfo
 *   โหมดสี (meta.colour_mode): key = AI วาดด้วยสีคีย์ (เทา/ฟ้า/ม่วงชมพู/พีช) → keyZones แยกโซนตามสี · finished = สีสำเร็จ → finishedZones หาแค่ผิว
 *     ระบายแบบ keyed = เก็บความสว่างเทียบกับสีคีย์ (เงาอยู่ครบ) · keyUnmatched = จุดที่ไม่ตรงสีคีย์ (ลายเตือนในตัวเก็บขอบ)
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
  for (let i = 0; i < z.length; i++) {
    const v = Math.min(ZMAX, z[i] & ZONE_VALUE_MASK) * 50;
    // ชั้นหลัง = ช่องเขียวต่างจากช่องแดง 128 (ตัวอ่านเก่าอ่านแค่ช่องแดง → ไม่พัง)
    out[i * 4] = v; out[i * 4 + 1] = z[i] & ZONE_BACK ? (v + 128) % 256 : v; out[i * 4 + 2] = v; out[i * 4 + 3] = 255;
  }
  return out;
}
/** RGBA → แผนที่โซน (ทนสีเพี้ยนจากการบีบอัดเล็กน้อย) */
export function decodeZones(px: Px): Uint8Array {
  const z = new Uint8Array(px.length / 4);
  for (let i = 0; i < z.length; i++) {
    const r = px[i * 4], d = Math.abs(px[i * 4 + 1] - r);
    z[i] = Math.max(0, Math.min(ZMAX, Math.round(r / 50))) | (Math.min(d, 256 - d) > 64 ? ZONE_BACK : 0);
  }
  return z;
}
/** บิต "ชั้นหลัง" ในแผนที่โซน: จุดนี้ของชิ้นวาดหลังตัว/ผม (เช่น ผ้าคลุมด้านหลัง) · ค่าโซนจริง = v & ZONE_VALUE_MASK */
export const ZONE_BACK = 0x80, ZONE_VALUE_MASK = 0x7f;
export const zoneOf = (v: number) => v & ZONE_VALUE_MASK;
/** มีโซนนี้ไหม (ไม่สนบิตชั้นหลัง) */
export const zoneHas = (z: Uint8Array | null | undefined, v: ZoneValue) => { if (!z) return false; for (let i = 0; i < z.length; i++) if ((z[i] & ZONE_VALUE_MASK) === v) return true; return false; };
/** มีจุดชั้นหลังไหม */
export const zoneHasBack = (z: Uint8Array | null | undefined) => { if (!z) return false; for (let i = 0; i < z.length; i++) if (z[i] & ZONE_BACK) return true; return false; };
/** ใส่ค่าโซนใหม่ แต่คงบิตชั้นหลังเดิม */
export const withZone = (old: number, v: number) => (old & ZONE_BACK) | (v & ZONE_VALUE_MASK);
/** แผนที่ใหม่ (เช่น แบ่งโซนอัตโนมัติใหม่) แต่คงชั้นหลังจากแผนที่เดิม */
export function keepBack(next: Uint8Array, prev: Uint8Array | null | undefined): Uint8Array {
  if (!prev || prev.length !== next.length) return next;
  for (let i = 0; i < next.length; i++) next[i] = (next[i] & ZONE_VALUE_MASK) | (prev[i] & ZONE_BACK);
  return next;
}
export const hasZone = (z: Uint8Array | null | undefined, v: ZoneValue) => zoneHas(z, v);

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
export function tintZones(d: Px, z: Uint8Array, o: { main: string; dark?: number; skin: string; c2?: string; c3?: string; flat?: boolean; /** ชิ้นแบบสีคีย์/สีสำเร็จ: ระบายเทียบความสว่างกับสีคีย์ */ keyed?: boolean }) {
  if (o.keyed) { tintKeyed(d, z, o); return; }
  const orig = Uint8ClampedArray.from(d);
  const layer = (hex: string | null) => {
    if (!hex) return null;
    const c = Uint8ClampedArray.from(orig);
    if (o.flat) tintFlat(c, hex); else tintHair(c, hex);
    return c;
  };
  const used = new Set(Array.from(z, (v) => v & ZONE_VALUE_MASK));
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
    const s = L[z[p] & ZONE_VALUE_MASK] ?? orig, i = p * 4;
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

// ── โหมดสีคีย์ / สีสำเร็จ ─────────────────────────────────────────────────────────────
export type ColourMode = "key" | "finished";
export const isColourMode = (v: unknown): v is ColourMode => v === "key" || v === "finished";
/** สีคีย์ที่บอก AI ใน prompt (AI วาดไม่ตรงเป๊ะ → แยกด้วยช่วงสี) */
export const KEY_COLORS = { main: "#D4D4D4", c2: "#29B6F6", c3: "#E040FB", skin: "#FFCCAA" } as const;
const lumOf = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
/** สี → [hue 0-360, sat 0-1 (แบบ HSV), value 0-1] */
function hsv(r: number, g: number, b: number): [number, number, number] {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60; if (h < 0) h += 360;
  return [h, mx ? d / mx : 0, mx / 255];
}
const near = (r: number, g: number, b: number, hex: string, tol: number) => { const k = hexToRgb(hex); return Math.abs(r - k[0]) + Math.abs(g - k[1]) + Math.abs(b - k[2]) <= tol; };
/** จุดนี้ตรงสีคีย์ไหน · -1 = เส้นขอบเข้ม/โปร่ง (คงเดิม ไม่เตือน) · null = ไม่ตรงอะไรเลย */
export function keyZoneOf(r: number, g: number, b: number, a: number): ZoneValue | -1 | null {
  if (a < 24) return -1;
  const l = lumOf(r, g, b);
  if (l < 70) return -1;
  const [h, sv, v] = hsv(r, g, b);
  if (sv < 0.14) return ZONE_MAIN;
  if (sv >= 0.25 && h >= 180 && h <= 218) return ZONE_2;
  if (sv >= 0.25 && h >= 270 && h <= 330) return ZONE_3;
  if (h >= 5 && h <= 45 && sv >= 0.12 && sv <= 0.62 && v >= 0.55) return ZONE_SKIN;
  return null;
}
/** โหมดสีคีย์: เทา → สีหลัก · ฟ้า → สีที่ 2 · ม่วงชมพู → สีที่ 3 · พีช → ผิว · เส้นเข้ม/ไม่ตรง → คงเดิม */
export function keyZones(d: Px): Uint8Array {
  const n = d.length / 4, z = new Uint8Array(n);
  for (let p = 0; p < n; p++) { const i = p * 4, k = keyZoneOf(d[i], d[i + 1], d[i + 2], d[i + 3]); if (k !== null && k > 0) z[p] = k; }
  return z;
}
/** จุดทึบที่ยังเป็น "คงเดิม" แต่สีไม่ใช่เส้นขอบ/สีคีย์ → 1 (ให้คนแก้ด้วยไม้กายสิทธิ์) */
export function keyUnmatched(d: Px, z: Uint8Array | null): Uint8Array {
  const n = d.length / 4, w = new Uint8Array(n);
  for (let p = 0; p < n; p++) { if (z && z[p] & ZONE_VALUE_MASK) continue; const i = p * 4; if (keyZoneOf(d[i], d[i + 1], d[i + 2], d[i + 3]) === null) w[p] = 1; }
  return w;
}
/** โหมดสีสำเร็จ: หาเฉพาะผิว (ใกล้สีพีช หรือโทนผิว แบบระวัง) → ผิว · ที่เหลือคงเดิม */
export function finishedZones(d: Px): Uint8Array {
  const n = d.length / 4, z = new Uint8Array(n);
  for (let p = 0; p < n; p++) {
    const i = p * 4, r = d[i], g = d[i + 1], b = d[i + 2];
    if (d[i + 3] < 24 || lumOf(r, g, b) < 90) continue;
    const [h, sv, v] = hsv(r, g, b);
    if (near(r, g, b, KEY_COLORS.skin, 60) || (h >= 10 && h <= 38 && sv >= 0.14 && sv <= 0.5 && v >= 0.7 && r > g && g > b)) z[p] = ZONE_SKIN;
  }
  return z;
}
/** แบ่งโซนอัตโนมัติตามโหมดสีของชิ้น (ไม่มีโหมด = แบบเดิม) */
export function autoZonesFor(d: Px, mode: "cloth" | "hair" | "flat", colour?: ColourMode | null, w = 362): Uint8Array {
  return colour === "key" ? keyZones(d) : colour === "finished" ? finishedZones(d) : autoZones(d, mode, w);
}
/** ระบายแบบเก็บความสว่าง: สีใหม่ × (ความสว่างจุดนี้ ÷ ความสว่างสีคีย์) · สว่างกว่าคีย์ = ไล่ไปทางขาว */
function shade(t: [number, number, number], l: number, lk: number): [number, number, number] {
  const f = l / lk;
  if (f <= 1) return [t[0] * f, t[1] * f, t[2] * f];
  const k = Math.min(1, ((f - 1) * lk) / Math.max(1, 255 - lk));
  return [t[0] + (255 - t[0]) * k, t[1] + (255 - t[1]) * k, t[2] + (255 - t[2]) * k];
}
function tintKeyed(d: Px, z: Uint8Array, o: { main: string; dark?: number; skin: string; c2?: string; c3?: string }) {
  const L = (hex: string) => { const k = hexToRgb(hex); return lumOf(k[0], k[1], k[2]); };
  const tgt: ([number, number, number] | null)[] = [null, o.main ? hexToRgb(o.main) : null, o.main ? hexToRgb(darkerHex(o.main, o.dark)) : null, hexToRgb(o.skin), o.c2 ? hexToRgb(o.c2) : null, o.c3 ? hexToRgb(o.c3) : null];
  const lk = [1, L(KEY_COLORS.main), L(KEY_COLORS.main), L(KEY_COLORS.skin), L(KEY_COLORS.c2), L(KEY_COLORS.c3)];
  const n = Math.min(z.length, d.length / 4);
  for (let p = 0; p < n; p++) {
    const zv = z[p] & ZONE_VALUE_MASK, t = tgt[zv]; if (!t) continue;
    const i = p * 4, c = shade(t, lumOf(d[i], d[i + 1], d[i + 2]), lk[zv]);
    d[i] = Math.round(c[0]); d[i + 1] = Math.round(c[1]); d[i + 2] = Math.round(c[2]);
  }
}
