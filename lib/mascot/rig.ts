/**
 * 🎀 ตัวละครขยับได้ — ข้อมูลของตัวละคร (MascotDoc) + เดาจุดข้อต่อ + แปลงจุด → ข้อมูลที่ตัวขยับใช้ (ตรรกะล้วน ไม่มีหน้าจอ · มีเทสต์)
 * ใช้ที่: หน้า /tasks/mascot-studio · API /api/mascot-studio · คู่มือ docs/mascot-studio.md
 */
import { MASCOT_PLAY, type MascotPlay, type MascotPose, type MascotRig, type Pt } from "./engine";
export type { Pt } from "./engine";
import { isMascotRef } from "./ref";
export { isMascotRef, MASCOT_REF } from "./ref";

export const MASCOT_VIEW = "mascot.view";
export const MASCOT_EDIT = "mascot.edit";
/** ความสูงภาพที่ใช้ทำงาน (px) — ใหญ่กว่านี้ย่อลง */
export const MASCOT_MAX_H = 1600;
export const MASCOT_MAX_W = 1400;

export type Img = { w: number; h: number; d: Uint8ClampedArray };
export type Oval = [number, number, number, number]; // กลาง x, กลาง y, ครึ่งกว้าง, ครึ่งสูง
export type ArmMarks = { shoulder: Pt; elbow: Pt; wrist: Pt; /** ยกแขนตอนโบก 0-1 */ raise: number; back: boolean };
export type Marks = { head: Oval; chin: number; neck: Pt; eyeL: Oval; eyeR: Oval; wink: 0 | 1; arm: ArmMarks };
/** ภาพต้นทาง: key ใน R2 หรือ "local:…" (ยังไม่อัป) */
export type MascotSrc = {
  /** ภาพเต็มตัว */ pic: string;
  /** ตัวที่ไม่มีแขน (จาก PSD หรือ AI เติม) — ไม่มี = เติมเองหลังแขน */ body?: string | null;
  /** พื้นที่แขน / ผม (ภาพขาว = เลือก) */ arm?: string | null; hair?: string | null;
  /** ภาพเดียวกันแต่หลับตา */ closed?: string | null;
};
export type BuiltinId = "gold" | "shopper" | "satchel";
export type MascotLine = { th: string; en: string };
export type MascotPub = { ver: number; ref: string; at: string };
export type MascotDoc = {
  v: 1; W: number; H: number;
  builtin: BuiltinId | null;
  src: MascotSrc | null; marks: Marks | null;
  play: MascotPlay; lines: MascotLine[];
  /** ชุดที่ส่งขึ้นเว็บล่าสุด */
  pub: MascotPub | null;
};

export const BUILTINS: Record<BuiltinId, { th: string; en: string; W: number; H: number }> = {
  gold: { th: "สาวผมทอง", en: "Blonde girl", W: 845, H: 1925 },
  shopper: { th: "สาวผมชมพูถือถุง", en: "Pink-haired girl with a shopping bag", W: 895, H: 1476 },
  satchel: { th: "สาวผมชมพูสะพายกระเป๋า", en: "Pink-haired girl with a shoulder bag", W: 845, H: 1925 },
};
export const isBuiltin = (v: unknown): v is BuiltinId => typeof v === "string" && Object.hasOwn(BUILTINS, v);

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const num = (v: unknown, fb: number, a: number, b: number) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, a, b) : fb);

export function builtinDoc(id: BuiltinId): MascotDoc {
  const b = BUILTINS[id];
  return { v: 1, W: b.W, H: b.H, builtin: id, src: null, marks: null, play: structuredClone(MASCOT_PLAY), lines: [{ th: "สวัสดีค่า", en: "Hello!" }], pub: null };
}
export function newDoc(W: number, H: number, src: MascotSrc, marks: Marks): MascotDoc {
  return { v: 1, W, H, builtin: null, src, marks, play: structuredClone(MASCOT_PLAY), lines: [{ th: "สวัสดีค่า", en: "Hello!" }], pub: null };
}

/* ─────────── ทำความสะอาด (server + ตอนเปิด) ─────────── */
/** key ภาพของระบบนี้เท่านั้น (กันชี้ไฟล์อื่นใน R2) */
export const MASCOT_KEY = /^mascots\/[0-9a-f-]{36}\/(src\/[0-9a-f-]{36}|v\d{1,10}\/[a-z-]{2,20})\.(png|webp|json)$/;

const pt = (v: unknown, fb: Pt, W: number, H: number): Pt => (Array.isArray(v) ? [num(v[0], fb[0], -W, W * 2), num(v[1], fb[1], -H, H * 2)] : fb);
const oval = (v: unknown, fb: Oval, W: number, H: number): Oval => (Array.isArray(v) ? [num(v[0], fb[0], 0, W), num(v[1], fb[1], 0, H), num(v[2], fb[2], 4, W), num(v[3], fb[3], 4, H)] : fb);
const obj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

export function cleanPlay(raw: unknown): MascotPlay {
  const p = obj(raw), q = obj(p.poses);
  const one = (k: MascotPose) => { const o = obj(q[k]); return { on: typeof o.on === "boolean" ? o.on : true, k: num(o.k, 1, 0.3, 2) }; };
  return { poses: { wave: one("wave"), wink: one("wink"), shake: one("shake"), jump: one("jump") }, speed: num(p.speed, 1, 0.5, 1.8), auto: num(p.auto, 9, 0, 30) };
}
export function cleanLines(raw: unknown): MascotLine[] {
  return (Array.isArray(raw) ? raw : []).slice(0, 6).map((x) => { const o = obj(x); const s = (v: unknown) => (typeof v === "string" ? v.slice(0, 120) : ""); return { th: s(o.th), en: s(o.en) }; });
}
export function cleanMarks(raw: unknown, W: number, H: number): Marks {
  const d = defaultMarks(W, H), m = obj(raw), a = obj(m.arm);
  return {
    head: oval(m.head, d.head, W, H), chin: num(m.chin, d.chin, 0, H), neck: pt(m.neck, d.neck, W, H), eyeL: oval(m.eyeL, d.eyeL, W, H), eyeR: oval(m.eyeR, d.eyeR, W, H), wink: m.wink === 0 ? 0 : 1,
    arm: { shoulder: pt(a.shoulder, d.arm.shoulder, W, H), elbow: pt(a.elbow, d.arm.elbow, W, H), wrist: pt(a.wrist, d.arm.wrist, W, H), raise: num(a.raise, 1, 0, 1), back: a.back === true },
  };
}
/** คืน null = ข้อมูลใช้ไม่ได้ · local = ยอมภาพที่ยังไม่อัป (ฝั่งหน้าจอ) */
export function cleanDoc(raw: unknown, local = false): MascotDoc | null {
  const d = obj(raw), play = cleanPlay(d.play), lines = cleanLines(d.lines);
  const p = obj(d.pub), pub = isMascotRef(p.ref) ? { ref: p.ref, ver: num(p.ver, 1, 1, 9999999999), at: typeof p.at === "string" ? p.at.slice(0, 40) : "" } : null;
  if (isBuiltin(d.builtin)) return { ...builtinDoc(d.builtin), play, lines, pub };
  const W = Math.round(num(d.W, 0, 0, MASCOT_MAX_W)), H = Math.round(num(d.H, 0, 0, MASCOT_MAX_H)), s = obj(d.src);
  const key = (v: unknown) => (typeof v === "string" && (MASCOT_KEY.test(v) || (local && v.startsWith("local:"))) ? v : null);
  const pic = key(s.pic);
  if (W < 40 || H < 40 || !pic) return null;
  return { v: 1, W, H, builtin: null, src: { pic, body: key(s.body), arm: key(s.arm), hair: key(s.hair), closed: key(s.closed) }, marks: cleanMarks(d.marks, W, H), play, lines, pub };
}

/* ─────────── เดาจุดข้อต่อ ─────────── */
/** ตาอยู่ตรงไหน → ที่เหลือคิดตามสัดส่วนตัวการ์ตูน (d = ระยะห่างตา) · วัดจากตัวต้นแบบ 3 ตัว */
export function marksFromEyes(l: Pt, r: Pt, W: number, H: number): Marks {
  const d = Math.max(12, Math.hypot(r[0] - l[0], r[1] - l[1])), cx = (l[0] + r[0]) / 2, ey = (l[1] + r[1]) / 2;
  const chin = ey + 0.75 * d, neck: Pt = [cx, Math.min(H - 1, ey + 1.15 * d)];
  const eye = (p: Pt): Oval => [p[0], p[1], 0.42 * d, 0.36 * d];
  const sh: Pt = [cx - 0.8 * d, neck[1] + 0.55 * d];
  return { head: [cx, ey - 0.35 * d, 1.95 * d, 2 * d], chin, neck, eyeL: eye(l), eyeR: eye(r), wink: 1, arm: { shoulder: sh, elbow: [sh[0] - 0.3 * d, sh[1] + 1.2 * d], wrist: [sh[0] - 0.3 * d, sh[1] + 2.3 * d], raise: 1, back: false } };
}
export function defaultMarks(W: number, H: number): Marks {
  const d = W * 0.13;
  return marksFromEyes([W / 2 - d / 2, H * 0.14 + d], [W / 2 + d / 2, H * 0.14 + d], W, H);
}
export const isSkin = (r: number, g: number, b: number) => r > 185 && g > 130 && b > 100 && r - g > 4 && r - g < 80 && r - b > 8 && r - b < 115 && g - b > -12;

/** กลุ่มพิกเซลที่ติดกัน (4 ทิศ) เรียงใหญ่ → เล็ก */
function blobs(m: Uint8Array, w: number, h: number) {
  const seen = new Uint8Array(m.length), out: { n: number; x0: number; y0: number; x1: number; y1: number; sx: number; sy: number; px: number[] }[] = [];
  for (let s = 0; s < m.length; s++) {
    if (!m[s] || seen[s]) continue;
    const px = [s]; seen[s] = 1; let x0 = w, y0 = h, x1 = 0, y1 = 0, sx = 0, sy = 0;
    for (let q = 0; q < px.length; q++) {
      const i = px[q], x = i % w, y = (i / w) | 0;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); sx += x; sy += y;
      for (const n of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (n >= 0 && m[n] && !seen[n]) { seen[n] = 1; px.push(n); }
    }
    out.push({ n: px.length, x0, y0, x1, y1, sx: sx / px.length, sy: sy / px.length, px });
  }
  return out.sort((a, b) => b.n - a.n);
}
/** ย่อภาพให้ด้านกว้างไม่เกิน max (เฉลี่ยสี) */
function shrink(img: Img, max: number): Img & { k: number } {
  const k = Math.max(1, img.w / max), w = Math.max(1, Math.round(img.w / k)), h = Math.max(1, Math.round(img.h / k)), d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.min(img.w, Math.floor((x + 1) * k))), y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.min(img.h, Math.floor((y + 1) * k)));
    let r = 0, g = 0, b = 0, a = 0, n = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * img.w + u) * 4, q = img.d[i + 3]; r += img.d[i] * q; g += img.d[i + 1] * q; b += img.d[i + 2] * q; a += q; n++; }
    const o = (y * w + x) * 4; if (a) { d[o] = r / a; d[o + 1] = g / a; d[o + 2] = b / a; } d[o + 3] = n ? a / n : 0;
  }
  return { w, h, d, k };
}

/**
 * เดาจากภาพ: หน้า = พื้นที่สีผิวก้อนใหญ่ช่วงบน · ตา = 2 รูที่ไม่ใช่สีผิวในหน้า (ซ้าย-ขวา สูงใกล้กัน)
 * ok = เจอตาจริง · ไม่เจอ = วางตามสัดส่วนให้ลากแก้เอง
 */
export function guessMarks(img: Img): { marks: Marks; ok: boolean } {
  const s = shrink(img, 260), { w, h, d, k } = s, top = Math.round(h * 0.62), skin = new Uint8Array(w * h);
  for (let i = 0; i < w * top; i++) if (d[i * 4 + 3] > 200 && isSkin(d[i * 4], d[i * 4 + 1], d[i * 4 + 2])) skin[i] = 1;
  let best: { l: Pt; r: Pt; score: number } | null = null;
  for (const f of blobs(skin, w, h).filter((b) => b.n > w * 0.8).slice(0, 5)) {
    // รูในหน้า: ไม่ใช่ผิว แต่มีผิวของก้อนนี้ล้อมทั้งบน-ล่าง หรือซ้าย-ขวา
    const fw = f.x1 - f.x0 + 1, fh = f.y1 - f.y0 + 1, in1 = new Uint8Array(w * h); for (const i of f.px) in1[i] = 1;
    const hole = new Uint8Array(w * h);
    for (let x = f.x0; x <= f.x1; x++) { let a = -1, b = -1; for (let y = f.y0; y <= f.y1; y++) if (in1[y * w + x]) { if (a < 0) a = y; b = y; } for (let y = Math.max(0, a); y < b; y++) if (!in1[y * w + x]) hole[y * w + x]++; }
    for (let y = f.y0; y <= f.y1; y++) { let a = -1, b = -1; for (let x = f.x0; x <= f.x1; x++) if (in1[y * w + x]) { if (a < 0) a = x; b = x; } for (let x = Math.max(0, a); x < b; x++) if (!in1[y * w + x]) hole[y * w + x]++; }
    for (let i = 0; i < hole.length; i++) hole[i] = hole[i] > 0 && d[i * 4 + 3] > 200 ? 1 : 0;
    const hs = blobs(hole, w, h).filter((b) => b.n > 6 && b.n < f.n * 1.2).slice(0, 10);
    for (const a of hs) for (const b of hs) {
      if (a.sx >= b.sx) continue;
      const dx = b.sx - a.sx, dy = Math.abs(a.sy - b.sy), aw = a.x1 - a.x0 + 1, bw = b.x1 - b.x0 + 1, ah = a.y1 - a.y0 + 1, bh = b.y1 - b.y0 + 1;
      if (dx < fw * 0.22 || dx > fw * 0.95 || dy > dx * 0.4 || aw > dx * 1.35 || bw > dx * 1.35 || ah < 2 || bh < 2 || ah > dx * 1.6 || bh > dx * 1.6) continue;
      const mid = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2, size = Math.min(a.n, b.n), score = size * (Math.min(a.n, b.n) / Math.max(a.n, b.n)) * (1 - 0.6 * Math.min(1, Math.abs(mid - (f.x0 + f.x1) / 2) / (fw / 2))) * (1 - 0.5 * clamp((my - f.y0) / fh, 0, 1)) * (1 - 0.6 * (my / top));
      if (!best || score > best.score) { const ox = dx * 0.09, oy = (b.sy - a.sy) * 0.09, up = dx * 0.12; best = { l: [(a.sx - ox) * k, (a.sy - oy - up) * k], r: [(b.sx + ox) * k, (b.sy + oy - up) * k], score }; } // ผมบังหางตา → ขยับออกนิด ขึ้นนิด
    }
  }
  return best ? { marks: marksFromEyes(best.l, best.r, img.w, img.h), ok: true } : { marks: defaultMarks(img.w, img.h), ok: false };
}

/** เดาผม: สีที่อยู่เหนือตา แล้วไหลต่อไปยังพิกเซลสีใกล้กันที่ติดกัน · เสื้อผ้าสีเดียวกับผมจะติดมาด้วย → ผู้ใช้กดให้เดาเอง แล้วระบาย/ลบแก้ */
export function guessHair(img: Img, m: Marks): Uint8Array {
  const s = shrink(img, 420), { w, h, d, k } = s, out = new Uint8Array(img.w * img.h);
  const D = Math.hypot(m.eyeR[0] - m.eyeL[0], m.eyeR[1] - m.eyeL[1]) / k, cx = (m.eyeL[0] + m.eyeR[0]) / 2 / k, ey = (m.eyeL[1] + m.eyeR[1]) / 2 / k;
  const lab = (i: number) => { const r = d[i], g = d[i + 1], b = d[i + 2], y = (r + g * 2 + b) / 4; return [y, r - y, b - y]; };
  const pts: number[][] = [];
  for (let y = Math.max(0, Math.floor(ey - 1.7 * D)); y < ey - 0.6 * D; y++) for (let x = Math.max(0, Math.floor(cx - D)); x < Math.min(w, cx + D); x++) { const i = (y * w + x) * 4; if (d[i + 3] > 220 && !(isSkin(d[i], d[i + 1], d[i + 2]) && y > ey - 0.9 * D)) pts.push(lab(i)); }
  if (pts.length < 20) return out;
  const med = (q: number) => pts.map((p) => p[q]).sort((a, b) => a - b)[pts.length >> 1], c = [med(0), med(1), med(2)];
  const like = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) { if (d[i * 4 + 3] < 128) continue; const px = i % w, py = (i / w) | 0;
    if (Math.hypot((px - cx) / (1.05 * D), (py - ey - 0.15 * D) / (0.95 * D)) < 1) continue; // ใบหน้า ไม่ใช่ผม
    if (py > ey + 1.3 * D && Math.abs(px - cx) < 0.75 * D) continue; // กลางลำตัว
    const [y, u, v] = lab(i * 4); if (Math.hypot((y - c[0]) * 0.45, (u - c[1]) * 1.6, (v - c[2]) * 1.6) < 34) like[i] = 1; }
  const keep = new Uint8Array(w * h);
  for (const b of blobs(like, w, h)) if (b.n > w * 0.5 && b.y0 < ey + 0.4 * D) for (const i of b.px) keep[i] = 1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (keep[Math.min(h - 1, Math.floor(y / k)) * w + Math.min(w - 1, Math.floor(x / k))]) out[y * img.w + x] = 1;
  return out;
}

/** ระบายแขนแล้ว → เดาไหล่ (ปลายที่ใกล้ตัว) · มือ (ปลายไกลสุดตามเนื้อแขน) · ศอก (กลางทางตามแนวแขน) */
export function guessArm(mask: Uint8Array, W: number, H: number, m: Marks): ArmMarks | null {
  const k = Math.max(1, Math.ceil(W / 160)), w = Math.ceil(W / k), h = Math.ceil(H / k), s = new Uint8Array(w * h);
  for (let y = 0; y < H; y += Math.max(1, k >> 1)) for (let x = 0; x < W; x += Math.max(1, k >> 1)) if (mask[y * W + x]) s[Math.floor(y / k) * w + Math.floor(x / k)] = 1;
  const b = blobs(s, w, h)[0]; if (!b || b.n < 12) return null;
  const inb = new Uint8Array(w * h); for (const i of b.px) inb[i] = 1;
  const far = (from: number) => { // เดินตามเนื้อแขน: ระยะจริงแม้แขนงอ
    const dist = new Int32Array(w * h).fill(-1), q = [from]; dist[from] = 0; let last = from;
    for (let z = 0; z < q.length; z++) { const i = q[z], x = i % w, y = (i / w) | 0; last = i; for (const n of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y ? i - w : -1, y < h - 1 ? i + w : -1]) if (n >= 0 && inb[n] && dist[n] < 0) { dist[n] = dist[i] + 1; q.push(n); } }
    return { last, dist };
  };
  const e1 = far(b.px[0]).last, a = far(e1), e2 = a.last, Dm = Math.max(1, a.dist[e2]);
  const cyl = (t: number): Pt => { let sx = 0, sy = 0, n = 0; for (const i of b.px) if (Math.abs(a.dist[i] / Dm - t) < 0.07) { sx += i % w; sy += (i / w) | 0; n++; } return n ? [(sx / n + 0.5) * k, (sy / n + 0.5) * k] : [((e1 % w) + 0.5) * k, (((e1 / w) | 0) + 0.5) * k]; };
  const c0 = cyl(0.08), c1 = cyl(0.92), D = Math.hypot(m.eyeR[0] - m.eyeL[0], m.eyeR[1] - m.eyeL[1]), side = (c0[0] + c1[0]) / 2 < m.neck[0] ? -1 : 1,
    // จุดอ้างอิง = ข้างลำตัวต่ำกว่าไหล่นิดหน่อย (มือที่ยกใกล้หน้าจะได้ไม่ถูกคิดว่าเป็นไหล่)
    body: Pt = [m.neck[0] + side * 0.8 * D, m.neck[1] + 1.5 * D], near = (p: Pt) => Math.hypot(p[0] - body[0], p[1] - body[1]);
  const flip = near(c1) < near(c0), at = (t: number) => cyl(flip ? 1 - t : t);
  return { shoulder: at(0.08), elbow: at(0.46), wrist: at(0.78), raise: 1, back: m.arm.back };
}

/* ─────────── จุด → ข้อมูลตัวขยับ ─────────── */
export function rigFromMarks(m: Marks, W: number, H: number, hasArm: boolean): MascotRig {
  const [hx, hy, rx, ry] = m.head, s = clamp(rx / 215, 0.2, 3), cx = m.neck[0];
  const rig: MascotRig = {
    neck: m.neck, head: m.head, chin: [m.chin, Math.max(m.chin + 4, m.chin + 0.26 * ry)], cx, wink: m.wink, tilt: -1, s,
    hair: [rx * 0.7, rx * 1.5, hy + ry * 1.2, Math.min(H * 0.8, hy + ry * 2.8), H + 60, 10 * s],
  };
  if (!hasArm) return rig;
  const { shoulder: S, elbow: E, wrist: Q, raise } = m.arm, dir: 1 | -1 = (E[0] + Q[0]) / 2 < cx ? -1 : 1;
  rig.tilt = dir === 1 ? 1 : -1;
  const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // มุมท่อนล่างจาก "ห้อยลง" ไปทาง "ออกข้าง" (0 = ห้อย · 90 = กางออก · 180 = ชูขึ้น)
  const phi = (Math.atan2(dir * (Q[0] - E[0]), Q[1] - E[1]) * 180) / Math.PI, up = phi < -120 ? phi + 360 : phi;
  const need = up > 120 ? 0 : (165 - up) * raise; // ยกอยู่แล้ว = แค่แกว่ง
  const tip: Pt = [Q[0] + (Q[0] - E[0]) * 0.6, Q[1] + (Q[1] - E[1]) * 0.6], pre: Pt = [S[0] - (E[0] - S[0]) * 0.6, S[1] - (E[1] - S[1]) * 0.6];
  const r1 = clamp(dist(S, E) * 0.16, 4, 40), r2 = clamp(Math.min(dist(S, E), dist(E, Q)) * 0.16, 4, 36);
  rig.arm = {
    dir, back: m.arm.back,
    joints: [
      { p: S, lift: need ? -need * 0.36 : 1, swing: 2, ph: -0.3, idle: 0.6, iw: 1.3, seg: { a: pre, b: E, r: r1 } },
      { p: E, lift: need ? -need * 0.64 : 3, swing: 7, ph: -0.5, idle: 0.5, iw: 1.5, seg: { a: S, b: Q, r: r2 } },
      { p: Q, lift: 0, swing: 9, ph: -1.1, idle: 1.1, iw: 1.7, seg: { a: E, b: tip, r: r2 } },
    ],
  };
  return rig;
}

/** ส่วนที่ต่างกันเป็นภาษาคน (ลง audit log) */
export function docDiffText(a: MascotDoc | null, b: MascotDoc): string[] {
  if (!a) return ["สร้าง"];
  const out: string[] = [], ne = (x: unknown, y: unknown) => JSON.stringify(x) !== JSON.stringify(y);
  if (ne(a.src, b.src)) out.push("ภาพ/พื้นที่แขน-ผม");
  if (ne(a.marks, b.marks)) out.push("จุดขยับ");
  if (ne(a.play, b.play)) out.push("ท่า");
  if (ne(a.lines, b.lines)) out.push(`คำพูด: ${a.lines.map((l) => l.th).join(" / ") || "-"} → ${b.lines.map((l) => l.th).join(" / ") || "-"}`);
  if (ne(a.pub, b.pub)) out.push(`ส่งขึ้นเว็บชุดที่ ${b.pub?.ver ?? "-"}`);
  return out;
}
