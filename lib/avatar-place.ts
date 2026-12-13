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

// ── ใช้การวางเดียวกันกับแผนที่โซนสี (ค่าทีละจุด ห้ามเกลี่ยสี → ใช้จุดที่ใกล้สุด) ─────────────────
/** กรอบพอดีเนื้อชิ้น (alpha > th) ในภาพ w×h · ว่าง = null */
export function alphaBox(px: Uint8ClampedArray | Uint8Array, w: number, h: number, th = 16) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > th) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
/** ตัดค่าทีละจุด (1 ไบต์/จุด) ตามกรอบ */
export function cropMap(m: Uint8Array, w: number, b: { x: number; y: number; w: number; h: number }): Uint8Array {
  const o = new Uint8Array(b.w * b.h);
  for (let y = 0; y < b.h; y++) o.set(m.subarray((b.y + y) * w + b.x, (b.y + y) * w + b.x + b.w), y * b.w);
  return o;
}
/** วางแผนที่ขนาด sw×sh ลงภาพ ow×oh ตามตำแหน่ง p (ย้อนหาจุดต้นทางที่ใกล้สุด · นอกรูป = 0) — ตรงกับ placePart ที่วาดชั้นรูป */
export function placeMap(src: Uint8Array, sw: number, sh: number, p: PlaceFull, ow: number, oh: number): Uint8Array {
  const out = new Uint8Array(ow * oh), c = placeCenter(p);
  const a = (-p.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a), kx = sw / p.w, ky = sh / p.h;
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const dx = x + 0.5 - c.x, dy = y + 0.5 - c.y;
    let lx = (dx * cs - dy * sn) * kx; const ly = (dx * sn + dy * cs) * ky;
    if (p.flip) lx = -lx;
    const sx = Math.floor(lx + sw / 2), sy = Math.floor(ly + sh / 2);
    if (sx >= 0 && sy >= 0 && sx < sw && sy < sh) out[y * ow + x] = src[sy * sw + sx];
  }
  return out;
}

// ── ตัวแต่งชิ้นเต็มจอ: แก้แบบไม่ทำลาย (รูป/รอยลบ/โซน อยู่ในพิกัดของชิ้นเอง · วางลงตัวละครตอนดูตัวอย่าง/ส่งเท่านั้น) ──
export type Pt2 = { x: number; y: number };
/** จุดบนตัวละคร (362×620) → จุดในรูปชิ้น (iw×ih) — ย้อนการวาง (กลับ → ยืด → หมุน → ย้าย) */
export function stageToLocal(pt: Pt2, p: PlaceFull, iw: number, ih: number): Pt2 {
  const c = placeCenter(p), v = rotV(pt.x - c.x, pt.y - c.y, -p.rot);
  let lx = (v.x * iw) / p.w; if (p.flip) lx = -lx;
  return { x: lx + iw / 2, y: (v.y * ih) / p.h + ih / 2 };
}
/** จุดในรูปชิ้น → จุดบนตัวละคร (ตรงกับ placeTransform / placePart) */
export function localToStage(pt: Pt2, p: PlaceFull, iw: number, ih: number): Pt2 {
  let lx = ((pt.x - iw / 2) * p.w) / iw; if (p.flip) lx = -lx;
  const v = rotV(lx, ((pt.y - ih / 2) * p.h) / ih, p.rot), c = placeCenter(p);
  return { x: c.x + v.x, y: c.y + v.y };
}
/** หัวแปรงรัศมี r (หน่วยตัวละคร) → รัศมีในรูปชิ้น (วงรีตามแกนของชิ้น · ยืดไม่เท่ากันก็ยังกลมบนจอ) */
export const localRadii = (r: number, p: PlaceFull, iw: number, ih: number) => ({ rx: (r * iw) / p.w, ry: (r * ih) / p.h });
export type Box = { x: number; y: number; w: number; h: number };
/** กรอบพอดีเนื้อ + ขอบเผื่อ pad (ไว้คืนส่วนที่ถูกตัดใกล้ ๆ) · ไม่อยู่เกินภาพ · ว่าง = ทั้งภาพ */
export function paddedBox(px: Uint8ClampedArray | Uint8Array, w: number, h: number, pad: number): Box {
  const b = alphaBox(px, w, h);
  if (!b) return { x: 0, y: 0, w, h };
  const x0 = Math.max(0, b.x - pad), y0 = Math.max(0, b.y - pad), x1 = Math.min(w, b.x + b.w + pad), y1 = Math.min(h, b.y + b.h + pad);
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
/** ตำแหน่งที่ทำให้รูปชิ้นที่ตัดจากกรอบ b กลับไปทับที่เดิมพอดี (ไม่ยืด ไม่หมุน) */
export const placeOfBox = (b: Box): PlaceFull => ({ cx: b.x + b.w / 2, top: b.y, w: b.w, h: b.h, rot: 0, flip: false });
