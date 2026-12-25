/**
 * 📦 ชุดตัวละครที่ส่งขึ้นเว็บ (pack) — รหัสในตัวเดียวบอกครบ: id · รุ่น · ขนาด · พื้นที่เผื่อ (เว็บร้านจองที่ให้ภาพได้ก่อนโหลด)
 * ไฟล์ใน R2: mascots/<id>/v<รุ่น>/{pack.json, base|eyes|hand|still(-s).webp} · รุ่นใหม่ = โฟลเดอร์ใหม่ (ของเก่าไม่ถูกทับ เว็บที่ใช้อยู่ไม่พัง)
 */
import { MASCOT_PAD, type MascotEye, type MascotMap, type MascotPad, type MascotPlay, type MascotRig } from "./engine";
import { cleanPlay, isBuiltin, MASCOT_REF, type BuiltinId } from "./rig";

export type MascotPack = {
  W: number; H: number; eyes: MascotEye[]; atlas: [number, number]; hand: { x: number; y: number; w: number; h: number } | null;
  map: MascotMap | null; pad: MascotPad; play: MascotPlay;
  /** ตัวที่มีให้ = ชื่อ · ตัวที่สร้างเอง = ข้อมูลข้อต่อ */
  rig: BuiltinId | MascotRig;
};
export const PACK_FILES = ["base", "base-s", "eyes", "eyes-s", "hand", "hand-s", "still", "still-s"] as const;
export type PackFile = (typeof PACK_FILES)[number];

export const packDir = (id: string, ver: number) => `mascots/${id}/v${ver}`;
export const packRef = (id: string, ver: number, W: number, H: number, pad: MascotPad = MASCOT_PAD) => `pack:${id}:${ver}:${W}x${H}x${Math.round(pad.x)}x${Math.round(pad.top)}`;
export function parseRef(ref: string) {
  const m = MASCOT_REF.exec(ref); if (!m) return null;
  return { id: m[1], ver: +m[2], W: +m[3], H: +m[4], pad: { x: +m[5], top: +m[6], bottom: MASCOT_PAD.bottom }, dir: packDir(m[1], +m[2]) };
}

const numeric = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && Math.abs(v) < 20000;
const onlyNums = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.length <= n + 1 && v.every(numeric);
const rec = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const box = (v: unknown) => { const o = rec(v); return o && [o.x, o.y, o.w, o.h].every(numeric) ? { x: o.x as number, y: o.y as number, w: o.w as number, h: o.h as number } : null; };

/** ตรวจ pack ที่หน้าจอส่งมา (ไปโผล่บนเว็บร้านจริง) · null = ใช้ไม่ได้ */
export function cleanPack(raw: unknown): MascotPack | null {
  const p = rec(raw); if (!p || !numeric(p.W) || !numeric(p.H) || !onlyNums(p.atlas, 2)) return null;
  const pad = rec(p.pad), eyes = (Array.isArray(p.eyes) ? p.eyes : []).slice(0, 2).map((e) => { const b = box(e), ay = rec(e)?.ay; return b && numeric(ay) ? { ...b, ay } : null; });
  if (!pad || ![pad.x, pad.top, pad.bottom].every(numeric) || eyes.some((e) => !e)) return null;
  const m = rec(p.map), b64 = (v: unknown): v is string => typeof v === "string" && v.length < 60000 && /^[A-Za-z0-9+/=]*$/.test(v);
  const map = m && numeric(m.nx) && numeric(m.ny) && b64(m.h) && b64(m.b) ? { nx: m.nx, ny: m.ny, h: m.h, b: m.b } : null;
  const rig = isBuiltin(p.rig) ? p.rig : cleanRig(p.rig); if (!rig) return null;
  return { W: p.W, H: p.H, atlas: [p.atlas[0], p.atlas[1]], eyes: eyes as MascotEye[], hand: box(p.hand), map, rig, play: cleanPlay(p.play), pad: { x: pad.x as number, top: pad.top as number, bottom: pad.bottom as number } };
}
function cleanRig(raw: unknown): MascotRig | null {
  const r = rec(raw); if (!r || !onlyNums(r.neck, 2) || !onlyNums(r.head, 4) || !onlyNums(r.chin, 2) || !numeric(r.cx) || !onlyNums(r.hair, 6)) return null;
  const rig: MascotRig = { neck: [r.neck[0], r.neck[1]], head: [r.head[0], r.head[1], r.head[2], r.head[3]], chin: [r.chin[0], r.chin[1]], cx: r.cx, hair: r.hair, wink: r.wink === 0 ? 0 : 1, tilt: r.tilt === 1 ? 1 : -1, s: numeric(r.s) ? r.s : 1 };
  const a = rec(r.arm);
  if (a) {
    const joints = (Array.isArray(a.joints) ? a.joints : []).slice(0, 4).map((x) => {
      const j = rec(x), g = rec(j?.seg);
      if (!j || !g || !onlyNums(j.p, 2) || !onlyNums(g.a, 2) || !onlyNums(g.b, 2) || ![j.lift, j.swing, j.ph, j.idle, j.iw, g.r].every(numeric)) return null;
      return { p: [j.p[0], j.p[1]] as [number, number], lift: j.lift as number, swing: j.swing as number, ph: j.ph as number, idle: j.idle as number, iw: j.iw as number, seg: { a: [g.a[0], g.a[1]] as [number, number], b: [g.b[0], g.b[1]] as [number, number], r: g.r as number } };
    });
    if (joints.some((j) => !j)) return null;
    rig.arm = { dir: a.dir === 1 ? 1 : -1, back: a.back === true, joints: joints as NonNullable<MascotRig["arm"]>["joints"] };
  }
  return rig;
}
