/**
 * ของที่วาดทับตัวละครตามอารมณ์ (ใช้ใน motion-gl เท่านั้น) — พิกัดเดียวกับภาพ 362×620 แล้วดัดตามตัวด้วย deform
 *   mad = เส้นปูด + ควันออกหู · cry = น้ำตา + ปากเบะ · shy = แก้มแดง + หัวใจ · shock = เครื่องหมาย ! + เส้นตกใจ + เหงื่อ
 *   ของที่จะหายไป = หดเล็กลง ไม่จาง (จาง = เห็นเส้นซ้อนกัน)
 */
import { MOTION_PAD as PAD, deform, type MotionFrame } from "@/lib/avatar-motion";

const INK = "#4a2c26", TAU = Math.PI * 2;
/** ตำแหน่งบนหน้า (ตัวเปล่าหญิง/ชายตรงกัน) */
const EYE = [143, 219], EYE_Y = 262, CHEEK = [133, 231], CHEEK_Y = 287;
/** 0→1 เด้งเกินนิดแล้วเข้าที่ */
const pop = (v: number) => { const p = Math.min(1, Math.max(0, v)) - 1; return 1 + 2.7 * p ** 3 + 1.7 * p ** 2; };

/** covered = มีของบังปาก (หน้ากาก) → ไม่วาดปากทับ */
export function drawFx(x: CanvasRenderingContext2D, m: MotionFrame, covered: boolean) {
  const f = m.fx; if (!f || f.k <= 0.02) return;
  const at = (a: number, b: number): [number, number] => { const [p, q] = deform(a, b, m.body); return [PAD + p, PAD + q]; };
  x.save(); x.lineCap = "round"; x.lineJoin = "round"; x.strokeStyle = INK;
  if (f.kind === "mad") mad(x, f.k, f.p, at);
  else if (f.kind === "cry") cry(x, f.k, f.p, at, covered);
  else if (f.kind === "shy") shy(x, f.k, f.p, at);
  else shock(x, f.k, f.p, at);
  x.restore();
}
type At = (a: number, b: number) => [number, number];

function mad(x: CanvasRenderingContext2D, k: number, p: number, at: At) {
  if (p) for (const s of [-1, 1]) {
    const out = 1 - (1 - p) ** 2, [cx, cy] = at(182 + s * 112, 196), size = k * Math.min(1, p * 6) * (1 - Math.max(0, p - 0.6) / 0.4);
    if (size < 0.08) continue;
    x.fillStyle = "#fff"; x.strokeStyle = INK; x.lineWidth = 5 * Math.min(1, size * 1.5);
    const blobs = [[14, 0, 11], [30, -9, 14], [47, -3, 10]].map(([a, b, c]) => [cx + s * a * (0.45 + 0.75 * out), cy + b * out - 16 * out, c * (0.5 + 0.6 * out) * size]);
    for (const pass of [0, 1]) for (const [a, b, c] of blobs) { x.beginPath(); x.arc(a, b, c, 0, TAU); if (pass) x.fill(); else x.stroke(); }
  }
  x.translate(...at(268, 92)); x.rotate(0.2); x.scale(k, k);
  for (const [c, lw] of [["#fff", 15], ["#e02d2d", 8]] as const) { x.strokeStyle = c; x.lineWidth = lw; x.beginPath(); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { x.moveTo(a * 6, b * 21); x.quadraticCurveTo(a * 6, b * 6, a * 21, b * 6); } x.stroke(); }
}

/** หยดน้ำ ปลายแหลมชี้ตาม a (เรเดียน · 0 = ขึ้น) */
function drop(x: CanvasRenderingContext2D, [cx, cy]: [number, number], r: number, a: number) {
  if (r < 1) return;
  x.save(); x.translate(cx, cy); x.rotate(a); x.beginPath(); x.moveTo(0, -r * 1.9); x.bezierCurveTo(r * 0.5, -r * 1.1, r, -r * 0.5, r, 0); x.arc(0, 0, r, 0, Math.PI); x.bezierCurveTo(-r, -r * 0.5, -r * 0.5, -r * 1.1, 0, -r * 1.9); x.closePath();
  x.fillStyle = "#8fd3ff"; x.fill(); x.lineWidth = 3; x.strokeStyle = "#3f7fb5"; x.stroke(); x.restore();
}
function cry(x: CanvasRenderingContext2D, k: number, p: number, at: At, covered: boolean) {
  for (const [i, ex] of EYE.entries()) {
    const s = i ? 1 : -1;
    // สายน้ำตาบนแก้ม
    const top = EYE_Y - 3, end = EYE_Y + 24 * k, w = 9 + 1.5 * Math.sin(p * TAU + i), c = ex + s * 3;
    x.beginPath(); x.moveTo(...at(ex - 5, top)); x.lineTo(...at(ex + 5, top)); x.bezierCurveTo(...at(ex + 6, top + 12), ...at(c + w, end - 12), ...at(c + w, end));
    x.bezierCurveTo(...at(c + w, end + 11), ...at(c - w, end + 11), ...at(c - w, end)); x.bezierCurveTo(...at(c - w, end - 12), ...at(ex - 6, top + 12), ...at(ex - 5, top)); x.closePath();
    x.fillStyle = "#a9defc"; x.fill(); x.lineWidth = 2.5; x.strokeStyle = "#5b9fd0"; x.stroke();
    // หยดกระเด็นออกข้าง
    for (const o of [0, 0.5]) { const q = (p + o + i * 0.25) % 1, [cx, cy] = at(ex + s * 58, EYE_Y - 12); drop(x, [cx + s * 46 * q, cy - 58 * q + 92 * q * q], 8 * k * Math.sin(Math.PI * Math.min(1, q * 1.05)) ** 0.6, s * (-0.9 - 1.5 * q) ); }
  }
  if (covered) return;
  // ปากเบะร้อง (ทับปากบึ้ง)
  const o = 0.8 + 0.2 * Math.sin(p * TAU * 1.5), [cx, cy] = at(182, 286);
  x.translate(cx, cy); x.scale(k, k * o); x.beginPath(); x.moveTo(-15, 9); x.bezierCurveTo(-15, -14, 15, -14, 15, 9); x.quadraticCurveTo(0, 3, -15, 9); x.closePath();
  x.fillStyle = "#b4433f"; x.fill(); x.lineWidth = 4; x.strokeStyle = INK; x.stroke();
}

function heart(x: CanvasRenderingContext2D, [cx, cy]: [number, number], r: number, a: number) {
  if (r < 1.5) return;
  x.save(); x.translate(cx, cy); x.rotate(a); x.scale(r / 10, r / 10); x.beginPath(); x.moveTo(0, 9); x.bezierCurveTo(-16, -2, -9, -13, 0, -5); x.bezierCurveTo(9, -13, 16, -2, 0, 9); x.closePath();
  x.lineWidth = 4; x.strokeStyle = "#fff"; x.stroke(); x.fillStyle = "#f2688f"; x.fill(); x.restore();
}
function shy(x: CanvasRenderingContext2D, k: number, p: number, at: At) {
  for (const cx of CHEEK) {
    const [a, b] = at(cx, CHEEK_Y), g = x.createRadialGradient(a, b, 2, a, b, 21);
    g.addColorStop(0, `rgba(244,84,104,${0.62 * k})`); g.addColorStop(0.55, `rgba(244,84,104,${0.4 * k})`); g.addColorStop(1, "rgba(244,84,104,0)");
    x.fillStyle = g; x.beginPath(); x.ellipse(a, b, 21, 14, 0, 0, TAU); x.fill();
    x.strokeStyle = `rgba(206,52,78,${0.85 * k})`; x.lineWidth = 3; x.beginPath(); for (const d of [-7, 0, 7]) { x.moveTo(a + d + 2, b - 5); x.lineTo(a + d - 2, b + 5); } x.stroke();
  }
  for (const [o, s, hx] of [[0, 1, 278], [0.5, -1, 84]]) { const q = (p + o) % 1, [a, b] = at(hx, 120); heart(x, [a + s * 14 * Math.sin(q * 5), b - 62 * q], 13 * k * Math.sin(Math.PI * q) ** 0.5, 0.25 * s); }
}

function shock(x: CanvasRenderingContext2D, k: number, p: number, at: At) {
  // เส้นกระจายรอบหัว: พุ่งออกตอนแรกแล้วหาย
  const q = Math.min(1, p * 3.2);
  if (q < 1) { const [cx, cy] = at(182, 190); x.lineWidth = 6 * (1 - q) + 1; x.strokeStyle = INK; for (const d of [-68, -40, 40, 68]) { const r = (d * Math.PI) / 180, i = 128 + 22 * q, o = i + 24 * (1 - q * 0.6); x.beginPath(); x.moveTo(cx + i * Math.sin(r), cy - i * Math.cos(r)); x.lineTo(cx + o * Math.sin(r), cy - o * Math.cos(r)); x.stroke(); } }
  // เหงื่อไหลข้างหน้าผาก
  if (p > 0.25) { const v = (p - 0.25) / 0.75; drop(x, at(82, 176 + 34 * v), 10 * k * Math.min(1, v * 6), 0); }
  // เครื่องหมายตกใจคู่
  const z = k * pop(p * 5); if (z <= 0.02) return;
  x.translate(...at(286, 84)); x.scale(z, z); x.rotate(0.16);
  for (const [c, lw] of [["#fff", 9], [null, 0]] as const) for (const dx of [0, 19]) {
    x.beginPath(); x.moveTo(dx - 7, -34); x.lineTo(dx + 7, -34); x.lineTo(dx + 3.5, 3); x.lineTo(dx - 3.5, 3); x.closePath(); x.moveTo(dx + 6, 16); x.arc(dx, 16, 6, 0, TAU);
    if (c) { x.strokeStyle = c; x.lineWidth = lw; x.stroke(); } else { x.fillStyle = "#e8452f"; x.fill(); }
  }
}
