/**
 * 🎬 เทมเพลตภาพขยับ "กำลังโหลด → เฉลย" (we love THIS) — กติกา: จัดวาง 3–6 ใบ · เวลา · ค่าที่บันทึก
 *   ตัววาด app/tasks/studio/ps-templates/reveal-render.ts · หน้า motion-tab.tsx · คู่มือ docs/studio-psd-templates.md
 *   งานเก็บในตารางสตูดิโอวิดีโอ (erp_promo_video_projects · template_key = REVEAL_KEY) ไม่มีตารางใหม่
 */
import type { PromoItem } from "@/lib/promo-video/types";

export const REVEAL_KEY = "load_reveal";
export const REVEAL_MIN = 3, REVEAL_MAX = 6;
export type RevealSize = "3x4" | "9x16";
/** ช่องวาง: x,y = กลางรูป · m = ด้านยาวสุด (หน่วยบนผืนกว้าง 1080) */
export type RevealSlot = [number, number, number];
/** cy = กลางแถบโหลด/คำ · brandY = เส้นฐานชื่อแบรนด์ · 9:16 เว้นบน 200 ล่าง 340 ที่ปุ่มของแอปบัง */
export const REVEAL_SIZES: Record<RevealSize, { w: number; h: number; cy: number; brandY: number; th: string; en: string; slots: Record<number, RevealSlot[]> }> = {
  "3x4": { w: 1080, h: 1440, cy: 739, brandY: 1396, th: "โพสต์", en: "Post", slots: {
    3: [[540, 300, 430], [270, 1085, 430], [810, 1110, 430]],
    4: [[300, 300, 400], [790, 340, 400], [290, 1090, 400], [785, 1130, 400]],
    5: [[327, 322, 375], [838, 418, 360], [212, 705, 345], [858, 868, 365], [478, 1092, 375]],
    6: [[300, 270, 350], [790, 330, 350], [205, 700, 330], [868, 760, 330], [330, 1130, 350], [770, 1175, 350]],
  } },
  "9x16": { w: 1080, h: 1920, cy: 899, brandY: 1566, th: "สตอรี่ / Reels", en: "Story / Reels", slots: {
    3: [[540, 440, 500], [285, 1255, 470], [795, 1265, 470]],
    4: [[310, 440, 440], [775, 490, 440], [300, 1235, 440], [780, 1290, 440]],
    5: [[318, 378, 430], [806, 500, 410], [208, 866, 390], [868, 1036, 390], [460, 1300, 410]],
    6: [[290, 420, 390], [790, 500, 390], [208, 850, 385], [870, 930, 385], [310, 1290, 380], [765, 1335, 380]],
  } },
};
export const slotsFor = (size: RevealSize, n: number): RevealSlot[] => REVEAL_SIZES[size].slots[clampN(n)];
export const clampN = (n: unknown): number => Math.max(REVEAL_MIN, Math.min(REVEAL_MAX, Math.round(Number(n)) || 5));

/** กว้างสุดของคำ: 5–6 ใบมีกระเป๋าขนาบ = แคบ · 3–4 ใบ แถวกลางว่าง = กว้างได้ */
export const textMaxW = (n: number): number => (n <= 4 ? 820 : 254);

/** ขนาดรูปในช่อง: ด้านยาวไม่เกิน m และพื้นที่ไม่เกินเพดาน → ทรงสูง/ทรงกว้าง/ทรงจัตุรัสดูใหญ่พอกัน */
export function fitBag(w: number, h: number, m: number): { w: number; h: number } {
  if (!(w > 0) || !(h > 0)) return { w: m, h: m };
  const k = Math.min(m / Math.max(w, h), Math.sqrt((0.74 * m * m) / (w * h)));
  return { w: w * k, h: h * k };
}

/* ───────── เวลา (วินาที) ───────── */
export const REVEAL_TIME = { load: 2.4, step: 0.17, bag: 0.57, back: 0.4 };
/** โหลดเป็นจังหวะเหมือนของจริง ไม่วิ่งเท่ากันตลอด */
const STEPS: [number, number][] = [[0, 0.06], [0.27, 0.17], [0.6, 0.26], [0.9, 0.45], [1.23, 0.55], [1.57, 0.76], [1.9, 0.88], [2.17, 1]];
const c1 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - c1(x)) ** 3;
const smooth = (x: number) => { const u = c1(x); return u * u * (3 - 2 * u); };
export const revealEnd = (hold: number) => 4.1 + hold;
export const revealDuration = (hold: number) => revealEnd(hold) + REVEAL_TIME.back;
/** ภาพนิ่ง = ทุกอย่างขึ้นครบแล้ว */
export const revealStill = (hold: number) => 4.1 + hold / 2;

export type RevealFrame = { bags: { blur: number; spin: number }[]; bar: number; barAlpha: number; w1: number; w2: number; big: number; text: number };
/** ค่าทุกชิ้น ณ เวลา t · blur 0–1 · spin/barAlpha/text = ความทึบ · w1/w2/big = ความคืบหน้าของคำ */
export function revealFrame(t: number, n: number, hold: number): RevealFrame {
  const E = revealEnd(hold), back = smooth((t - E) / REVEAL_TIME.back), { load, step, bag } = REVEAL_TIME;
  const bags = Array.from({ length: n }, (_, i) => { const a = t - load - i * step; return { blur: Math.max(1 - easeOut(a / bag), back), spin: Math.max(1 - c1(a / 0.23), back) }; });
  let bar = 0;
  for (const [at, v] of STEPS) if (t >= at) bar += (v - bar) * easeOut((t - at) / 0.23);
  if (back > 0) bar = 0.06;
  return { bags, bar, barAlpha: Math.max(1 - smooth((t - load) / 0.27), back), w1: smooth((t - 2.87) / 0.43), w2: smooth((t - 3.2) / 0.6), big: easeOut((t - 3.67) / 0.47), text: 1 - smooth((t - E) / 0.27) };
}
/** จังหวะเสียงประกอบ: ติ๊งทุกใบที่ชัดขึ้น · ป๊อปตอนคำใหญ่ขึ้น */
export const revealSounds = (n: number): { t: number; kind: "ding" | "pop" }[] =>
  [...Array.from({ length: n }, (_, i) => ({ t: REVEAL_TIME.load + i * REVEAL_TIME.step + 0.08, kind: "ding" as const })), { t: 3.72, kind: "pop" as const }].sort((a, b) => a.t - b.t);

/* ───────── งาน ───────── */
export type RevealSet = { n: number; blur: number; hold: number };
export const REVEAL_DEFAULT: RevealSet = { n: 5, blur: 19, hold: 3 };
export function cleanReveal(v: unknown): RevealSet {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, num = (x: unknown, a: number, b: number, d: number) => (typeof x === "number" && isFinite(x) ? Math.max(a, Math.min(b, Math.round(x * 10) / 10)) : d);
  return { n: clampN(o.n), blur: num(o.blur, 6, 34, REVEAL_DEFAULT.blur), hold: num(o.hold, 2, 6, REVEAL_DEFAULT.hold) };
}
export const EMPTY_ITEM: PromoItem = { sku_id: "", code: "", name: "", image_key: null, cutout_key: null };
/** เติมให้ครบ 6 ช่องเสมอ (ลดจำนวนใบแล้วเพิ่มกลับ รูปยังอยู่) */
export const sixItems = (l: PromoItem[]): PromoItem[] => Array.from({ length: REVEAL_MAX }, (_, i) => l[i] ?? EMPTY_ITEM);
export const itemKey = (x: PromoItem | undefined): string | null => x?.cutout_key || x?.image_key || null;
/** รูปที่เข้ามา count รูป ลงช่องไหน: รูปเดียว + เลือกช่องไว้ = ช่องนั้น · นอกนั้นลงช่องว่างตามลำดับ · ช่องไม่พอ = เพิ่มจำนวนใบ (สูงสุด 6) */
export function placeItems(items: PromoItem[], n: number, selected: number | null, count: number): { at: number[]; n: number } {
  if (count === 1 && selected !== null && selected < n) return { at: [selected], n };
  const empty = (k: number) => Array.from({ length: k }, (_, i) => i).filter((i) => !itemKey(items[i]));
  let k = n;
  while (empty(k).length < count && k < REVEAL_MAX) k++;
  return { at: empty(k).slice(0, count), n: k };
}
