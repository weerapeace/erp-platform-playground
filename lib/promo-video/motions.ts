/**
 * สตูดิโอวิดีโอโปรโมท — คลังท่าเคลื่อนไหว + ชุดเทศกาล (pure: ใช้ได้ทั้งหน้าเว็บ ตัววาด และ API)
 *   ท่าตั้งต้น (BASE_MOTIONS) อยู่ในโค้ด · ท่าที่ผู้ใช้ปรับแล้วบันทึกเอง = ตาราง erp_promo_video_motions (อ้างด้วย "c:<id>")
 *   ท่า = ฟังก์ชันจาก "ความคืบหน้า 0..1" → ขนาด/ความทึบ/เลื่อน/หมุน ของสินค้า 1 ชิ้นตอนโผล่
 *   ชุดเทศกาล = สีพื้น/สีเน้น + ลายประดับที่วาดหลังสินค้า (drawFestivalBack) และหน้าสินค้า (drawFestivalFront)
 */
import type { PromoMotionParams } from "./types";
import { MOTION_CATALOG, motionDef, type FxSlot } from "./motion-catalog";

/** (เทมเพลตที่วาดสินค้าเอง ใน template-engines ใช้แค่ scale/alpha/dx/dy/rot — ช่องเสริมด้านล่างไม่มีผลที่นั่น จึงใส่ alpha ไว้ให้ท่าดูนุ่มเสมอ)
 *  sx/sy = ยืดหดแยกแกน (เยลลี่/พลิก) · reveal = เผยทีละส่วน (ปัด/วงกลม · 0..1) · blur = px ที่ขนาดสินค้า 100 */
export type MotionPose = { scale: number; alpha: number; dx: number; dy: number; rot: number; sx?: number; sy?: number; reveal?: { kind: "wipe" | "circle"; p: number; dir: number[] }; blur?: number };
type MotionFn = (p: number, k: { overshoot: number; dir: number[] }) => MotionPose;

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);
const back = (p: number, c: number) => 1 + (c + 1) * Math.pow(p - 1, 3) + c * Math.pow(p - 1, 2);
const elastic = (p: number, amp: number) => (p <= 0 ? 0 : p >= 1 ? 1 : Math.pow(2, -10 * p) * Math.sin((p * 10 - 0.75) * ((2 * Math.PI) / 3)) * amp + 1);
const bounceOut = (p: number) => {
  const n = 7.5625, d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) return n * (p -= 1.5 / d) * p + 0.75;
  if (p < 2.5 / d) return n * (p -= 2.25 / d) * p + 0.9375;
  return n * (p -= 2.625 / d) * p + 0.984375;
};
const DIRS: Record<string, number[]> = { up: [0, 1], down: [0, -1], left: [1, 0], right: [-1, 0] };

/** ท่าตั้งต้น · dx/dy เป็นสัดส่วนของขนาดสินค้า */
const FNS: Record<string, MotionFn> = {
  pop: (p, k) => ({ scale: p > 0 ? back(p, 1.7 * k.overshoot) : 0, alpha: clamp(p * 3), dx: 0, dy: 0, rot: 0 }),
  bounce: (p, k) => ({ scale: p > 0 ? elastic(p, k.overshoot) : 0, alpha: clamp(p * 4), dx: 0, dy: 0, rot: 0 }),
  fade: (p) => ({ scale: 0.92 + 0.08 * easeOut(p), alpha: easeOut(p), dx: 0, dy: 0, rot: 0 }),
  rise: (p, k) => { const e = back(clamp(p), 1.2 * k.overshoot); return { scale: 1, alpha: clamp(p * 2.5), dx: k.dir[0] * (1 - e) * 0.9, dy: k.dir[1] * (1 - e) * 0.9, rot: 0 }; },
  drop: (p) => ({ scale: 1, alpha: clamp(p * 4), dx: 0, dy: -(1 - bounceOut(clamp(p))) * 1.4, rot: 0 }),
  zoom: (p, k) => ({ scale: 1 + (1 - back(clamp(p), 1.2 * k.overshoot)) * 1.6, alpha: clamp(p * 2), dx: 0, dy: 0, rot: 0 }),
  spin: (p, k) => ({ scale: p > 0 ? back(p, 1.2 * k.overshoot) : 0, alpha: clamp(p * 3), dx: 0, dy: 0, rot: (1 - easeOut(clamp(p))) * -Math.PI * 1.2 }),
  swing: (p, k) => ({ scale: p > 0 ? easeOut(clamp(p * 1.6)) : 0, alpha: clamp(p * 3), dx: 0, dy: 0, rot: Math.sin(p * Math.PI * 3) * (1 - p) * 0.5 * k.overshoot }),
  /* ท่าเข้าใหม่ 8 ท่า (2026-12-16) */
  flip: (p) => { const e = easeOut(clamp(p)); return { scale: 1, alpha: clamp(p * 4), dx: 0, dy: 0, rot: 0, sx: Math.max(0.02, Math.abs(Math.cos((1 - e) * Math.PI / 2))), sy: 1 }; },
  blur: (p) => { const e = easeOut(clamp(p)); return { scale: 1.06 - 0.06 * e, alpha: e, dx: 0, dy: 0, rot: 0, blur: (1 - e) * 14 }; },
  jelly: (p, k) => { if (p <= 0) return { scale: 0, alpha: 0, dx: 0, dy: 0, rot: 0 }; const w = Math.sin(p * Math.PI * 4) * (1 - p) * 0.35 * k.overshoot; return { scale: easeOut(clamp(p * 2.5)), alpha: clamp(p * 4), dx: 0, dy: 0, rot: 0, sx: 1 + w, sy: 1 - w }; },
  roll: (p, k) => { const e = back(clamp(p), 0.8 * k.overshoot); return { scale: 1, alpha: clamp(p * 3), dx: k.dir[0] * (1 - e) * 1.6, dy: k.dir[1] * (1 - e) * 1.6, rot: -(1 - easeOut(clamp(p))) * Math.PI * 2 * (k.dir[0] >= 0 ? 1 : -1) }; },
  wipe: (p, k) => ({ scale: 1, alpha: clamp(p * 2.5), dx: 0, dy: 0, rot: 0, reveal: { kind: "wipe", p: easeOut(clamp(p)), dir: k.dir } }),
  circle: (p) => ({ scale: 1, alpha: clamp(p * 2.5), dx: 0, dy: 0, rot: 0, reveal: { kind: "circle", p: easeOut(clamp(p)), dir: [0, 0] } }),
  glitch: (p, k) => { const j = p < 0.75 ? (Math.sin(p * 97) > 0 ? 1 : -1) * (1 - p) * 0.12 * k.overshoot : 0; return { scale: 1, alpha: p <= 0 ? 0 : p < 0.6 ? (Math.sin(p * 61) > -0.3 ? 1 : 0.25) : 1, dx: j, dy: j * 0.3, rot: 0 }; },
  farfly: (p, k) => { const e = back(clamp(p), 0.9 * k.overshoot); return { scale: 0.08 + 0.92 * e, alpha: clamp(p * 2), dx: 0, dy: -(1 - e) * 0.6, rot: 0 }; },
};
/** ท่าเข้าทั้งหมด (ชื่อ/คำอธิบายอยู่ในทะเบียน motion-catalog) */
export const BASE_MOTIONS: { key: string; name: string; name_en: string; dir?: boolean }[] = MOTION_CATALOG.filter((d) => d.cat === "in").map((d) => ({ key: d.key, name: d.name, name_en: d.name_en, dir: d.dir }));
export const isBaseMotion = (k: string) => k in FNS;

/** ท่าที่พร้อมใช้ (ตั้งต้น หรือ ที่ผู้ใช้บันทึก) */
export type ResolvedMotion = { base: string; speed: number; overshoot: number; dir: string };
export function resolveMotion(key: string | null | undefined, custom?: Record<string, { base: string; params: PromoMotionParams }>): ResolvedMotion {
  if (key && key.startsWith("c:") && custom?.[key.slice(2)]) {
    const c = custom[key.slice(2)];
    return { base: isBaseMotion(c.base) ? c.base : "pop", speed: clamp(c.params.speed ?? 1, 0.4, 2.5), overshoot: clamp(c.params.overshoot ?? 1, 0, 2.5), dir: c.params.dir ?? "up" };
  }
  return { base: key && isBaseMotion(key) ? key : "pop", speed: 1, overshoot: 1, dir: "up" };
}
/** ท่าหมวดอื่น (ท่าออก/วน/ข้อความ/เปลี่ยนฉาก/กล้อง/พื้นหลัง/ของตกแต่ง) ของช่อง slot · ไม่ตรงช่อง/ไม่มี = null */
export function resolveFx(key: string | null | undefined, slot: FxSlot, custom?: Record<string, { base: string; params: PromoMotionParams }>): ResolvedMotion | null {
  if (!key) return null;
  if (key.startsWith("c:")) {
    const c = custom?.[key.slice(2)];
    if (!c || motionDef(c.base)?.slot !== slot) return null;
    return { base: c.base, speed: clamp(c.params.speed ?? 1, 0.4, 2.5), overshoot: clamp(c.params.overshoot ?? 1, 0, 2.5), dir: c.params.dir ?? "up" };
  }
  return motionDef(key)?.slot === slot ? { base: key, speed: 1, overshoot: 1, dir: "up" } : null;
}
export const dirVec = (d: string) => DIRS[d] ?? DIRS.up;

/** ท่าของสินค้า ณ ความคืบหน้า p (0..1 ของเวลาโผล่ · speed ปรับแล้วข้างนอก) */
export function motionPose(m: ResolvedMotion, p: number): MotionPose {
  return FNS[m.base](clamp(p), { overshoot: m.overshoot, dir: DIRS[m.dir] ?? DIRS.up });
}

/* ───────── ชุดเทศกาล ───────── */
export type FestivalPack = { key: string; name: string; name_en: string; bg: string; accent: string; kind: "snow" | "confetti" | "lantern" | "hearts" | "water" | "sparkle"; big?: string;
  /** วันเทศกาล "MM-DD" (ใช้เตือน "อีก X วันถึง…" ในแผงเทมเพลต) · ตรุษจีนวันไม่ตายตัว → ตารางรายปี */
  date?: string; dates?: Record<number, string> };
export const FESTIVALS: FestivalPack[] = [
  { key: "xmas", name: "คริสต์มาส", name_en: "Christmas", bg: "#1F4D3A", accent: "#D94141", kind: "snow", date: "12-25" },
  { key: "sale1111", name: "11.11", name_en: "11.11 sale", bg: "#FFF1E6", accent: "#E8420F", kind: "confetti", big: "11.11", date: "11-11" },
  { key: "sale1212", name: "12.12", name_en: "12.12 sale", bg: "#FFF0F0", accent: "#D7263D", kind: "confetti", big: "12.12", date: "12-12" },
  { key: "newyear", name: "ปีใหม่", name_en: "New Year", bg: "#141B33", accent: "#F2C14E", kind: "sparkle", date: "01-01" },
  { key: "cny", name: "ตรุษจีน", name_en: "Chinese New Year", bg: "#B3121F", accent: "#F5C542", kind: "lantern", dates: { 2026: "02-17", 2027: "02-06", 2028: "01-26", 2029: "02-13", 2030: "02-03" } },
  { key: "valentine", name: "วาเลนไทน์", name_en: "Valentine's", bg: "#FFE3EA", accent: "#E0245E", kind: "hearts", date: "02-14" },
  { key: "songkran", name: "สงกรานต์", name_en: "Songkran", bg: "#DFF3FF", accent: "#1279C7", kind: "water", date: "04-13" },
];
export const festivalOf = (k: string | null | undefined) => FESTIVALS.find((f) => f.key === k) ?? null;
/** เทศกาลที่ใกล้สุดภายใน withinDays วัน (นับตามวันที่ในเครื่อง) → { pack, days } · ไม่มี = null */
export function nextFestival(now = new Date(), withinDays = 21): { pack: FestivalPack; days: number } | null {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let best: { pack: FestivalPack; days: number } | null = null;
  for (const f of FESTIVALS) {
    for (const y of [now.getFullYear(), now.getFullYear() + 1]) {
      const md = f.dates?.[y] ?? f.date; if (!md) continue;
      const [m, d] = md.split("-").map(Number);
      const days = Math.round((Date.UTC(y, m - 1, d) - today) / 86400000);
      if (days >= 0 && days <= withinDays && (!best || days < best.days)) best = { pack: f, days };
    }
  }
  return best;
}

/** สุ่มแบบคงที่ (เฟรมเดียวกันได้ภาพเดียวกันทุกครั้ง — จอกับไฟล์ตรงกัน) */
const rnd = (i: number, s: number) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

function heart(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x, y + r * 0.35);
  ctx.bezierCurveTo(x - r, y - r * 0.4, x - r * 0.5, y - r, x, y - r * 0.45);
  ctx.bezierCurveTo(x + r * 0.5, y - r, x + r, y - r * 0.4, x, y + r * 0.35); ctx.fill();
}

/** ลายหลังสินค้า (ตัวเลขเทศกาลจาง ๆ · โคมแขวน) */
export function drawFestivalBack(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, f: FestivalPack, font: string) {
  const u = Math.min(w, h) / 720;
  ctx.save();
  if (f.big) {
    ctx.globalAlpha *= 0.09; ctx.fillStyle = f.accent; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.font = `900 ${Math.round(w * 0.36)}px ${font}`;
    ctx.fillText(f.big, w / 2, h * 0.5 + Math.sin(t * 0.8) * 6 * u);
  }
  if (f.kind === "lantern") {
    for (let i = 0; i < 4; i++) {
      const x = w * (0.1 + i * 0.27), sway = Math.sin(t * 1.4 + i) * 0.08, len = h * (0.05 + rnd(i, 3) * 0.06);
      ctx.save(); ctx.translate(x, 0); ctx.rotate(sway);
      ctx.strokeStyle = f.accent; ctx.lineWidth = 2 * u; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, len); ctx.stroke();
      ctx.fillStyle = "#E8303A"; ctx.beginPath(); ctx.ellipse(0, len + 34 * u, 30 * u, 36 * u, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = f.accent; ctx.fillRect(-16 * u, len - 2 * u, 32 * u, 8 * u); ctx.fillRect(-16 * u, len + 66 * u, 32 * u, 8 * u);
      ctx.restore();
    }
  }
  ctx.restore();
}

/** ลายหน้าสินค้า (หิมะ · กระดาษสี · หัวใจ · หยดน้ำ · ประกาย) — บางพอไม่บังสินค้า */
export function drawFestivalFront(ctx: CanvasRenderingContext2D, w: number, h: number, t: number, f: FestivalPack) {
  const u = Math.min(w, h) / 720;
  ctx.save();
  const N = f.kind === "snow" ? 46 : f.kind === "lantern" ? 18 : 30;
  for (let i = 0; i < N; i++) {
    const sp = 0.05 + rnd(i, 1) * 0.08;                    // ความเร็วตก (สัดส่วนจอ/วินาที)
    const y = ((rnd(i, 2) + t * sp) % 1.1) - 0.05;
    const x = rnd(i, 4) + Math.sin(t * (0.6 + rnd(i, 5)) + i) * 0.02;
    const px = x * w, py = (f.kind === "hearts" || f.kind === "water" ? 1 - y : y) * h;
    const s = (0.5 + rnd(i, 6)) * u;
    ctx.globalAlpha = 0.55 + rnd(i, 7) * 0.4;
    if (f.kind === "snow") { ctx.fillStyle = "#ffffff"; ctx.beginPath(); ctx.arc(px, py, 5 * s, 0, Math.PI * 2); ctx.fill(); }
    else if (f.kind === "confetti" || f.kind === "lantern") {
      const cols = [f.accent, "#F5C542", "#2E9E5B", "#2563EB", "#ffffff"];
      ctx.fillStyle = cols[i % cols.length];
      ctx.save(); ctx.translate(px, py); ctx.rotate(t * 3 * (rnd(i, 8) - 0.5) + i); ctx.fillRect(-6 * s, -3 * s, 12 * s, 6 * s); ctx.restore();
    } else if (f.kind === "hearts") { ctx.fillStyle = i % 3 ? f.accent : "#ffffff"; heart(ctx, px, py, 12 * s); }
    else if (f.kind === "water") {
      ctx.fillStyle = "rgba(255,255,255,0.75)"; ctx.strokeStyle = f.accent; ctx.lineWidth = 1.5 * u;
      ctx.beginPath(); ctx.arc(px, py, 9 * s, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else {
      ctx.fillStyle = i % 2 ? f.accent : "#ffffff";
      const tw = 0.5 + 0.5 * Math.sin(t * 4 + i * 1.7); const r = 7 * s * tw;
      ctx.beginPath(); ctx.moveTo(px, py - r * 2); ctx.lineTo(px + r * 0.5, py); ctx.lineTo(px, py + r * 2); ctx.lineTo(px - r * 0.5, py); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(px - r * 2, py); ctx.lineTo(px, py + r * 0.5); ctx.lineTo(px + r * 2, py); ctx.lineTo(px, py - r * 0.5); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}
