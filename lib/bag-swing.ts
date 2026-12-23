/**
 * 🤾 จับกระเป๋าแกว่ง + โยน (2026-12-23 · แบบ B + ข้อ 1, 2, 4, 5) — สูตรล้วน ไม่ผูก three.js / React
 *   คิดเป็นลูกตุ้ม: มือจับที่หู (จุดหมุน) → ตัวกระเป๋าเหวี่ยงตาม · ปล่อยแรง = ลอย หมุน เด้งพื้น/ขอบจอ แล้วกลับมาตั้งที่เดิม
 *   หน่วยในไฟล์นี้: ความสูงกระเป๋า = H (ผู้เรียกคูณสเกลเป็น ซม. เอง) · x = ขวาของจอ · y = ขึ้น · ศูนย์ = จุดบนพื้นใต้กระเป๋า
 *   ใช้ที่: components/fabric-lay/bag-3d (ปุ่ม "จับแกว่ง") · ขยับแค่ภาพ ไม่บันทึกอะไร · คู่มือ docs/fabric-lay.md
 */
export const SWING_H = 3.25;
export const SWING_WEIGHT = 4;
const TAU = Math.PI * 2, G = 22;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** rest = ตั้งนิ่ง · hold = ถืออยู่ · fly = โยน · home = กำลังกลับที่ · show = แกว่งโชว์เอง */
export type SwingMode = "rest" | "hold" | "fly" | "home" | "show";
export type Swing = {
  mode: SwingMode; x: number; y: number; vx: number; vy: number;
  /** เอียงข้าง (เรเดียน) */ a: number; w: number; /** เอียงหน้า-หลัง */ f: number; fw: number; /** บิดตัว */ t: number; tw: number;
  /** ตัวกระเป๋ายวบไปข้าง (− ซ้าย / + ขวา) */ b: number; bv: number;
  tx: number; ty: number; /** วินาทีตั้งแต่ตกพื้น */ down: number; /** เวลาแกว่งโชว์ */ clock: number;
};
export type SwingEnv = {
  /** 1 เบา – 10 หนัก */ weight: number; /** ครึ่งความกว้างที่เห็นบนจอ */ halfW: number; /** สูงสุดที่ยกได้ */ top: number;
  /** จุดขอบนอกของกระเป๋าเทียบหู [x,y,…] ใช้กันจมพื้น */ rim: ArrayLike<number>;
};
export const newSwing = (): Swing => ({ mode: "rest", x: 0, y: SWING_H, vx: 0, vy: 0, a: 0, w: 0, f: 0, fw: 0, t: 0, tw: 0, b: 0, bv: 0, tx: 0, ty: SWING_H, down: 0, clock: 0 });
export const cleanWeight = (v: unknown): number => { const n = Number(v); return v != null && v !== "" && Number.isFinite(n) ? clamp(Math.round(n), 1, 10) : SWING_WEIGHT; };

const turns = (a: number) => Math.round(a / TAU) * TAU;
/** จุดต่ำสุดของกระเป๋าตอนนี้ (< 0 = จมพื้น) */
export function swingLow(s: Swing, rim: ArrayLike<number>): number {
  const c = Math.cos(s.a), n = Math.sin(s.a); let m = Infinity;
  for (let i = 0; i + 1 < rim.length; i += 2) m = Math.min(m, rim[i] * n + rim[i + 1] * c);
  return m === Infinity ? s.y - SWING_H : s.y + m;
}
export function swingGrab(s: Swing): void { s.a -= turns(s.a); s.mode = "hold"; s.down = 0; s.tx = s.x; s.ty = Math.max(s.y, SWING_H + 0.45); }
export function swingTo(s: Swing, x: number, y: number, env: SwingEnv): void {
  if (s.mode !== "hold") return;
  s.tx = clamp(x, -env.halfW + 0.3, env.halfW - 0.3); s.ty = clamp(y, SWING_H + 0.2, Math.max(SWING_H + 0.5, env.top));
}
export function swingHome(s: Swing): void { s.a -= turns(s.a); s.mode = "home"; s.tx = 0; s.ty = SWING_H; s.down = 0; }
/** ปล่อยมือ: เหวี่ยงแรงพอ = โยน · ไม่แรง = วางกลับที่ */
export function swingDrop(s: Swing): void {
  if (s.mode !== "hold") return;
  if (Math.hypot(s.vx, s.vy) <= 3) { swingHome(s); return; }
  s.mode = "fly"; s.down = 0; s.vx = clamp(s.vx, -13, 13); s.vy = clamp(s.vy + 2, -6, 11); s.w = clamp(s.w * 0.6 - s.vx * 0.35, -9, 9);
}
export function swingShow(s: Swing, on: boolean): void { if (on) { if (s.mode === "rest" || s.mode === "home") { s.mode = "show"; s.clock = 0; } } else if (s.mode === "show") swingHome(s); }

function sub(s: Swing, dt: number, env: SwingEnv): void {
  const L = 1.5 + clamp(env.weight, 1, 10) * 0.13; let ax = 0;
  if (s.mode === "rest") return;
  if (s.mode === "fly") {
    s.vy = Math.min(s.vy - G * dt, Math.sqrt(2 * G * Math.max(0, env.top - s.y)));   // ไม่ลอยหลุดขอบบน
    s.x += s.vx * dt; s.y += s.vy * dt; s.a += s.w * dt;
    const lim = Math.max(0.2, env.halfW - 0.9);
    if (Math.abs(s.x) > lim) { s.x = Math.sign(s.x) * lim; if (s.vx * s.x > 0) { s.vx *= -0.55; s.w *= -0.6; } }
    const l = swingLow(s, env.rim);
    if (l < 0) { s.y -= l; if (s.vy < 0) s.vy *= -0.36; s.vx *= Math.pow(0.78, dt / 0.008); s.w *= Math.pow(0.7, dt / 0.008); if (!s.down) s.down = 1e-6; }
    if (s.down) {
      s.down += dt; s.w += ((turns(s.a) - s.a) * 30 - s.w * 5) * dt;
      if (s.down > 1.3) swingHome(s);
    }
    s.fw += (-s.f * 40 - s.fw * 7) * dt; s.f += s.fw * dt;
  } else {
    if (s.mode === "show") { s.clock += dt; const amp = Math.min(1, s.clock / 1.2); s.tx = Math.sin(s.clock * 2.1) * Math.max(0.4, env.halfW * 0.3) * amp; s.ty = SWING_H + (0.75 + Math.cos(s.clock * 4.2) * 0.12) * amp; }
    const k = s.mode === "hold" ? 170 : s.mode === "show" ? 60 : 22, c = 2 * Math.sqrt(k);
    ax = (s.tx - s.x) * k - s.vx * c; const ay = (s.ty - s.y) * k - s.vy * c;
    s.vx += ax * dt; s.vy += ay * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    const near = s.mode === "home" ? Math.max(0, 1 - Math.max(0, s.y - SWING_H) / 0.6) : 0;   // ใกล้พื้น = ค่อย ๆ ตั้งตรง
    ax = clamp(ax, -90, 90);
    s.w += (-(G / L) * Math.sin(s.a) - (ax / L) * Math.cos(s.a) * 0.8 - s.w * (1.1 + near * 9) - near * s.a * 30) * dt; s.a += s.w * dt;
    s.fw += (-(G / L) * s.f - clamp(ay, -60, 60) * 0.12 - s.fw * (1.4 + near * 8)) * dt; s.f += s.fw * dt;
    const l = swingLow(s, env.rim); if (l < 0) { s.y -= l; if (s.vy < 0) s.vy = 0; }
  }
  s.tw += (-s.t * 14 - s.tw * 2.2 + s.vx * 1.1) * dt; s.t += s.tw * dt;
  s.bv += (-s.b * 70 - s.bv * 6 - s.w * 7 - ax * 0.12) * dt; s.b = clamp(s.b + s.bv * dt, -0.5, 0.5);
  if (s.mode === "home" && Math.abs(s.x) + Math.abs(s.y - SWING_H) + Math.abs(s.a) + Math.abs(s.w) + Math.abs(s.f) + Math.abs(s.t) + Math.abs(s.b) + Math.abs(s.tw) < 0.03) Object.assign(s, newSwing());
}
/** เดินเวลา dt วินาที (แบ่งช่วงย่อยเอง) → true = ภาพเปลี่ยน */
export function swingStep(s: Swing, dt: number, env: SwingEnv): boolean {
  if (s.mode === "rest") return false;
  let left = clamp(dt, 0, 0.05);
  while (left > 1e-6) { const h = Math.min(0.008, left); sub(s, h, env); left -= h; }
  return true;
}
