/**
 * 🎨 ตัววาดสไตล์ "รูปทรง + ตัวหนังสือ" และรูปประกอบ — รายชื่ออยู่ที่ lib/studio-lettering-styles.ts
 *   ทุกตัววาดรอบจุด 0,0 · u = ความกว้างหลัก · a = บรรทัดบน · b = บรรทัดเด่น (มีบรรทัดเดียว = b)
 */
import { fontFor, type FontRoleKey } from "@/lib/studio-lettering";

type C = CanvasRenderingContext2D;
type L = { t: string; f: string; w: number; h: number; l: number; u: number };
const mk = (w: number, h: number) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const cx2 = (c: HTMLCanvasElement) => { const g = c.getContext("2d"); if (!g) throw new Error("canvas"); return g; };
const font = (r: FontRoleKey, t: string, s: number) => { const [f, w] = fontFor(r, t); return `${w} ${s}px "${f}"`; };
let probe: C | null = null;
/** คำ → ขนาดที่พอดีกรอบ w×h (วัดจากหมึกจริง) */
function fit(t: string, r: FontRoleKey, w: number, h: number): L {
  probe ??= cx2(mk(4, 4)); probe.font = font(r, t, 200);
  const m = probe.measureText(t), W = Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight), H = Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent), k = Math.min(w / W, h / H);
  return { t, f: font(r, t, 200 * k), w: W * k, h: H * k, l: m.actualBoundingBoxLeft * k, u: m.actualBoundingBoxAscent * k };
}
const at = (o: L, x: number, y: number) => [x - o.w / 2 + o.l, y - o.h / 2 + o.u] as const;
const put = (c: C, o: L, x: number, y: number, fill: string | CanvasGradient | CanvasPattern) => { c.font = o.f; c.fillStyle = fill; c.fillText(o.t, ...at(o, x, y)); };
const line = (c: C, o: L, x: number, y: number, w: number, color: string | CanvasGradient) => { c.font = o.f; c.lineJoin = "round"; c.lineWidth = w; c.strokeStyle = color; c.strokeText(o.t, ...at(o, x, y)); };

// ─── สี ───
const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const mix = (a: string, b: string, k: number) => { const x = rgb(a), y = rgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, "0")).join("")}`; };
const dark = (h: string, k = 0.45) => mix(h, "#14060a", k), light = (h: string, k = 0.45) => mix(h, "#ffffff", k);
const lum = (h: string) => { const [r, g, b] = rgb(h); return 0.299 * r + 0.587 * g + 0.114 * b; };
const on = (h: string) => (lum(h) > 150 ? "#8f1017" : "#ffffff");
/** สีคู่: หมุนวงสี */
function spin(h: string, deg: number): string {
  const [r, g, b] = rgb(h).map((v) => v / 255), x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2, s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const H = ((d ? (x === r ? ((g - b) / d) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0) + deg + 720) % 360, q = s * Math.min(l, 1 - l);
  const f = (k: number) => { const z = (k + H / 30) % 12; return Math.round(255 * (l - q * Math.max(-1, Math.min(z - 3, 9 - z, 1)))).toString(16).padStart(2, "0"); };
  return `#${f(0)}${f(8)}${f(4)}`;
}
const rand = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const goldOf = (c: C, u: number) => { const g = c.createLinearGradient(0, -u * 0.3, 0, u * 0.3); [["0", "#fff3c0"], ["0.35", "#e3b954"], ["0.5", "#fbe9a8"], ["0.75", "#c08a2c"], ["1", "#f4d888"]].forEach(([p, v]) => g.addColorStop(Number(p), v)); return g; };
const poly = (c: C, p: number[][]) => { c.beginPath(); p.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
const rr = (c: C, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

/** สองบรรทัดซ้อนกันกึ่งกลาง: คืนคำและตำแหน่ง y */
function stack(a: string, b: string, ra: FontRoleKey, rb: FontRoleKey, w: number, ha: number, hb: number, gap: number, wa = w) {
  const A = a ? fit(a, ra, wa, ha) : null, B = fit(b, rb, w, a ? hb : hb * 1.25), T = (A ? A.h + gap : 0) + B.h;
  return { A, B, ya: A ? -T / 2 + A.h / 2 : 0, yb: T / 2 - B.h / 2, T };
}
type Art = (c: C, u: number, a: string, b: string, m: string) => void;
const both = (s: ReturnType<typeof stack>, fn: (o: L, y: number, top: boolean) => void) => { if (s.A) fn(s.A, s.ya, true); fn(s.B, s.yb, false); };

export const ART: Record<string, Art> = {
  tag(c, u, a, b, m) {
    c.rotate(-0.09); const w = u / 2, h = u * 0.29, n = u * 0.13;
    c.fillStyle = m; poly(c, [[-w + n, -h], [w, -h], [w, h], [-w + n, h], [-w, 0]]); c.fill();
    c.strokeStyle = on(m); c.lineWidth = u * 0.006; c.setLineDash([u * 0.02, u * 0.014]); const q = u * 0.025; poly(c, [[-w + n + q * 0.4, -h + q], [w - q, -h + q], [w - q, h - q], [-w + n + q * 0.4, h - q], [-w + q * 1.3, 0]]); c.stroke(); c.setLineDash([]);
    c.globalCompositeOperation = "destination-out"; c.beginPath(); c.arc(-w + n * 0.86, 0, u * 0.026, 0, 7); c.fill(); c.globalCompositeOperation = "source-over";
    const s = stack(a, b, "heavy", "heavy", u * 0.68, u * 0.13, u * 0.3, u * 0.035); both(s, (o, y) => put(c, o, u * 0.07, y, on(m)));
  },
  strike(c, u, a, b, m) {
    c.rotate(-0.04); const s = stack(a, b, "heavy", "heavy", u * 0.9, u * 0.14, u * 0.36, u * 0.055, u * 0.45);
    both(s, (o, y, top) => line(c, o, 0, y, u * (top ? 0.035 : 0.055), "#ffffff"));
    if (s.A) { put(c, s.A, 0, s.ya, "#4b3b3b"); c.lineCap = "round"; c.strokeStyle = m; c.lineWidth = u * 0.02; c.beginPath(); c.moveTo(-s.A.w * 0.6, s.ya + s.A.h * 0.3); c.lineTo(s.A.w * 0.6, s.ya - s.A.h * 0.3); c.stroke(); }
    put(c, s.B, 0, s.yb, m);
  },
  burst(c, u, a, b, m) {
    const star = (R: number, k: number, n = 20) => { c.beginPath(); for (let i = 0; i < n * 2; i++) { const r = i % 2 ? R * k : R, t = (i * Math.PI) / n; c.lineTo(Math.cos(t) * r, Math.sin(t) * r); } c.closePath(); };
    c.rotate(-0.1); c.fillStyle = dark(m); star(u * 0.52, 0.86); c.fill(); c.fillStyle = m; star(u * 0.49, 0.86); c.fill(); c.strokeStyle = light(m, 0.75); c.lineWidth = u * 0.008; c.beginPath(); c.arc(0, 0, u * 0.385, 0, 7); c.stroke();
    both(stack(a, b, "heavy", "heavy", u * 0.64, u * 0.13, u * 0.26, u * 0.035, u * 0.52), (o, y, top) => put(c, o, 0, y, top ? on(m) : lum(m) > 150 ? "#8f1017" : "#ffe14d"));
  },
  ticket(c, u, a, b, m) {
    c.rotate(-0.05); const w = u, h = u * 0.5, r = u * 0.045, x = u * 0.27;
    c.fillStyle = m; rr(c, -w / 2, -h / 2, w, h, u * 0.03); c.fill();
    c.globalCompositeOperation = "destination-out"; for (const [px, py] of [[x, -h / 2], [x, h / 2], [-w / 2, 0], [w / 2, 0]]) { c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); } c.globalCompositeOperation = "source-over";
    const k = on(m); c.strokeStyle = k; c.lineWidth = u * 0.008; c.setLineDash([u * 0.02, u * 0.016]); c.beginPath(); c.moveTo(x, -h / 2 + r * 1.5); c.lineTo(x, h / 2 - r * 1.5); c.stroke(); c.setLineDash([]);
    c.fillStyle = k; const R = rand(7); for (let y = -h * 0.33; y < h * 0.31;) { const t = u * (0.004 + R() * 0.011); c.fillRect(x + u * 0.07, y, u * 0.1, t); y += t + u * (0.006 + R() * 0.006); }
    c.translate(-u * 0.1, 0); both(stack(a, b, "heavy", "heavy", u * 0.6, u * 0.12, u * 0.24, u * 0.035), (o, y) => put(c, o, 0, y, k));
  },
  ribbon(c, u, a, b, m) {
    const B = fit(b, "heavy", u * 0.92, u * 0.42), d = dark(m, 0.55); c.translate(0, a ? -u * 0.08 : 0);
    for (let i = 7; i > 0; i--) { line(c, B, 0, (i * u) / 260, u * 0.012, d); put(c, B, 0, (i * u) / 260, d); } put(c, B, 0, 0, "#fff6e3");
    if (!a) return;
    c.translate(0, B.h / 2 + u * 0.035); c.rotate(-0.045); c.fillStyle = d;
    for (const s of [-1, 1]) { poly(c, [[s * u * 0.52, -u * 0.035], [s * u * 0.37, -u * 0.035], [s * u * 0.37, u * 0.125], [s * u * 0.52, u * 0.125], [s * u * 0.47, u * 0.045]]); c.fill(); }
    c.fillStyle = m; c.fillRect(-u * 0.43, -u * 0.08, u * 0.86, u * 0.165); put(c, fit(a, "heavy", u * 0.74, u * 0.105), 0, 0, on(m));
  },
  seal(c, u, a, b, m) {
    const R = u * 0.46; c.rotate(-0.08); c.fillStyle = m; c.beginPath(); for (let i = 0; i <= 144; i++) { const t = (i * Math.PI) / 72, r = R * (1 + 0.035 * Math.cos(t * 24)); c.lineTo(Math.cos(t) * r, Math.sin(t) * r); } c.fill();
    const k = on(m); c.strokeStyle = k; for (const [r, w] of [[0.9, 0.012], [0.85, 0.005]]) { c.lineWidth = u * w; c.beginPath(); c.arc(0, 0, R * r, 0, 7); c.stroke(); }
    const s = stack(a, b, "serif", "serif", u * 0.62, u * 0.11, u * 0.25, u * 0.05, u * 0.5); both(s, (o, y) => put(c, o, 0, y, k));
    c.fillStyle = k; for (const q of [-1, 1]) for (const x of [-1, 0, 1]) spark(c, x * u * 0.075, q * R * 0.68, u * (x ? 0.014 : 0.024));
  },
  stamp(c, u, a, b, m) {
    c.rotate(-0.12); const s = stack(a, b, "heavy", "heavy", u * 0.8, u * 0.13, u * 0.29, u * 0.04), h = s.T + u * 0.14;
    c.strokeStyle = m; c.lineWidth = u * 0.02; rr(c, -u * 0.48, -h / 2, u * 0.96, h, u * 0.035); c.stroke(); c.lineWidth = u * 0.006; rr(c, -u * 0.455, -h / 2 + u * 0.025, u * 0.91, h - u * 0.05, u * 0.02); c.stroke();
    both(s, (o, y) => put(c, o, 0, y, m));
    // หมึกไม่ทั่ว
    const R = rand(31); c.globalCompositeOperation = "destination-out"; for (let i = 0; i < 900; i++) { c.globalAlpha = 0.25 + R() * 0.6; c.beginPath(); c.arc((R() - 0.5) * u, (R() - 0.5) * h * 1.1, u * R() * R() * 0.007, 0, 7); c.fill(); }
  },
  speed(c, u, a, b, m) {
    c.transform(1, -0.09, -0.24, 1, 0, 0); const s = stack(a, b, "heavy", "heavy", u * 0.84, u * 0.15, u * 0.33, u * 0.035), g = c.createLinearGradient(-u * 0.4, 0, u * 0.45, 0); g.addColorStop(0, spin(m, 38)); g.addColorStop(1, m);
    both(s, (o, y) => { line(c, o, u * 0.012, y + u * 0.012, u * 0.04, dark(m, 0.8)); line(c, o, 0, y, u * 0.03, "#ffffff"); });
    const R = rand(11); c.lineCap = "round"; for (let i = 0; i < 9; i++) { const y = -s.T / 2 + (s.T * (i + 0.5)) / 9, x = -u * 0.44 - R() * u * 0.03, w = u * (0.05 + R() * 0.12); c.strokeStyle = i % 2 ? m : spin(m, 38); c.lineWidth = u * (0.006 + R() * 0.01); c.beginPath(); c.moveTo(x, y); c.lineTo(x - w, y); c.stroke(); }
    both(s, (o, y) => put(c, o, 0, y, g));
  },
  sticker(c, u, a, b, m) {
    c.rotate(-0.06); const s = stack(a, b, "heavy", "heavy", u * 0.92, u * 0.2, u * 0.34, u * 0.06);
    for (const [w, k] of [[0.085, dark(m, 0.85)], [0.048, "#ffffff"]] as const) both(s, (o, y) => line(c, o, 0, y, u * w, k)); both(s, (o, y, top) => put(c, o, 0, y, top || !a ? m : spin(m, 45)));
  },
  pop(c, u, a, b, m) {
    c.rotate(-0.05); const s = stack(a, b, "heavy", "heavy", u * 0.9, u * 0.18, u * 0.34, u * 0.07), d = dark(m, 0.6);
    for (let i = 16; i > 0; i--) both(s, (o, y) => { line(c, o, i * u * 0.0028, y + i * u * 0.0034, u * 0.018, d); });
    both(s, (o, y) => line(c, o, 0, y, u * 0.018, "#ffffff")); both(s, (o, y) => { const g = c.createLinearGradient(0, y - o.h / 2, 0, y + o.h / 2); g.addColorStop(0, light(m, 0.45)); g.addColorStop(0.55, m); g.addColorStop(1, dark(m, 0.15)); put(c, o, 0, y, g); });
  },
  neon(c, u, a, b, m) {
    const s = stack(a, b, "neon", "neon", u * 0.78, u * 0.17, u * 0.31, u * 0.07), k2 = spin(m, 215), h = s.T + u * 0.17;
    const glow = (k: string, fn: () => void) => { c.shadowColor = k; for (const q of [0.06, 0.03, 0.012]) { c.shadowBlur = u * q; fn(); } };
    both(s, (o, y, top) => { const k = top || !a ? m : k2; glow(k, () => put(c, o, 0, y, k)); c.shadowBlur = u * 0.004; put(c, o, 0, y, light(k, 0.88)); });
    glow(m, () => { c.strokeStyle = m; c.lineWidth = u * 0.011; rr(c, -u * 0.47, -h / 2, u * 0.94, h, u * 0.06); c.stroke(); }); c.shadowBlur = 0; c.strokeStyle = light(m, 0.7); c.lineWidth = u * 0.004; rr(c, -u * 0.47, -h / 2, u * 0.94, h, u * 0.06); c.stroke();
  },
  dots(c, u, a, b, m) {
    c.rotate(-0.07); const s = stack(a, b, "comic", "comic", u * 0.9, u * 0.2, u * 0.34, u * 0.06), k = "#17111f", p = mk(u * 0.022, u * 0.022), g = cx2(p);
    g.fillStyle = light(m, 0.25); g.fillRect(0, 0, p.width, p.height); g.fillStyle = mix(m, "#f0342c", 0.55); g.beginPath(); g.arc(p.width / 2, p.height / 2, p.width * 0.3, 0, 7); g.fill();
    both(s, (o, y) => { line(c, o, u * 0.02, y + u * 0.022, u * 0.045, k); line(c, o, 0, y, u * 0.045, k); line(c, o, 0, y, u * 0.018, "#ffffff"); });
    both(s, (o, y) => { put(c, o, 0, y, c.createPattern(p, "repeat") ?? m); });
  },
  retro(c, u, a, b, m) {
    const s = stack(a, b, "retro", "retro", u * 0.84, u * 0.19, u * 0.3, u * 0.09); c.rotate(-0.05);
    [[0.15, spin(m, -25)], [0.115, spin(m, 20)], [0.08, light(spin(m, 32), 0.3)], [0.045, "#fff6e0"]].forEach(([w, k]) => both(s, (o, y) => line(c, o, 0, y + u * (Number(w) - 0.045) * 0.25, u * Number(w), String(k)))); both(s, (o, y) => put(c, o, 0, y, dark(m, 0.35)));
  },
  chrome(c, u, a, b, m) {
    c.transform(1, 0, -0.1, 1, 0, 0); const s = stack(a, b, "heavy", "heavy", u * 0.9, u * 0.17, u * 0.33, u * 0.065);
    both(s, (o, y) => { line(c, o, 0, y + u * 0.008, u * 0.04, dark(m, 0.85)); const g0 = c.createLinearGradient(0, y - o.h / 2, 0, y + o.h / 2); g0.addColorStop(0, "#ffffff"); g0.addColorStop(1, dark(m, 0.3)); line(c, o, 0, y, u * 0.018, g0); });
    both(s, (o, y) => { const g = c.createLinearGradient(0, y - o.h / 2, 0, y + o.h / 2); ([[0, light(m, 0.9)], [0.3, m], [0.47, light(m, 0.95)], [0.52, dark(m, 0.7)], [0.72, m], [1, light(m, 0.92)]] as const).forEach(([p, k]) => g.addColorStop(p, k)); put(c, o, 0, y, g); });
    c.fillStyle = "#ffffff"; spark(c, s.B.w * 0.44, s.yb - s.B.h * 0.42, u * 0.06); spark(c, -s.B.w * 0.46, s.yb + s.B.h * 0.3, u * 0.035);
  },
  echo(c, u, a, b, m) {
    const B = fit(b, "heavy", u * 0.95, u * 0.24), st = B.h * 0.34; for (const i of [-2, 2, -1, 1]) { c.globalAlpha = Math.abs(i) === 2 ? 0.45 : 0.85; line(c, B, 0, i * st, u * 0.007, m); } c.globalAlpha = 1;
    c.globalCompositeOperation = "destination-out"; put(c, B, 0, 0, "#000"); c.globalCompositeOperation = "source-over"; put(c, B, 0, 0, m);
    if (a) put(c, fit(a, "sign2", u * 0.66, u * 0.13), 0, -B.h / 2 - st * 2 - u * 0.09, m);
  },
  swipe(c, u, a, b, m) {
    c.rotate(-0.06); const s = stack(a, b, "brush", "brush", u * 0.8, u * 0.16, u * 0.27, u * 0.045), h = s.T + u * 0.13, R = rand(5);
    c.lineCap = "round"; c.strokeStyle = m; for (let i = 0; i < 70; i++) { const y = -h / 2 + (h * i) / 69, e = 1 - Math.abs(y / h) * 0.25; c.lineWidth = (h / 69) * (0.9 + R() * 1.4); c.globalAlpha = 0.9 + R() * 0.1; c.beginPath(); c.moveTo(-u * (0.44 + R() * 0.08) * e, y + u * 0.015); c.quadraticCurveTo(0, y - u * 0.02, u * (0.42 + R() * R() * 0.18) * e, y); c.stroke(); }
    c.globalAlpha = 1; both(s, (o, y) => put(c, o, 0, y, on(m)));
  },
  puffy(c, u, a, b, m) {
    c.rotate(-0.05); const s = stack(a, b, "round", "round", u * 0.84, u * 0.2, u * 0.34, u * 0.085);
    both(s, (o, y) => { c.save(); c.shadowColor = `${dark(m, 0.5)}66`; c.shadowBlur = u * 0.025; c.shadowOffsetY = u * 0.02; line(c, o, 0, y, u * 0.06, dark(m, 0.22)); c.restore(); });
    both(s, (o, y) => { line(c, o, 0, y - u * 0.003, u * 0.05, m); line(c, o, 0, y - u * 0.006, u * 0.03, light(m, 0.18)); put(c, o, 0, y - u * 0.008, light(m, 0.34)); });
    // แสงขาวบนขอบบนของตัว
    const t = mk(u * 1.1, u), g = cx2(t); g.translate(t.width / 2, t.height / 2); both(s, (o, y) => line(g, o, 0, y - u * 0.006, u * 0.022, "#fff")); g.globalCompositeOperation = "destination-out"; both(s, (o, y) => { line(g, o, u * 0.004, y + u * 0.005, u * 0.025, "#000"); put(g, o, u * 0.004, y + u * 0.005, "#000"); }); c.globalAlpha = 0.95; c.drawImage(t, -t.width / 2, -t.height / 2); c.globalAlpha = 1;
  },
  bubble(c, u, a, b, m) {
    const s = stack(a, b, "comic", "comic", u * 0.72, u * 0.16, u * 0.27, u * 0.05), h = s.T + u * 0.17, body = (x: number, y: number) => { c.beginPath(); c.ellipse(x, y, u * 0.49, h * 0.64, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - u * 0.24, y + h * 0.45); c.lineTo(x - u * 0.33, y + h * 0.95); c.lineTo(x - u * 0.06, y + h * 0.58); c.closePath(); c.fill(); };
    c.rotate(-0.04); c.fillStyle = m; body(u * 0.02, u * 0.024); c.strokeStyle = dark(m, 0.7); c.lineWidth = u * 0.03; c.lineJoin = "round"; c.beginPath(); c.ellipse(0, 0, u * 0.49, h * 0.64, 0, 0, 7); c.stroke(); poly(c, [[-u * 0.24, h * 0.45], [-u * 0.33, h * 0.95], [-u * 0.06, h * 0.58]]); c.stroke(); c.fillStyle = "#ffffff"; body(0, 0);
    both(s, (o, y, top) => put(c, o, 0, y, top ? dark(m, 0.7) : m));
  },
  candy(c, u, a, b, m) {
    c.rotate(-0.05); const s = stack(a, b, "round", "round", u * 0.88, u * 0.2, u * 0.33, u * 0.07), g = c.createLinearGradient(-u * 0.45, 0, u * 0.45, 0); [0, 60, 130, 200].forEach((d, i) => g.addColorStop(i / 3, mix(spin(m, d), "#ffffff", 0.08)));
    both(s, (o, y) => { c.save(); c.shadowColor = "#5a2a5a55"; c.shadowBlur = u * 0.03; c.shadowOffsetY = u * 0.014; line(c, o, 0, y, u * 0.06, "#ffffff"); c.restore(); }); both(s, (o, y) => line(c, o, 0, y, u * 0.06, "#ffffff")); both(s, (o, y) => put(c, o, 0, y, g));
  },
  cut(c, u, a, b, m) {
    const R = rand(17), pal = [m, "#17111f", "#fff8e8", spin(m, 45), spin(m, 180)], seg = (t: string) => [...new Intl.Segmenter("th", { granularity: "grapheme" }).segment(t)].map((x) => x.segment), rows = [a, b].filter(Boolean);
    let i = 0; rows.forEach((t, n) => { const g = seg(t), y = rows.length > 1 ? (n ? u * 0.14 : -u * 0.17) : 0, z = Math.min(u * (n || rows.length < 2 ? 0.3 : 0.24), (u * 0.98) / Math.max(1, g.length)); g.forEach((ch, k) => { if (!ch.trim()) { i++; return; } const bg = pal[i++ % pal.length]; c.save(); c.translate((k - (g.length - 1) / 2) * z, y + (R() - 0.5) * z * 0.16); c.rotate((R() - 0.5) * 0.28); const w = z * 0.52, h = z * 0.62; c.fillStyle = bg; poly(c, [[-w + R() * z * 0.06, -h], [w, -h + R() * z * 0.08], [w - R() * z * 0.07, h], [-w, h - R() * z * 0.07]]); c.shadowColor = "#0005"; c.shadowBlur = z * 0.07; c.shadowOffsetY = z * 0.03; c.fill(); c.shadowColor = "transparent"; const r = (["heavy", "serif", "comic"] as const)[i % 3]; put(c, fit(ch, r, z * 0.78, z * 0.92), 0, 0, lum(bg) > 150 ? "#17111f" : "#ffffff"); c.restore(); }); });
  },
  tape(c, u, a, b, m) {
    const R = rand(9), strip = (o: L, y: number, k: string, rot: number) => { const w = o.w / 2 + u * 0.06, h = o.h / 2 + u * 0.035; c.save(); c.translate(0, y); c.rotate(rot); c.fillStyle = k; c.beginPath(); const n = 7; for (let i = 0; i <= n; i++) c.lineTo(-w - (i % 2 ? 0 : u * 0.014) - R() * u * 0.006, -h + (2 * h * i) / n); for (let i = n; i >= 0; i--) c.lineTo(w + (i % 2 ? 0 : u * 0.014) + R() * u * 0.006, -h + (2 * h * i) / n); c.closePath(); c.shadowColor = "#0004"; c.shadowBlur = u * 0.015; c.shadowOffsetY = u * 0.007; c.fill(); c.shadowColor = "transparent"; put(c, o, 0, 0, lum(k) > 150 ? "#1c1420" : "#ffffff"); c.restore(); };
    const s = stack(a, b, "heavy", "heavy", u * 0.82, u * 0.14, u * 0.27, u * 0.085); strip(s.B, s.yb, m, -0.045); if (s.A) strip(s.A, s.ya, dark(spin(m, 190), 0.65), 0.03);
  },
  marker(c, u, a, b, m) {
    const s = stack(a, b, "hand", "hand", u * 0.78, u * 0.17, u * 0.27, u * 0.08), k = lum(m) > 170 ? dark(m, 0.7) : "#1a1412"; c.rotate(-0.05); both(s, (o, y) => put(c, o, 0, y, k));
    c.strokeStyle = m; c.lineCap = "round"; for (const [w, d, e] of [[0.016, 0, 0], [0.009, 0.03, 0.25]]) { c.lineWidth = u * w; c.beginPath(); for (let i = 0; i <= 80; i++) { const t = -2.3 + e + (i / 80) * 6.7, q = 1 + d - i * 0.0009; c.lineTo(Math.cos(t) * (s.B.w / 2 + u * 0.075) * q, s.yb + Math.sin(t) * (s.B.h / 2 + u * 0.06) * q + Math.cos(t * 2) * u * 0.008); } c.stroke(); }
  },
  frame(c, u, a, b, m) {
    const s = stack(a, b, "serif", "serif", u * 0.76, u * 0.085, u * 0.24, u * 0.065, u * 0.56), h = s.T + u * 0.2; c.strokeStyle = m; c.lineWidth = u * 0.011; c.strokeRect(-u * 0.48, -h / 2, u * 0.96, h); c.lineWidth = u * 0.0035; c.strokeRect(-u * 0.455, -h / 2 + u * 0.025, u * 0.91, h - u * 0.05);
    both(s, (o, y) => put(c, o, 0, y, m)); c.fillStyle = m; for (const x of [-1, 1]) for (const y of [-1, 1]) { c.save(); c.translate(x * u * 0.455, y * (h / 2 - u * 0.025)); c.rotate(Math.PI / 4); c.fillRect(-u * 0.01, -u * 0.01, u * 0.02, u * 0.02); c.restore(); }
  },
  plaque(c, u, a, b, m) {
    const s = stack(a, b, "serif", "serif", u * 0.72, u * 0.13, u * 0.26, u * 0.055, u * 0.5), w = u * 0.48, h = (s.T + u * 0.2) / 2, n = u * 0.055, g = goldOf(c, u);
    const box = (q: number) => { const W = w - q, H = h - q; c.beginPath(); c.moveTo(-W + n, -H); c.lineTo(W - n, -H); c.arc(W, -H, n, Math.PI, Math.PI / 2, true); c.lineTo(W, H - n); c.arc(W, H, n, -Math.PI / 2, Math.PI, true); c.lineTo(-W + n, H); c.arc(-W, H, n, 0, -Math.PI / 2, true); c.lineTo(-W, -H + n); c.arc(-W, -H, n, Math.PI / 2, 0, true); c.closePath(); };
    box(0); c.fillStyle = g; c.fill(); box(u * 0.014); c.fillStyle = m; c.fill(); box(u * 0.03); c.strokeStyle = g; c.lineWidth = u * 0.004; c.stroke(); both(s, (o, y) => { put(c, o, 0, y + u * 0.006, dark(m, 0.6)); put(c, o, 0, y, g); });
  },
};
function spark(c: C, x: number, y: number, r: number) { c.beginPath(); for (let i = 0; i < 4; i++) { const t = (i * Math.PI) / 2; c.lineTo(x + Math.cos(t) * r, y + Math.sin(t) * r); c.quadraticCurveTo(x, y, x + Math.cos(t + Math.PI / 2) * r, y + Math.sin(t + Math.PI / 2) * r); } c.fill(); }

// ─── รูปประกอบ ───  วาดในกรอบ −0.5…0.5
type D = (c: C, i: number) => void;
const P2 = Math.PI * 2, dot = (c: C, x: number, y: number, r: number, k: string) => { c.fillStyle = k; c.beginPath(); c.arc(x, y, r, 0, P2); c.fill(); }, path = (c: C, d: string, k: string) => { c.fillStyle = k; c.fill(new Path2D(d)); };
const DRAW: Record<string, D> = {
  gift(c, i) { const [m, r] = [["#e11d2a", "#ffd35c"], ["#ffb703", "#d91c27"], ["#7c3aed", "#ffd6ef"]][i % 3]; c.fillStyle = m; c.fillRect(-0.36, -0.08, 0.72, 0.5); c.fillStyle = dark(m, 0.2); c.fillRect(0.12, -0.08, 0.24, 0.5); c.fillStyle = light(m, 0.18); rr(c, -0.42, -0.2, 0.84, 0.17, 0.02); c.fill(); c.fillStyle = r; c.fillRect(-0.08, -0.2, 0.16, 0.62); path(c, "M0-.2C-.1-.5-.38-.48-.33-.3-.3-.2-.12-.19 0-.2ZM0-.2C.1-.5.38-.48.33-.3.3-.2.12-.19 0-.2Z", r); dot(c, 0, -0.22, 0.06, dark(r, 0.15)); },
  coin(c, i) { c.save(); c.scale([1, 0.72, 0.9][i % 3], 1); dot(c, 0.045, 0.03, 0.42, "#a86a12"); dot(c, 0, 0, 0.42, "#ffcf3f"); dot(c, 0, 0, 0.33, "#f2ab1d"); c.strokeStyle = "#ffe89a"; c.lineWidth = 0.025; c.beginPath(); c.arc(0, 0, 0.33, 0, P2); c.stroke(); put(c, fit("฿", "heavy", 0.3, 0.42), 0, 0, "#fff3c0"); c.restore(); c.strokeStyle = "#ffffffaa"; c.lineWidth = 0.05; c.lineCap = "round"; c.beginPath(); c.arc(0, 0, 0.375, 3.5, 4.2); c.stroke(); },
  party(c, i) { const R = rand(41 + i * 13), k = ["#e11d2a", "#ffb703", "#2bb3c0", "#7c3aed", "#ff7ab0", "#34a853"]; for (let j = 0; j < 16; j++) { c.save(); c.translate((R() - 0.5) * 1.1, (R() - 0.5) * 1.1); c.rotate(R() * 6); c.fillStyle = k[j % 6]; if (j % 3) c.fillRect(-0.055, -0.025, 0.11, 0.05); else { c.beginPath(); c.arc(0, 0, 0.04, 0, P2); c.fill(); } c.restore(); } },
  star(c, i) { c.fillStyle = ["#ffd35c", "#ffffff", "#ffe9a6"][i % 3]; c.strokeStyle = "#c98a1a"; c.lineWidth = 0.02; spark(c, 0, 0.03, 0.46); c.stroke(); spark(c, 0.34, -0.34, 0.15); c.stroke(); },
  heart(c, i) { const m = ["#ef2f55", "#ff86ad", "#d91c27"][i % 3], d = "M0 .42C-.62 .02-.48-.42-.2-.4-.08-.39 0-.28 0-.2 0-.28 .08-.39 .2-.4 .48-.42 .62 .02 0 .42Z"; path(c, d, m); c.strokeStyle = "#ffffffb0"; c.lineWidth = 0.06; c.lineCap = "round"; c.beginPath(); c.arc(-0.2, -0.17, 0.13, 3, 4.5); c.stroke(); },
  flower(c, i) { const m = ["#ff8fb0", "#ffffff", "#ffb35c"][i % 3]; for (let j = 0; j < 5; j++) { c.save(); c.rotate((j * P2) / 5); c.fillStyle = j % 2 ? m : mix(m, "#e0507a", 0.14); c.beginPath(); c.ellipse(0, -0.25, 0.185, 0.235, 0, 0, P2); c.fill(); c.strokeStyle = mix(m, "#b02050", 0.3); c.lineWidth = 0.012; c.stroke(); c.restore(); } dot(c, 0, 0, 0.11, "#ffc93c"); for (let j = 0; j < 8; j++) dot(c, Math.cos(j * 0.785) * 0.15, Math.sin(j * 0.785) * 0.15, 0.018, "#b3531a"); },
  balloon(c, i) { const m = ["#e11d2a", "#ffb703", "#2b8fd0"][i % 3]; c.strokeStyle = "#8a7a7a"; c.lineWidth = 0.014; c.beginPath(); c.moveTo(0, 0.2); c.bezierCurveTo(0.1, 0.32, -0.1, 0.38, 0, 0.52); c.stroke(); c.fillStyle = m; c.beginPath(); c.ellipse(0, -0.14, 0.28, 0.35, 0, 0, P2); c.fill(); poly(c, [[-0.05, 0.25], [0.05, 0.25], [0, 0.18]]); c.fill(); c.fillStyle = "#ffffff88"; c.beginPath(); c.ellipse(-0.11, -0.28, 0.05, 0.1, 0.5, 0, P2); c.fill(); },
  bag(c, i) { const m = ["#d91c27", "#1c8c6b", "#ffb703"][i % 3]; c.strokeStyle = dark(m, 0.35); c.lineWidth = 0.045; c.beginPath(); c.arc(0, -0.17, 0.17, Math.PI, 0); c.stroke(); poly(c, [[-0.32, -0.17], [0.32, -0.17], [0.37, 0.45], [-0.37, 0.45]]); c.fillStyle = m; c.fill(); poly(c, [[0.32, -0.17], [0.37, 0.45], [0.2, 0.45], [0.2, -0.17]]); c.fillStyle = dark(m, 0.2); c.fill(); c.save(); c.translate(-0.06, 0.14); c.scale(0.28, 0.28); path(c, "M0 .42C-.62 .02-.48-.42-.2-.4-.08-.39 0-.28 0-.2 0-.28 .08-.39 .2-.4 .48-.42 .62 .02 0 .42Z", "#fff"); c.restore(); },
  horn(c, i) { const m = ["#ff5a36", "#2b8fd0", "#ffb703"][i % 3]; c.rotate(-0.35); poly(c, [[-0.3, -0.1], [0.22, -0.34], [0.22, 0.34], [-0.3, 0.1]]); c.fillStyle = m; c.fill(); c.fillStyle = light(m, 0.6); c.beginPath(); c.ellipse(0.22, 0, 0.09, 0.34, 0, 0, P2); c.fill(); c.fillStyle = dark(m, 0.4); rr(c, -0.43, -0.11, 0.15, 0.22, 0.04); c.fill(); rr(c, -0.24, 0.1, 0.12, 0.26, 0.04); c.fill(); c.strokeStyle = m; c.lineWidth = 0.04; c.lineCap = "round"; for (const a of [-0.5, 0, 0.5]) { c.beginPath(); c.moveTo(0.36 * Math.cos(a) + 0.02, 0.36 * Math.sin(a)); c.lineTo(0.5 * Math.cos(a) + 0.02, 0.5 * Math.sin(a)); c.stroke(); } },
  bolt(c, i) { c.rotate([0.1, -0.15, 0.3][i % 3]); c.lineJoin = "round"; poly(c, [[0.1, -0.48], [-0.27, 0.07], [-0.03, 0.07], [-0.11, 0.48], [0.28, -0.1], [0.04, -0.1]]); c.strokeStyle = "#8a3b00"; c.lineWidth = 0.07; c.stroke(); c.fillStyle = "#ffd21f"; c.fill(); poly(c, [[0.06, -0.36], [-0.17, 0.02], [-0.02, 0.02], [0.02, -0.14]]); c.fillStyle = "#fff3a6"; c.fill(); },
  fire(c) { path(c, "M.02-.5C.1-.28 .36-.14 .34 .14 .33 .36 .16 .48 0 .48-.2 .48-.34 .34-.34 .14-.34-.02-.24-.1-.2-.22-.14-.14-.1-.12-.08-.1-.08-.26-.06-.38 .02-.5Z", "#f0342c"); path(c, "M.02-.2C.06-.06 .22 .02 .22 .2 .22 .36 .1 .46 0 .46-.14 .46-.22 .36-.22 .22-.22 .1-.14 .06-.12-.02-.06 .04-.04 .06-.02 .06-.04-.04-.02-.12 .02-.2Z", "#ff9d1c"); path(c, "M.01 .1C.04 .18 .12 .22 .12 .32 .12 .4 .06 .45 0 .45-.08 .45-.12 .4-.12 .33-.12 .24-.02 .2 .01 .1Z", "#ffe34d"); },
  crown(c) { poly(c, [[-0.42, 0.25], [-0.47, -0.2], [-0.2, 0.02], [0, -0.35], [0.2, 0.02], [0.47, -0.2], [0.42, 0.25]]); c.fillStyle = "#ffc93c"; c.strokeStyle = "#b87410"; c.lineWidth = 0.025; c.lineJoin = "round"; c.fill(); c.stroke(); c.fillStyle = "#e39a1b"; c.fillRect(-0.42, 0.2, 0.84, 0.13); for (const [x, y] of [[-0.47, -0.22], [0, -0.38], [0.47, -0.22]]) dot(c, x, y, 0.055, "#e11d2a"); for (const x of [-0.24, 0, 0.24]) dot(c, x, 0.265, 0.04, x ? "#2b8fd0" : "#e11d2a"); },
  lantern(c) { c.strokeStyle = "#c98a1a"; c.lineWidth = 0.02; c.beginPath(); c.moveTo(0, -0.52); c.lineTo(0, 0.5); c.stroke(); c.fillStyle = "#d3131d"; c.beginPath(); c.ellipse(0, -0.06, 0.36, 0.28, 0, 0, P2); c.fill(); c.strokeStyle = "#ff6a4d"; c.lineWidth = 0.014; for (const w of [0.13, 0.25]) { c.beginPath(); c.ellipse(0, -0.06, w, 0.28, 0, 0, P2); c.stroke(); } c.fillStyle = "#ffc93c"; rr(c, -0.17, -0.38, 0.34, 0.075, 0.02); c.fill(); rr(c, -0.17, 0.185, 0.34, 0.075, 0.02); c.fill(); for (let x = -0.08; x < 0.09; x += 0.04) { c.strokeStyle = "#e8a01f"; c.beginPath(); c.moveTo(x, 0.26); c.lineTo(x * 1.2, 0.48); c.stroke(); } },
  ingot(c) { c.fillStyle = "#e8a01f"; c.beginPath(); c.moveTo(-0.5, -0.16); c.quadraticCurveTo(-0.34, 0.34, 0, 0.34); c.quadraticCurveTo(0.34, 0.34, 0.5, -0.16); c.quadraticCurveTo(0.24, 0.06, 0, 0.06); c.quadraticCurveTo(-0.24, 0.06, -0.5, -0.16); c.fill(); c.fillStyle = "#ffd75e"; c.beginPath(); c.ellipse(0, -0.02, 0.25, 0.2, 0, 0, P2); c.fill(); c.fillStyle = "#fff0ad"; c.beginPath(); c.ellipse(-0.08, -0.1, 0.09, 0.05, -0.4, 0, P2); c.fill(); c.strokeStyle = "#fff0ad"; c.lineWidth = 0.025; c.beginPath(); c.moveTo(-0.37, 0.08); c.quadraticCurveTo(-0.25, 0.25, -0.06, 0.28); c.stroke(); },
  snow(c) { c.lineCap = "round"; for (const [k, w] of [["#5aa6d8", 0.085], ["#ffffff", 0.045]] as const) { c.strokeStyle = k; c.lineWidth = w; for (let j = 0; j < 6; j++) { c.save(); c.rotate((j * Math.PI) / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -0.43); c.moveTo(-0.11, -0.37); c.lineTo(0, -0.26); c.lineTo(0.11, -0.37); c.stroke(); c.restore(); } } },
  leaf(c, i) { const m = ["#2f8f5b", "#e07b2c", "#7fb53c"][i % 3]; for (const [r, k] of [[-0.5, m], [0.55, dark(m, 0.2)]] as const) { c.save(); c.translate(0, 0.35); c.rotate(r); c.fillStyle = k; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-0.3, -0.4, 0, -0.8); c.quadraticCurveTo(0.3, -0.4, 0, 0); c.fill(); c.strokeStyle = light(m, 0.5); c.lineWidth = 0.015; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -0.68); c.stroke(); c.restore(); } },
  cloud(c) { c.fillStyle = "#9fc4dd"; const b = (y: number) => { for (const [x, q, r] of [[-0.26, 0.08, 0.18], [0, -0.06, 0.25], [0.27, 0.07, 0.19]]) { c.beginPath(); c.arc(x, q + y, r, 0, P2); c.fill(); } rr(c, -0.42, 0.02 + y, 0.86, 0.24, 0.12); c.fill(); }; b(0.05); c.fillStyle = "#ffffff"; b(0); },
  bow(c, i) { const m = ["#e11d2a", "#ff86ad", "#7c3aed"][i % 3]; path(c, "M0 0-.28 .42-.16 .4-.1 .48 .04 .06ZM0 0 .28 .42 .16 .4 .1 .48-.04 .06Z", dark(m, 0.25)); path(c, "M0 0C-.2-.34-.5-.32-.48-.06-.46 .2-.2 .18 0 0ZM0 0C.2-.34 .5-.32 .48-.06 .46 .2 .2 .18 0 0Z", m); path(c, "M-.05 0C-.2-.14-.36-.16-.36-.05-.34 .06-.2 .06-.05 0ZM.05 0C.2-.14 .36-.16 .36-.05 .34 .06 .2 .06 .05 0Z", dark(m, 0.35)); rr(c, -0.085, -0.095, 0.17, 0.19, 0.05); c.fillStyle = light(m, 0.22); c.fill(); },
};
/** ตำแหน่งรอบคำ: [x, y, ขนาด, เอียง] เทียบขอบตัวหนังสือ — ชิ้นใหญ่มุมล่างขวา/บนซ้าย ชิ้นเล็กกระจาย */
const SPOTS = [[0.55, 0.47, 0.4, 0.16], [-0.53, -0.5, 0.32, -0.25], [-0.53, 0.5, 0.24, 0.2], [0.52, -0.52, 0.22, 0.3], [0.1, -0.61, 0.15, -0.2]];
/** วางรูปประกอบรอบตัวหนังสือที่ตัดขอบแล้ว · pic = รูปของทีมเอง (วางชิ้นเดียวมุมล่างขวา) */
export function withDecor(art: HTMLCanvasElement, decor: string | null, pic?: CanvasImageSource & { width: number; height: number } | null): HTMLCanvasElement {
  const fn = decor ? DRAW[decor] : null;
  if (!fn && !pic) return art;
  const unit = Math.min(art.width, art.height * 2.2) * 0.62, o = mk(art.width + unit * 1.2, art.height + unit * 1.2), c = cx2(o); c.translate(o.width / 2, o.height / 2); c.imageSmoothingQuality = "high"; c.drawImage(art, -art.width / 2, -art.height / 2);
  if (pic) { const k = (unit * 0.85) / Math.max(pic.width, pic.height); c.drawImage(pic, art.width * 0.47 - (pic.width * k) / 2, art.height * 0.4 - (pic.height * k) / 2, pic.width * k, pic.height * k); }
  else SPOTS.forEach(([x, y, z, r], i) => { c.save(); c.translate(x * art.width, y * art.height); c.rotate(r); c.scale(z * unit, z * unit); if (decor === "party") c.scale(1.7, 1.7); fn?.(c, i); c.restore(); });
  return o;
}
/** รูปย่อของรูปประกอบ (ปุ่มเลือก) */
export function drawDecorIcon(out: HTMLCanvasElement, decor: string) { const c = cx2(out); c.clearRect(0, 0, out.width, out.height); c.save(); c.translate(out.width / 2, out.height / 2); c.scale(out.width * 0.84, out.width * 0.84); DRAW[decor]?.(c, 0); c.restore(); }
/** วาดสไตล์ลงผืนใส (ยังไม่ตัดขอบ) · ไม่มีคำ = null */
export function drawArt(key: string, line1: string, line2: string, color: string, W: number): HTMLCanvasElement | null {
  const fn = ART[key], a = line1.trim(), b = line2.trim();
  if (!fn || (!a && !b)) return null;
  const o = mk(W * 1.5, W * 1.35), c = cx2(o); c.translate(o.width / 2, o.height / 2); c.save(); fn(c, W, b ? a : "", b || a, color); c.restore(); return o;
}
