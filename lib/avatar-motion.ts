/**
 * ท่าขยับของตัวละครจิบิ 2D (ของกลาง components/avatar-maker/motion.tsx) — คณิตล้วน ไม่แตะจอ · คู่มือ docs/avatar-motion.md
 *   ทุกชิ้นวาดบนตัวเปล่าท่าเดียวกัน → ดัดรูปรวมทั้งตัวบนตาข่ายเดียว (deform) ใช้ได้กับทุกชุด/ผม ไม่ต้องวาดเพิ่ม
 *   โกรธ = หน้าโกรธจากชิ้นเดิมในคลัง (คิ้ว angry + ปาก frown) + ตัวสั่น กระทืบเท้า ควันออกหู (วาดใน motion-gl)
 */
export const MOTION_PAD = 40;          // ที่ว่างรอบภาพ 362×620 ให้กระโดด/ควันออกหูไม่ตกขอบ
const CX = 182, FLOOR = 584;           // กลางตัว · พื้นรองเท้า

/** ท่าที่คนเลือกได้ (เก็บใน AvatarConfig.pose) · still = ภาพนิ่ง */
export type AvatarPose = "idle" | "jump" | "dance" | "nod" | "shy" | "mad" | "cry" | "shock" | "still";
/** ท่าที่เล่นจริง (รวมท่าของอารมณ์วันนี้) */
export type MotionAct = Exclude<AvatarPose, "still"> | "sway" | "slow";
export const AVATAR_POSES: { key: AvatarPose; th: string; en: string }[] = [
  { key: "idle", th: "ยืนหายใจ", en: "Breathing" }, { key: "jump", th: "กระโดดดีใจ", en: "Happy jump" },
  { key: "dance", th: "เต้น", en: "Dance" }, { key: "nod", th: "พยักหน้า", en: "Nod" },
  { key: "shy", th: "เขิน", en: "Shy" }, { key: "mad", th: "โกรธ", en: "Angry" },
  { key: "cry", th: "ร้องไห้", en: "Crying" }, { key: "shock", th: "ตกใจ", en: "Shocked" }, { key: "still", th: "อยู่นิ่ง", en: "Stay still" },
];
export const cleanPose = (v: unknown): AvatarPose => AVATAR_POSES.find((p) => p.key === v)?.key ?? "idle";
/** ท่าที่เปลี่ยนหน้า: ชิ้นหน้าตาตั้งต้นที่สวมแทน (ไม่ต้องวาดเพิ่ม) */
export const POSE_FACE = {
  joy: { eyes: "happy", mouth: "open" }, mad: { brows: "angry", mouth: "frown" }, cry: { eyes: "happy", brows: "worried", mouth: "frown" },
  shy: { eyes: "gentle", brows: "worried", mouth: "smile" }, shock: { eyes: "round", brows: "soft", mouth: "o" },
} as const;
/** ท่าของอารมณ์วันนี้ (AvatarMoodDef.anim) */
export const MOOD_ACT: Record<"jump" | "sway" | "breathe" | "shiver", MotionAct> = { jump: "jump", sway: "sway", breathe: "slow", shiver: "mad" };

/** ความยาว 1 รอบ (วิ) · พักก่อนเล่นซ้ำ (วิ) — เริ่มและจบที่ท่ายืนเสมอ */
export const MOTION_CLIP: Record<MotionAct, { dur: number; rest: number }> = {
  idle: { dur: 3, rest: 0 }, jump: { dur: 2.1, rest: 3.5 }, dance: { dur: 4.8, rest: 3 }, nod: { dur: 2.1, rest: 3.5 }, 
  mad: { dur: 3.2, rest: 2.6 }, shy: { dur: 3.6, rest: 1.6 }, cry: { dur: 3.6, rest: 1.2 }, shock: { dur: 2.4, rest: 2.8 },
  sway: { dur: 4.4, rest: 0 }, slow: { dur: 4.2, rest: 0 },
};

type Pt2 = [number, number];
export type Body = { breath: number; head: number; headY: number; arms: number; hip: number; sq: number; lift: number; x: number };
export type MotionFace = "open" | "shut" | keyof typeof POSE_FACE;
/** ของที่วาดทับตามอารมณ์ (components/avatar-maker/motion-fx) · k = แรงแค่ไหน 0-1 · p = ไปถึงไหนแล้ว 0-1 */
export type MotionFx = { kind: "mad" | "cry" | "shy" | "shock"; k: number; p: number };
export type MotionFrame = { body: Body; face: MotionFace; fx: MotionFx | null };
const S = Math.sin, TAU = Math.PI * 2;
export const smooth = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };

/** ท่า ณ เวลาหนึ่ง · loop = ความยาวไฟล์ GIF (วิ) ให้เฟรมสุดท้ายต่อเฟรมแรกพอดี · t = เวลาเดินต่อเนื่อง (หายใจ/กะพริบ) · at = วินาทีในรอบท่า (นอกรอบ = ยืนหายใจ) */
export function motionAt(act: MotionAct, t: number, at: number, seed = 0, loop = 0): MotionFrame {
  const w = loop ? (TAU * Math.max(1, Math.round(loop / 3))) / loop : TAU / (act === "slow" ? MOTION_CLIP.slow.dur : MOTION_CLIP.idle.dur), u = t + seed * 1.7;
  const amp = act === "slow" ? 1.7 : 1;
  const b: Body = { breath: amp * S(u * w), head: 0.022 * S(loop ? u * w : u * w * 0.5), headY: 0.8 * amp * S(u * w - 0.6), arms: 0.03 * S(u * w - 0.4), hip: 0, sq: 0, lift: 0, x: 0 };
  const cyc = loop ? u % loop : (u + seed * 0.9) % 3.7;
  let face: MotionFace = cyc > 1 && cyc < 1.13 ? "shut" : "open", fx: MotionFx | null = null;
  const { dur } = MOTION_CLIP[act];
  if (at < 0 || at >= dur) return { body: b, face, fx };
  const env = smooth(0, 0.3, at) * (1 - smooth(dur - 0.3, dur, at));
  if (act === "jump") {
    const k = (at % 1.05) / 1.05; face = "joy";
    if (k < 0.2) b.sq = -0.07 * S((k / 0.2) * (Math.PI / 2));
    else if (k < 0.75) { const j = (k - 0.2) / 0.55; b.lift = 152 * j * (1 - j); b.sq = 0.05 * (1 - 2 * j) ** 2; b.arms = -0.28 * S(j * Math.PI); }
    else b.sq = -0.06 * S(((k - 0.75) / 0.25) * Math.PI);
  } else if (act === "dance") {
    const q = at * (TAU / 1.2); face = "joy";
    b.hip = 9 * env * S(q); b.head += -0.075 * env * S(q - 0.35); b.arms = 0.16 * env * S(q); b.sq = -0.022 * env * Math.abs(S(q));
  } else if (act === "nod") b.headY += 5 * env * Math.max(0, S(at * (TAU / 0.7)));
  else if (act === "mad") {
    // อั้น (ตัวพอง ก้มหน้า สั่นแรงขึ้น) → กระทืบเท้า 4 ที ควันออกหู 2 รอบ
    const hold = smooth(0.1, 0.9, at) * (1 - smooth(0.9, 1.05, at)), go = smooth(0.95, 1.1, at) * (1 - smooth(2.7, 2.95, at));
    face = "mad"; fx = { kind: "mad", k: env * (0.9 + 0.1 * S(at * 14)), p: 0 };
    b.breath += 1.8 * hold; b.headY += 3 * hold + 2 * go; b.x = (1.6 * hold + 1.1 * go) * S(at * 58); b.arms = b.arms * (1 - env) - 0.12 * env;
    const k = ((at - 0.95) % 0.45) / 0.45, side = Math.floor((at - 0.95) / 0.45) % 2 ? 1 : -1;
    if (go) { b.lift = 13 * go * Math.max(0, S(k * Math.PI * 1.6)); b.sq = k > 0.625 ? -0.045 * go * S(((k - 0.625) / 0.375) * Math.PI) : 0; b.head += 0.05 * go * side * S(k * Math.PI); fx.p = ((at - 0.95) % 0.9) / 0.9; }
  } else if (act === "cry") {
    // ก้มหน้าสะอื้นเป็นจังหวะ ไหล่กระตุก
    const sob = Math.max(0, S(at * (TAU / 0.6))) ** 2;
    face = "cry"; fx = { kind: "cry", k: env, p: (at / 0.9) % 1 };
    b.breath += 1.5 * env * sob; b.headY += env * (4 - 3 * sob); b.head += 0.035 * env * S(at * (TAU / 1.8)); b.arms = b.arms * (1 - env) - 0.05 * env * sob; b.sq = -0.012 * env * (1 - sob);
  } else if (act === "shy") {
    // บิดตัวไปมาช้า ๆ เอียงคอก้มหน้า
    const q = at * (TAU / 1.2);
    face = "shy"; fx = { kind: "shy", k: env, p: (at / 1.8) % 1 };
    b.hip = 7 * env * S(q); b.head += env * (0.07 - 0.03 * S(q - 0.5)); b.headY += 2.5 * env; b.arms = b.arms * (1 - env) + 0.07 * env * S(q); b.sq = -0.01 * env;
  } else if (act === "shock") {
    // สะดุ้งลอย → ตัวแข็งยืดค้าง สั่น → ผ่อน
    const j = Math.min(1, Math.max(0, (at - 0.12) / 0.42)), stiff = smooth(0.12, 0.3, at) * (1 - smooth(1.9, 2.3, at));
    face = "shock"; fx = { kind: "shock", k: 1 - smooth(1.95, 2.3, at), p: Math.min(1, at / 2) };
    b.lift = 120 * j * (1 - j); b.sq = 0.04 * stiff - 0.05 * S(Math.min(1, at / 0.12) * Math.PI); b.arms = b.arms * (1 - stiff) - 0.24 * stiff; b.head *= 1 - stiff; b.x = 1.3 * stiff * smooth(0.55, 0.7, at) * S(at * 52);
  }
  else if (act === "sway") { const q = u * (TAU / 2.2); b.hip = 5 * S(q); b.head += -0.045 * S(q - 0.35); }
  else if (act === "slow") b.head += 0.03;
  return { body: b, face, fx };
}

/** จุดในภาพนิ่ง → จุดหลังขยับ */
export function deform(x: number, y: number, p: Body): Pt2 {
  const dx = x - CX, ad = Math.abs(dx), side = dx < 0 ? -1 : 1;
  let X = x, Y = y;
  // แขนสองข้างแกว่งเบา ๆ รอบไหล่
  const wa = smooth(42, 60, ad) * smooth(335, 385, y) * (1 - smooth(456, 476, y));
  if (wa) { const a = p.arms * side * wa, px = CX + side * 40, rx = X - px, ry = Y - 338; X = px + rx * Math.cos(a) - ry * S(a); Y = 338 + rx * S(a) + ry * Math.cos(a); }
  // หายใจ: อกพอง ไหล่ยก
  X += dx * 0.016 * p.breath * smooth(318, 350, y) * (1 - smooth(390, 440, y));
  Y -= 2.6 * p.breath * (1 - smooth(330, 470, y));
  // โยกสะโพก (เท้าอยู่กับที่)
  X += p.hip * (1 - smooth(430, 575, y));
  // หัวเอียงรอบคอ
  const wh = 1 - smooth(300, 324, y);
  if (wh) { const a = p.head * wh, px = CX + p.hip, rx = X - px, ry = Y - 312; X = px + rx * Math.cos(a) - ry * S(a); Y = 312 + rx * S(a) + ry * Math.cos(a) + p.headY * wh; }
  // ยืด/ยุบจากพื้น + ลอย + สั่น
  return [CX + (X - CX) * (1 - p.sq * 0.6) + p.x, FLOOR - (FLOOR - Y) * (1 + p.sq) - p.lift];
}
