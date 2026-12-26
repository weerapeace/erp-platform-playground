import { describe, expect, it } from "vitest";
import { AVATAR_POSES, MOOD_ACT, MOTION_CLIP, POSE_FACE, cleanPose, deform, motionAt, type MotionAct } from "../avatar-motion";
import { AVATAR_DEFAULT, AVATAR_MOODS, normalizeAvatar, setAvatarField } from "../avatar-parts";

describe("avatar-motion", () => {
  it("ท่าประจำตัวเก็บกับตัวละคร · ค่าแปลก/ของเก่า = ยืนหายใจ", () => {
    expect(normalizeAvatar({ pose: "mad" }).pose).toBe("mad");
    expect(normalizeAvatar({ pose: "wave" }).pose).toBe("idle");   // ท่าที่เอาออกแล้ว
    expect(normalizeAvatar({}).pose).toBe("idle");
    expect(cleanPose("<x>")).toBe("idle");
    expect(setAvatarField({ ...AVATAR_DEFAULT, pose: "dance" }, "g", "m").pose).toBe("dance");
  });
  it("ทุกท่าและทุกอารมณ์มีคลิป · มีชื่ออังกฤษครบ", () => {
    for (const p of AVATAR_POSES) { expect(p.en).toBeTruthy(); if (p.key !== "still") expect(MOTION_CLIP[p.key]).toBeTruthy(); }
    for (const m of AVATAR_MOODS) expect(MOTION_CLIP[MOOD_ACT[m.anim]]).toBeTruthy();
  });
  it("GIF วนต่อเนื่อง: เฟรมแรกกับเฟรมสุดท้ายอยู่ท่าเดียวกัน", () => {
    for (const act of Object.keys(MOTION_CLIP) as MotionAct[]) {
      const d = MOTION_CLIP[act].dur, a = motionAt(act, 0, 0, 0, d), b = motionAt(act, d - 1e-4, d - 1e-4, 0, d);
      expect(b.fx?.k ?? 0).toBeLessThan(0.02);
      for (const k of Object.keys(a.body) as (keyof typeof a.body)[]) expect(Math.abs(b.body[k] - a.body[k]), `${act}.${k}`).toBeLessThan(0.05);
    }
  });
  it("เท้าไม่ลอยตอนไม่กระโดด · ไม่มีจุดไหนกลายเป็น NaN", () => {
    for (const act of ["idle", "dance", "nod", "cry", "shy", "sway", "slow"] as const) for (let t = 0; t < 5; t += 0.21) {
      const [x, y] = deform(182, 584, motionAt(act, t, t).body);
      expect(Math.abs(x - 182)).toBeLessThan(1); expect(Math.abs(y - 584)).toBeLessThan(0.5);
    }
  });
  it("ท่าอารมณ์: เปลี่ยนหน้า + มีของวาดทับ แล้วกลับมาท่ายืน · ชิ้นหน้าตามีจริงในคลัง", () => {
    for (const act of ["mad", "cry", "shy", "shock"] as const) {
      const mid = motionAt(act, 1.4, 1.4), end = motionAt(act, 9, MOTION_CLIP[act].dur);
      expect(mid.face).toBe(act); expect(mid.fx?.kind).toBe(act); expect(mid.fx!.k).toBeGreaterThan(0.7); expect(mid.fx!.p).toBeGreaterThan(0);
      expect(end.fx).toBeNull(); expect(end.face).not.toBe(act);
    }
    for (const f of Object.values(POSE_FACE)) { const n = normalizeAvatar({ ...f }); for (const [k, v] of Object.entries(f)) expect(n[k as "eyes"]).toBe(v); }
  });
});
