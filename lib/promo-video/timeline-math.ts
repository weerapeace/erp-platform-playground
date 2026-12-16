/**
 * สตูดิโอวิดีโอโปรโมท — คำนวณของแถบเวลา (pure · มีเทสต์ lib/__tests__/promo-video-timeline-math.test.ts)
 *   snapTime  = ดูดแถบที่ลากเข้าจุดใกล้ (เส้นแดง/ขอบชิ้นอื่น/วินาทีเต็ม) ทั้งขอบหน้าและขอบหลังของแถบ
 *   reorder   = ย้ายรายการจากตำแหน่ง from ไป to (ลากก้อนฉาก)
 *   stepTime  = เลื่อนเส้นแดงทีละก้าว ไม่ล้นหัว/ท้ายวิดีโอ
 */

/** ดูดเวลาเริ่มของแถบ (ยาว len) เข้าจุดที่ใกล้ที่สุดภายใน tol วินาที · ไม่มีจุดใกล้ = ดูดเข้า 0.5 วิ ถ้าใกล้ · at = จุดที่ดูด (ไว้วาดเส้นช่วย) */
export function snapTime(start: number, len: number, points: number[], tol: number): { start: number; at: number | null } {
  let best: { d: number; start: number; at: number } | null = null;
  for (const p of points) {
    if (!isFinite(p)) continue;
    const dFront = Math.abs(start - p);
    if (dFront <= tol && (!best || dFront < best.d)) best = { d: dFront, start: p, at: p };
    const dBack = Math.abs(start + len - p);
    if (dBack <= tol && (!best || dBack < best.d)) best = { d: dBack, start: p - len, at: p };
  }
  if (best) return { start: Math.max(0, best.start), at: best.at };
  const half = Math.round(start * 2) / 2;
  if (Math.abs(start - half) <= tol) return { start: Math.max(0, half), at: half };
  return { start: Math.max(0, start), at: null };
}

/** ย้ายรายการ from → to (คืนอาร์เรย์ใหม่ · ตำแหน่งผิด = คืนตัวเดิม) */
export function reorder<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** เลื่อนเวลาทีละก้าว (ปัด 2 ตำแหน่ง) ไม่ต่ำกว่า 0 ไม่เกิน total */
export function stepTime(time: number, delta: number, total: number): number {
  return Math.max(0, Math.min(Math.max(0, total - 0.01), Math.round((time + delta) * 100) / 100));
}
