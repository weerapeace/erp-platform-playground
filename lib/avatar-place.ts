/**
 * avatar-place — คณิตของกรอบแปลงร่าง (ย้าย · ยืด · หมุน · กลับซ้ายขวา) ตอนวางชิ้นแบบเฉพาะชิ้นบนตัวละคร (ของกลาง components/avatar-maker · pure เทสต์ได้)
 *   ตำแหน่ง = { cx, top, w, h?, rot?, flip? } ในพิกัดภาพ 362×620 · top = ขอบบนของกรอบก่อนหมุน · หมุนรอบจุดกลาง
 *   ของเก่า { cx, top, w } ใช้ได้เหมือนเดิม (h = ตามสัดส่วนรูป · ไม่หมุน · ไม่กลับ)
 */
export type PartPlace = { cx: number; top: number; w: number; /** สูง (ไม่มี = ตามสัดส่วนรูป) */ h?: number; /** องศา ตามเข็ม */ rot?: number; /** กลับซ้าย-ขวา */ flip?: boolean };
export type PlaceFull = { cx: number; top: number; w: number; h: number; rot: number; flip: boolean };
export type Handle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export const PLACE_MIN = 8;
const num = (v: unknown, fb: number) => (typeof v === "number" && Number.isFinite(v) ? v : fb);
/** มุม → -180..180 */
export const normDeg = (d: number) => { let a = ((d + 180) % 360 + 360) % 360 - 180; if (Object.is(a, -0)) a = 0; return a; };

/** เติมค่าที่ขาด · aspect = สูง ÷ กว้าง ของรูปชิ้น */
export function resolvePlace(p: PartPlace, aspect: number): PlaceFull {
  const w = Math.max(PLACE_MIN, num(p.w, 100));
  return { cx: num(p.cx, 181), top: num(p.top, 0), w, h: Math.max(PLACE_MIN, num(p.h, w * (aspect > 0 ? aspect : 1))), rot: normDeg(num(p.rot, 0)), flip: !!p.flip };
}
/** อ่านค่าที่เก็บไว้ (คิว/IndexedDB) ให้ปลอดภัย · ผิดรูป = null */
export function normalizePlace(raw: unknown): PartPlace | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.cx !== "number" || typeof r.top !== "number" || typeof r.w !== "number") return null;
  return { cx: r.cx, top: r.top, w: r.w, ...(typeof r.h === "number" ? { h: r.h } : {}), ...(typeof r.rot === "number" && r.rot ? { rot: normDeg(r.rot) } : {}), ...(r.flip === true ? { flip: true } : {}) };
}
const rotV = (x: number, y: number, deg: number) => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { x: x * c - y * s, y: x * s + y * c }; };
export const placeCenter = (p: PlaceFull) => ({ x: p.cx, y: p.top + p.h / 2 });
/** มุมทั้ง 4 หลังหมุน (บนซ้าย บนขวา ล่างขวา ล่างซ้าย) */
export function placeCorners(p: PlaceFull) {
  const c = placeCenter(p);
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([sx, sy]) => { const v = rotV((sx * p.w) / 2, (sy * p.h) / 2, p.rot); return { x: c.x + v.x, y: c.y + v.y }; });
}
/** ค่าที่ใช้วาดบน canvas: translate(tx,ty) → rotate(rad) → scale(sx,sy) → drawImage(รูป, -iw/2, -ih/2) */
export function placeTransform(p: PlaceFull, iw: number, ih: number) {
  const c = placeCenter(p);
  return { tx: c.x, ty: c.y, rad: (p.rot * Math.PI) / 180, sx: ((p.flip ? -1 : 1) * p.w) / iw, sy: p.h / ih };
}
/**
 * ลากจุดจับ: d = ระยะที่ลาก (พิกัดภาพ) · มุม = ยืดสองด้าน · ข้าง = ยืดด้านเดียว · ด้านตรงข้ามอยู่กับที่
 * lock = คงสัดส่วน (Shift ที่มุม หรือ ติ๊ก ล็อกสัดส่วน)
 */
export function resizePlace(p: PlaceFull, h: Handle, d: { x: number; y: number }, lock = false): PlaceFull {
  const sx = h.includes("e") ? 1 : h.includes("w") ? -1 : 0, sy = h.includes("s") ? 1 : h.includes("n") ? -1 : 0;
  const l = rotV(d.x, d.y, -p.rot);
  let w = sx ? Math.max(PLACE_MIN, p.w + sx * l.x) : p.w, hh = sy ? Math.max(PLACE_MIN, p.h + sy * l.y) : p.h;
  if (lock) {
    const kw = w / p.w, kh = hh / p.h;
    const k = !sy ? kw : !sx ? kh : Math.abs(kw - 1) >= Math.abs(kh - 1) ? kw : kh;
    w = Math.max(PLACE_MIN, p.w * k); hh = Math.max(PLACE_MIN, p.h * k);
  }
  // จุดกลางเลื่อนตามด้านที่ยืด (ในกรอบที่หมุนแล้ว) — ด้านตรงข้ามอยู่ที่เดิม
  const shift = rotV(sx ? (sx * (w - p.w)) / 2 : 0, sy ? (sy * (hh - p.h)) / 2 : 0, p.rot);
  const c = placeCenter(p), ncx = c.x + shift.x, ncy = c.y + shift.y;
  return { ...p, cx: ncx, top: ncy - hh / 2, w, h: hh };
}
/** หมุน: มุมจากจุดกลางถึงตัวชี้ (จุดจับอยู่ด้านบน = 0°) · snap = ปัดทีละ 15° */
export function rotateAt(p: PlaceFull, pt: { x: number; y: number }, snap = false): PlaceFull {
  const c = placeCenter(p);
  let deg = (Math.atan2(pt.y - c.y, pt.x - c.x) * 180) / Math.PI + 90;
  if (snap) deg = Math.round(deg / 15) * 15;
  return { ...p, rot: normDeg(deg) };
}
/** ตั้งกว้าง/สูงจากช่องตัวเลข (คงจุดกลาง) · lock = อีกด้านตามสัดส่วน */
export function setSize(p: PlaceFull, dim: "w" | "h", v: number, lock: boolean): PlaceFull {
  const n = Math.max(PLACE_MIN, v), c = placeCenter(p);
  const w = dim === "w" ? n : lock ? (p.w * n) / p.h : p.w, h = dim === "h" ? n : lock ? (p.h * n) / p.w : p.h;
  return { ...p, w, h, top: c.y - h / 2 };
}
