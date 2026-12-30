/** 💡 แสง 4 บรรยากาศของภาพกระเป๋า 3 มิติ — ใช้ร่วมกัน: แต่งกระเป๋า (./engine) · แกะแบบจากใบจริง (components/bag-reverse/scene) */
import type { Three } from "@/lib/three-loader";
import type { LookLight, Mood } from "@/lib/bag-look";

/** พื้นหลัง · สีไฟ · แรงไฟหลัก · แสงรอบ · แผงไฟสะท้อน [x,y,z,ขนาด,แรง,ขาว] · แสงฉาก */
export const MOOD: Record<Mood, { bg: string; sun: string; key: number; hemi: number; box: number[][]; env: number }> = {
  studio: { bg: "#f4f2f0", sun: "#ffffff", key: 0.62, hemi: 0.27, box: [[60, 50, 40, 50, 4, 1], [-70, 30, 20, 40, 1.9, 1], [0, 80, 0, 60, 2.4, 1], [45, 12, 80, 46, 1.2, 1]], env: 0.28 },
  soft: { bg: "#faf3f1", sun: "#fff8f4", key: 0.34, hemi: 0.27, box: [[0, 90, 0, 150, 1.9, 1], [80, 20, 30, 80, 1.1, 1], [-80, 20, 30, 80, 1.1, 1], [45, 12, 80, 46, 1, 1]], env: 0.3 },
  sun: { bg: "#f6e6d2", sun: "#ffd9a3", key: 1, hemi: 0.14, box: [[80, 30, 40, 34, 5.6, 0], [-60, 40, -20, 60, 0.9, 1], [45, 12, 80, 46, 1.2, 0]], env: 0.22 },
  dark: { bg: "#231d20", sun: "#ffeef0", key: 0.8, hemi: 0.1, box: [[75, 35, 10, 22, 6.4, 1], [-75, 35, 10, 16, 5.6, 1], [0, 85, -20, 40, 1.6, 1], [45, 12, 80, 30, 1.2, 1]], env: 0.16 },
};
export const moodBg = (m: Mood) => MOOD[m].bg;
/** ห้องไฟสำหรับเงาสะท้อน (ส่งเข้า PMREM) — แผงไฟหมุนตามทิศแสง · ใช้เสร็จเรียก free() */
export function moodRoom(T: Three, l: Pick<LookLight, "mood" | "dir">, spin = -0.6) {
  const m = MOOD[l.mood], a = (l.dir * Math.PI) / 180 + spin, s = new T.Scene(), junk: Three[] = []; s.background = new T.Color(m.env, m.env, m.env);
  for (const [x, y, z, size, p, white] of m.box) {
    const o = new T.Mesh(new T.PlaneGeometry(size, size * 1.3), new T.MeshBasicMaterial({ color: new T.Color(p, p * (white ? 1 : 0.8), p * (white ? 1 : 0.55)), side: 2 }));
    o.position.set(x * Math.cos(a) - z * Math.sin(a), y, x * Math.sin(a) + z * Math.cos(a)); o.lookAt(0, 0, 0); s.add(o); junk.push(o);
  }
  const floor = new T.Mesh(new T.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: new T.Color(m.bg).convertSRGBToLinear().multiplyScalar(0.28) })); floor.position.y = -60; s.add(floor); junk.push(floor);
  return { scene: s, free: () => junk.forEach((o) => { o.geometry.dispose(); o.material.dispose(); }) };
}
