// ============================================================
// เส้นทางชมวิวของฉากเปิด Good Goods: ภาพค่อย ๆ เลื่อนขึ้นลงทั้งผืนไม่จบ หยุดพักที่จุดสวย (เจ้าของเลือกรอบละ 80 วินาที · 2026-12-24)
//   กติกาล้วน ไม่แตะจอ · เทสต์ lib/__tests__/sample-gallery-tour.test.ts
// ============================================================
/** ระยะเลื่อนจากมุมปกติ x, ตำแหน่งบนสุดของจอในภาพ y, หยุดค้าง (วินาที) */
export type Stop = { x: number; y: number; hold: number };
export type Tour = { len: number; at: (t: number) => { x: number; y: number } };
/** หยุดที่จุดสวย · พักสั้น ๆ ที่ปลายบน/ล่าง · จุดที่ใกล้กันกว่านี้นับเป็นจุดเดียว (พิกเซลในภาพ) */
export const HOLD = 4, END_HOLD = 1.2, NEAR = 90;
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), Math.max(a, b));

/** spots เรียงตามความสำคัญ (ตัวแรก = จุดเริ่ม) · max = เลื่อนลงได้มากสุด · len = วินาทีต่อรอบ */
export function makeTour(spots: readonly { x?: number; y: number }[], max: number, len: number): Tour {
  const stops: Stop[] = [];
  for (const p of spots) { const y = clamp(p.y, 0, max); if (!stops.some((s) => Math.abs(s.y - y) < NEAR)) stops.push({ x: p.x ?? 0, y, hold: HOLD }); }
  const home = stops[0];
  for (const y of [0, max]) if (!stops.some((s) => Math.abs(s.y - y) < NEAR / 3)) stops.push({ x: 0, y, hold: END_HOLD });
  stops.sort((a, b) => a.y - b.y);
  if (!home || stops.length < 2) { const only = { x: home?.x ?? 0, y: home?.y ?? 0 }; return { len, at: () => only }; }
  // เริ่มที่จุดแรก ขึ้นไปบนสุด ลงล่างสุด แล้วกลับมา
  const i = stops.indexOf(home), up = stops.slice(0, i + 1).reverse(), down = stops.slice(1), back = stops.slice(i + 1, -1).reverse(), loop = [...up, ...down, ...back];
  const dist = loop.map((s, k) => Math.abs(loop[(k + 1) % loop.length].y - s.y)), far = dist.reduce((a, b) => a + b, 0);
  // จอที่มีจุดหยุดเยอะ: เวลาหยุดรวมไม่เกิน 4 ใน 10 ของรอบ
  const rest = loop.reduce((n, s) => n + s.hold, 0), k = Math.min(1, (len * 0.4) / rest), move = len - rest * k;
  const legs: { t: number; stay: number; go: number; a: Stop; b: Stop }[] = [];
  let t = 0;
  loop.forEach((a, n) => { const stay = a.hold * k, go = (dist[n] / far) * move; legs.push({ t, stay, go, a, b: loop[(n + 1) % loop.length] }); t += stay + go; });
  return {
    len,
    at(clock) {
      const u = ((clock % len) + len) % len, g = [...legs].reverse().find((x) => x.t <= u) ?? legs[0], p = clamp((u - g.t - g.stay) / (g.go || 1), 0, 1), e = p * p * (3 - 2 * p);
      return { x: g.a.x + (g.b.x - g.a.x) * e, y: g.a.y + (g.b.y - g.a.y) * e };
    },
  };
}
