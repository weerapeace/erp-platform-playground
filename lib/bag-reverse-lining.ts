/**
 * 🧵 ซับในที่ปรับแยกจากผ้านอก → หน้าตาใน 3 มิติ (สูตรบริสุทธิ์ ใช้ทั้งซองฝาปิดและทรงอื่น)
 *   ซับใหญ่กว่า = ผ้าเหลือ ย่นเข้าด้านในเป็นคลื่น ความยาวคลื่นรวมเท่ากับผ้าที่เหลือจริง
 *   ซับเล็กกว่า = ตึง ลอยห่างจากผ้านอก: แคบกว่า = ดึงเข้าหากลาง · เตี้ยกว่า = ก้นซับลอย (เย็บติดที่ปาก)
 *   ขนาดเท่ากัน = 0 พอดี ภาพเดิมไม่เปลี่ยน · เป็นภาพประมาณ ไม่ได้จำลองซับเป็นผ้าอีกผืน
 */
import { clamp, halfAt, type Plate } from "@/lib/bag-reverse";

/** in = ลึกเข้าด้านใน (ซม.) · dx = ขยับแนวนอน · up = ยกขึ้น */
export type LiningShift = { in: number; dx: number; up: number };
export const NO_SHIFT: LiningShift = { in: 0, dx: 0, up: 0 };
/** ผ้าเกิน extra บนความยาว size → คลื่นที่ยาวรวมเท่ากัน: y = A sin(2πx/λ) ยาวขึ้น ≈ (πA/λ)² ของความยาว */
export function ripple(extra: number, size: number) { const wave = clamp(size / 6, 2.4, 9), q = Math.max(0, extra) / Math.max(1, size); return { wave, amp: Math.min(1.8, (wave / Math.PI) * Math.sqrt(q)) }; }
const lap = (amp: number, pos: number, wave: number, slant: number, fade: number) => amp * fade * (1 + Math.cos((2 * Math.PI * pos) / wave + slant));

/**
 * u = -1 ซ้าย … 1 ขวา · v = 0 ก้น … 1 ปาก · kind: flat = หน้าหลังแบน · tub = ผืนโค้งรอบถัง · barrel = ผืนโค้งรอบกระบอกนอน
 * room = ลึกเข้าได้มากสุด (กันทะลุอีกฝั่ง)
 */
export function plateFit(out: Plate, lin: Plate, kind: "flat" | "tub" | "barrel", room: number): (u: number, v: number) => LiningShift {
  const dh = lin.h - out.h, same = Math.abs(dh) < 0.01 && [0, 0.25, 0.5, 0.75, 1].every((v) => Math.abs(halfAt(lin, v * lin.h) - halfAt(out, v * out.h)) < 0.01); if (same) return () => NO_SHIFT;
  const tall = ripple(dh, out.h), max = Math.max(0.1, room);
  return (u, v) => {
    const W = 2 * halfAt(out, v * out.h), dw = 2 * halfAt(lin, v * lin.h) - W, a = Math.abs(u), side = 1 - a ** 6, mouth = 1 - v ** 6, wide = ripple(dw, W); let d = 0, dx = 0, up = 0;
    if (dw > 0.01) d += lap(wide.amp, (u * W) / 2, wide.wave, 1.7 * Math.sin(v * 3), side);
    if (dh > 0.01) d += lap(tall.amp, v * out.h, tall.wave, 1.3 * Math.sin(u * 2.6), mouth * side);
    if (dw < -0.01) { if (kind === "tub") d += -dw / Math.PI; else { dx = (u * dw) / 2; if (kind === "flat") d += -dw * 0.3 * a ** 4; } }
    if (dh < -0.01) { if (kind === "barrel") d += -dh / Math.PI; else up = Math.min(out.h * 0.5, -dh) * (1 - v); }
    return { in: Math.min(max, d), dx, up };
  };
}
/** แถบข้าง+ก้น: t = 0–1 ตามยาว · w = 0–1 ตามลึก */
export function stripFit(len: number, linLen: number, dep: (t: number) => number, linDep: (t: number) => number, room: number): (t: number, w: number) => number {
  const dl = linLen - len, long = ripple(dl, len), max = Math.max(0.1, room); if (Math.abs(dl) < 0.01 && [0, 0.5, 1].every((t) => Math.abs(linDep(t) - dep(t)) < 0.01)) return () => 0;
  return (t, w) => { const D = dep(t), dd = linDep(t) - D, a = Math.abs(2 * w - 1), end = 1 - Math.abs(2 * t - 1) ** 8, deep = ripple(dd, D); let d = 0; if (dl > 0.01) d += lap(long.amp, t * len, long.wave, 1.2 * w, end * (1 - a ** 4)); if (dd > 0.01) d += deep.amp * 2 * end * (1 - a * a); if (dl < -0.01) d += Math.min(2.5, -dl * 0.16) * end; if (dd < -0.01) d += -dd * 0.25 * end; return Math.min(max, d); };
}
