/**
 * 🎬 ตัวหนังสือขยับ — กติกา 4 ท่า (เวลา · จังหวะเสียง · การจัดวาง) ไม่แตะเบราว์เซอร์ · ตัววาด app/tasks/studio/lettering/move-render.ts
 */
import type { SfxEvent } from "@/lib/promo-video/sfx";

export const MOVE_SEC = 4;
export type MoveKey = "write" | "shine" | "pop" | "neon";
export const MOVES: { key: MoveKey; th: string; en: string }[] = [
  { key: "write", th: "เขียนทีละตัว", en: "Written in" }, { key: "shine", th: "แสงวิ่งผ่าน", en: "Light sweep" }, { key: "pop", th: "เด้งเข้ามา", en: "Pop in" }, { key: "neon", th: "นีออนกระพริบ", en: "Neon flicker" },
];
export type MoveSize = "4x5" | "1x1";
export const MOVE_SIZES: Record<MoveSize, { w: number; h: number; th: string; en: string }> = { "4x5": { w: 1080, h: 1350, th: "แนวตั้ง", en: "Portrait" }, "1x1": { w: 1080, h: 1080, th: "จัตุรัส", en: "Square" } };
const c01 = (v: number) => Math.max(0, Math.min(1, v));

/** เขียน: บรรทัดที่ i จาก n เขียนไปแล้วกี่ส่วน (ครบทุกบรรทัดที่ 1.9 วิ) */
export const writeAt = (t: number, i: number, n: number): number => { const x = c01(((t - 0.15) / 1.75) * n - i); return x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2; };
/** เด้ง: ขนาด 0 → เกินนิดหนึ่ง → 1 */
export function popAt(t: number): { k: number; a: number } {
  const p = c01((t - 0.1) / 0.75);
  return { k: p <= 0 ? 0 : p >= 1 ? 1 : Math.max(0.02, 1 - 2 ** (-9 * p) * Math.cos(p * 13)), a: c01(p * 5) };
}
/** นีออน: ติด ๆ ดับ ๆ ตอนเปิด แล้วสั่นเบา ๆ อีกครั้งกลางคลิป */
export const neonAt = (t: number): number => { const flips = [0.15, 0.25, 0.5, 0.58, 0.85].filter((x) => t >= x).length; return t < 0.85 ? (flips % 2 ? 1 : 0.1) : t > 2.6 && t < 2.68 ? 0.45 : 1; };
/** แสง: กลางลำแสง 0–1 ของความกว้าง (วิ่ง 2 รอบ) · นอกช่วง = null */
export const shineAt = (t: number): number | null => { const u = (t % 2) / 1.3; return u > 1 ? null : -0.2 + 1.4 * u; };
export function moveSounds(m: MoveKey, lines: number): SfxEvent[] {
  if (m === "write") return Array.from({ length: lines }, (_, i) => ({ t: 0.15 + (1.75 / lines) * i, kind: "whoosh" as const }));
  if (m === "shine") return [{ t: 0.5, kind: "ding" }, { t: 2.5, kind: "ding" }];
  return m === "pop" ? [{ t: 0.15, kind: "pop" }] : [{ t: 0.15, kind: "thud" }, { t: 0.5, kind: "thud" }, { t: 0.85, kind: "ding" }];
}
/** กรอบตัวหนังสือบนผืน: กว้าง 80% สูงไม่เกิน 46% (จัตุรัส 62%) · มีรูปพื้นหลังแนวตั้ง = อยู่ช่วงบน ไม่ทับสินค้า */
export function moveRect(size: MoveSize, art: { width: number; height: number }, o: { pct: number; y: number; photo: boolean }) {
  const { w: W, h: H } = MOVE_SIZES[size], k = Math.min((W * 0.8) / art.width, (H * (size === "1x1" ? 0.62 : 0.46)) / art.height) * (o.pct / 100), w = art.width * k, h = art.height * k;
  const cy = H * (size === "4x5" && o.photo ? 0.28 : 0.5) + (H * o.y) / 100;
  return { x: (W - w) / 2, y: cy - h / 2, w, h };
}
/** แยกบรรทัดจากปริมาณหมึกต่อแถว: แถวว่างกลางภาพ = รอยต่อ 2 บรรทัด · ไม่ว่างจริง = ชิ้นเดียว · คืนช่วง 0–1 */
export function bandsOf(rows: readonly number[]): [number, number][] {
  const n = rows.length, lo = Math.floor(n * 0.2), hi = Math.ceil(n * 0.8), max = Math.max(...rows, 1);
  let at = -1;
  for (let i = lo; i < hi; i++) if (rows[i] <= max * 0.05 && (at < 0 || rows[i] < rows[at] || (rows[i] === rows[at] && Math.abs(i - n / 2) < Math.abs(at - n / 2)))) at = i;
  return at < 0 ? [[0, 1]] : [[0, at / n], [at / n, 1]];
}
