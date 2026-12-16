/**
 * สตูดิโอวิดีโอโปรโมท — ท่าเข้า/ท่าออก "รายชิ้น" ของสินค้า (pure · ใช้ทั้งจอตัวอย่างและไฟล์ที่ส่งออก)
 *   เก็บในฉาก: PromoSceneData.item_fx[sku_id] = { in, out, out_at } — ไม่ใส่ = ตามท่าของฉาก
 *   in  = key ท่าโผล่ (หมวด in ใน motion-catalog หรือ "c:<id>") → SceneItem.fxIn (ตัววาดใช้แทนท่าของฉาก)
 *   out = key ท่าออก (หมวด out) · out_at = วินาทีในฉากที่เริ่มออก (ไม่ใส่ = ก่อนจบฉาก)
 *   ตัววาด (render.ts drawItem · template-engines.ts floatProduct) อ่าน SceneItem.exitPose ที่คิดไว้ต่อเฟรม
 *   คู่มือ docs/promo-video.md
 */
import type { PromoItemFx } from "./types";
import type { ResolvedMotion } from "./motions";

/** ท่าทางตอนออก: dx/dy เป็นเท่าของขนาดชิ้น · s = ย่อขยาย · a = ความทึบ · r = หมุน (เรเดียน) */
export type ItemExitPose = { dx: number; dy: number; s: number; a: number; r: number };
export type ItemExit = { motion: ResolvedMotion | null; start: number | null };

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeIn = (p: number) => p * p * p;
const DIRS: Record<string, [number, number]> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };

/** ความยาวท่าออกรายชิ้น (วินาที) */
export const itemExitLen = (m: ResolvedMotion | null) => 0.45 / (m?.speed || 1);
/** เวลาเริ่มออกจริง · ไม่ได้ตั้ง = ออกให้จบพอดีก่อนจบฉาก 0.05 วิ */
export function itemExitStart(ex: ItemExit, sceneEnd: number): number {
  const len = itemExitLen(ex.motion);
  const s = ex.start ?? sceneEnd - len - 0.05;
  return Math.max(0, Math.min(s, Math.max(0, sceneEnd - 0.05)));
}

/** ท่าทาง ณ ความคืบหน้า p (0-1) · ท่าที่ไม่รู้จัก = จางหาย */
export function itemOutPose(m: ResolvedMotion | null, p: number): ItemExitPose {
  const q = clamp(p), e = easeIn(q), k = m?.overshoot ?? 1;
  const base = m?.base ?? "out_fade";
  const dv = DIRS[m?.dir ?? ""] ?? [-1, 0];
  switch (base) {
    case "out_zoom": return { dx: 0, dy: 0, s: 1 + e * 1.8 * k, a: 1 - q, r: 0 };
    case "out_fly": return { dx: dv[0] * e * 4, dy: dv[1] * e * 4, s: 1, a: q > 0.75 ? 1 - (q - 0.75) / 0.25 : 1, r: e * 0.7 };
    case "out_shrink": return { dx: 0, dy: 0, s: 1 - e, a: 1, r: 0 };
    case "out_fall": return { dx: 0, dy: e * 4, s: 1, a: q > 0.8 ? 1 - (q - 0.8) / 0.2 : 1, r: e * 0.45 };
    default: return { dx: 0, dy: 0, s: 1, a: 1 - q, r: 0 };
  }
}

/** ท่าทางตอนออก ณ เวลา t · ยังไม่ถึงเวลาออก = null (วาดปกติ) */
export function itemExitPoseAt(ex: ItemExit | null | undefined, t: number, sceneEnd: number): ItemExitPose | null {
  if (!ex) return null;
  const s = itemExitStart(ex, sceneEnd);
  if (t < s) return null;
  return itemOutPose(ex.motion, (t - s) / itemExitLen(ex.motion));
}

/** ใช้ท่าทางตอนออกกับ ctx (เรียกหลัง translate ไปกลางชิ้น) · คืน false = มองไม่เห็นแล้ว ข้ามการวาด */
export function applyItemExit(ctx: CanvasRenderingContext2D, pose: ItemExitPose | null | undefined, size: number): boolean {
  if (!pose) return true;
  if (pose.a <= 0.001 || pose.s <= 0.001) return false;
  ctx.globalAlpha *= pose.a;
  if (pose.dx || pose.dy) ctx.translate(pose.dx * size, pose.dy * size);
  if (pose.r) ctx.rotate(pose.r);
  if (pose.s !== 1) ctx.scale(pose.s, pose.s);
  return true;
}

/** ค่าที่ผู้ใช้ตั้ง → พร้อมวาด (ไม่มีอะไรเลย = null ทั้งคู่) */
export function resolveItemFx(fx: PromoItemFx | undefined, resolveIn: (k: string) => ResolvedMotion | null, resolveOut: (k: string) => ResolvedMotion | null): { fxIn: ResolvedMotion | null; exit: ItemExit | null } {
  if (!fx) return { fxIn: null, exit: null };
  const fxIn = fx.in ? resolveIn(fx.in) : null;
  const out = fx.out ? resolveOut(fx.out) : null;
  const exit = fx.out || typeof fx.out_at === "number" ? { motion: out, start: typeof fx.out_at === "number" ? fx.out_at : null } : null;
  return { fxIn, exit };
}

/** ล้างค่าว่างทิ้ง (ใช้ตอนบันทึกจากแผงสินค้า) · ว่างหมด = undefined */
export function cleanItemFx(fx: PromoItemFx | undefined): PromoItemFx | undefined {
  if (!fx) return undefined;
  const o: PromoItemFx = {};
  if (fx.in) o.in = fx.in;
  if (fx.out) o.out = fx.out;
  if (typeof fx.out_at === "number" && isFinite(fx.out_at) && fx.out_at >= 0) o.out_at = Math.round(fx.out_at * 100) / 100;
  return Object.keys(o).length ? o : undefined;
}

/** ตั้งค่าของชิ้นเดียวในฉาก → item_fx ใหม่ (ว่างหมด = undefined) */
export function setItemFx(all: Record<string, PromoItemFx> | undefined, skuId: string, fx: PromoItemFx | undefined): Record<string, PromoItemFx> | undefined {
  const next = { ...(all ?? {}) };
  const c = cleanItemFx(fx);
  if (c) next[skuId] = c; else delete next[skuId];
  return Object.keys(next).length ? next : undefined;
}
