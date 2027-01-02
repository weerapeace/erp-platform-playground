/** 🧰 ตัวช่วยวาดตัวหนังสือแต่ง: วัดคำ จัด 2 บรรทัด สี (ใช้ร่วมกันใน lettering-art.ts และ lettering-metal.ts) */
import { cssFontOf, type FontRoleKey } from "@/lib/studio-lettering";

export type C = CanvasRenderingContext2D;
export type L = { t: string; f: string; w: number; h: number; l: number; u: number };
export const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const cx2 = (c: HTMLCanvasElement) => { const g = c.getContext("2d"); if (!g) throw new Error("canvas"); return g; };
export const font = (r: FontRoleKey, t: string, s: number) => { return cssFontOf(r, t, s); };
let probe: C | null = null;
/** คำ → ขนาดที่พอดีกรอบ w×h (วัดจากหมึกจริง) */
export function fit(t: string, r: FontRoleKey, w: number, h: number): L {
  probe ??= cx2(mk(4, 4)); probe.font = font(r, t, 200);
  const m = probe.measureText(t), W = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight), H = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent), k = Math.min(w / W, h / H);
  return { t, f: font(r, t, 200 * k), w: W * k, h: H * k, l: m.actualBoundingBoxLeft * k, u: m.actualBoundingBoxAscent * k };
}
export const at = (o: L, x: number, y: number) => [x - o.w / 2 + o.l, y - o.h / 2 + o.u] as const;
export const put = (c: C, o: L, x: number, y: number, fill: string | CanvasGradient | CanvasPattern) => { c.font = o.f; c.fillStyle = fill; c.fillText(o.t, ...at(o, x, y)); };
export const line = (c: C, o: L, x: number, y: number, w: number, color: string | CanvasGradient) => { c.font = o.f; c.lineJoin = "round"; c.lineWidth = w; c.strokeStyle = color; c.strokeText(o.t, ...at(o, x, y)); };

// ─── สี ───
export const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const mix = (a: string, b: string, k: number) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("")}`; };
export const dark = (h: string, k = 0.45) => mix(h, "#14060a", k), light = (h: string, k = 0.45) => mix(h, "#ffffff", k);
export const lum = (h: string) => { const [r, g, b] = rgb(h); return 0.299 * r + 0.587 * g + 0.114 * b; };
export const on = (h: string) => (lum(h) > 150 ? "#8f1017" : "#ffffff");
/** สีคู่: หมุนวงสี */
export function spin(h: string, deg: number): string {
  const [r, g, b] = rgb(h).map((v) => v / 255), x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const H = ((d ? (x === r ? ((g - b) / d) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0) + deg + 720) % 360, q = s * Math.min(l, 1 - l);
  const f = (k: number) => { const z = (k + H / 30) % 12; return Math.round(255 * (l - q * Math.max(-1, Math.min(z - 3, 9 - z, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
export const rand = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const goldOf = (c: C, u: number) => { const g = c.createLinearGradient(0, -u * 0.3, 0, u * 0.3); [["0", "#fff3c0"], ["0.35", "#e3b954"], ["0.5", "#fbe9a8"], ["0.75", "#c08a2c"], ["1", "#f4d888"]].forEach(([p, v]) => g.addColorStop(Number(p), v)); return g; };
export const poly = (c: C, p: number[][]) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
export const rr = (c: C, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

/** สองบรรทัดซ้อนกันกึ่งกลาง: คืนคำและตำแหน่ง y */
export function stack(a: string, b: string, ra: FontRoleKey, rb: FontRoleKey, w: number, ha: number, hb: number, gap: number, wa = w) {
  const A = a ? fit(a, ra, wa, ha) : null, B = fit(b, rb, w, a ? hb : hb * 1.25), T = (A ? A.h + gap : 0) + B.h;
  return { A, B, ya: A ? -T / 2 + A.h / 2 : 0, yb: T / 2 - B.h / 2, T };
}
export type Art = (c: C, u: number, a: string, b: string, m: string) => void;
export const both = (s: ReturnType<typeof stack>, fn: (o: L, y: number, top: boolean) => void) => { if (s.A) fn(s.A, s.ya, true); fn(s.B, s.yb, false); };
/** ประกาย 4 แฉก */
export function spark(c: C, x: number, y: number, r: number) { c.beginPath(); for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2; c.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r); c.quadraticCurveTo(x, y, x + Math.cos(t + Math.PI / 2) * r, y + Math.sin(t + Math.PI / 2) * r); } c.fill(); }
