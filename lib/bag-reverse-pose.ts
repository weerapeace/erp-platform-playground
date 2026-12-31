/**
 * 🧭 เลื่อนและหมุนอะไหล่ครบ 3 แกน (สูตรบริสุทธิ์) — ใช้ทั้งแถบปรับในแผงและลูกศรบนภาพ 3 มิติ
 *   แกนเทียบกับผิวตรงจุดติด: X = ซ้ายขวา · Y = ขึ้นลง · Z = ลอยออกจากผิว/จมลงไป (มม.) · หมุนรอบแกนเดียวกัน (องศา)
 *   อะไหล่ที่วางเอง: X Y = ตำแหน่งบนชิ้น (แพทเทิร์นเปลี่ยนตาม) · ป้าย X Y และตัวปิด Y = จุดบนแพทเทิร์นเช่นกัน
 *   Z การเอียง และทุกแกนของห่วงคล้องสาย = เฉพาะภาพ 3 มิติ เก็บใน S.pose
 *   ตัวปิดฝาไม่มี X: อยู่กึ่งกลางฝาเสมอ (เลื่อนข้างแล้วฝาในต้องกลับด้าน เสี่ยงตัดผิด)
 */
import { addonOf, isAddon, turnTo } from "@/lib/bag-reverse-addons";
import { ADD_LIM } from "@/lib/bag-reverse-addon-kinds";
import { clamp, type AddId, type BagModel, type PartId, type Pose, type PoseSlot, type ReverseState } from "@/lib/bag-reverse";

export type AxisKey = "x" | "y" | "z" | "rx" | "ry" | "rz";
export const AXIS_KEYS: AxisKey[] = ["x", "y", "z", "rx", "ry", "rz"];
export type Grip = AddId | PoseSlot;
export type AxisRow = { k: AxisKey; value: number; min: number; max: number };
const r1 = (v: number) => Math.round(v * 10) / 10, r3 = (v: number) => Math.round(v * 1000) / 1000;
const isAd = (g: Grip): g is AddId => isAddon(g as PartId);

/** ค่าปัจจุบันของทุกแกนที่ปรับได้ */
export function axisRows(m: BagModel, S: ReverseState, g: Grip): AxisRow[] {
  const Z = ADD_LIM.z, turn = (k: "rx" | "ry" | "rz", v: number): AxisRow => ({ k, value: v, min: -180, max: 180 });
  if (isAd(g)) { const a = addonOf(S, g); if (!a) return []; const d = m.piece(a.on); return [{ k: "x", value: Math.round(a.x * d.w * 10), min: -Math.round(d.w * 5), max: Math.round(d.w * 5) }, { k: "y", value: Math.round(a.y * d.h * 10), min: 0, max: Math.round(d.h * 10) }, { k: "z", value: a.z ?? 0, min: Z[0], max: Z[1] }, turn("rx", a.rx ?? 0), turn("ry", a.ry ?? 0), turn("rz", a.rot)]; }
  const p = S.pose[g] ?? {}, W = Math.round(S.P.W * 5), H = Math.round(S.P.H * 5), out: AxisRow[] = [];
  if (g === "lab") out.push({ k: "x", value: Math.round(S.hw.lx * 10), min: -2 * W, max: 2 * W }, { k: "y", value: Math.round(S.hw.ly * 10), min: -2 * H, max: 2 * H });
  else if (g === "clo") out.push({ k: "y", value: Math.round(S.hw.cy * 10), min: -15, max: 15 });
  else out.push({ k: "x", value: p.x ?? 0, min: -60, max: 60 }, { k: "y", value: p.y ?? 0, min: -60, max: 60 });
  return [...out, { k: "z", value: p.z ?? 0, min: Z[0], max: Z[1] }, turn("rx", p.rx ?? 0), turn("ry", p.ry ?? 0), turn("rz", p.rz ?? 0)];
}
/** ตั้งค่าแกนเดียว (S ต้องเป็นสถานะที่ m อ่านอยู่) */
export function setAxis(m: BagModel, S: ReverseState, g: Grip, k: AxisKey, v: number) {
  const row = axisRows(m, S, g).find((r) => r.k === k); if (!row || !Number.isFinite(v)) return; const n = k[0] === "r" ? (Math.abs(v) <= 180 ? r1(v) : turnTo(v)) : r1(clamp(v, row.min, row.max));
  if (isAd(g)) { const a = addonOf(S, g)!, d = m.piece(a.on); if (k === "x") a.x = r3(clamp(n / 10 / d.w, -0.5, 0.5)); else if (k === "y") a.y = r3(clamp(n / 10 / d.h, 0, 1)); else if (k === "rz") a.rot = n; else if (n) a[k] = n; else delete a[k]; return; }
  if ((g === "lab" && (k === "x" || k === "y")) || (g === "clo" && k === "y")) { const from = JSON.parse(JSON.stringify(S)) as ReverseState, was = g === "clo" ? S.hw.cy : k === "x" ? S.hw.lx : S.hw.ly, dv = n / 10 - was; m.move("TR", g === "clo" ? "cy" : "lxy", k === "x" ? dv : 0, k === "y" ? dv : 0, from); return; }
  const p: Pose = { ...S.pose[g] }; if (n) p[k] = n; else delete p[k]; if (Object.keys(p).length) S.pose[g] = p; else delete S.pose[g];
}
/** ลอย เอียง หรือเลื่อนเฉพาะภาพอยู่ไหม */
export const isPosed = (S: ReverseState, g: Grip): boolean => { if (isAd(g)) { const a = addonOf(S, g); return !!a && !!(a.z || a.rx || a.ry); } return !!S.pose[g]; };
/** กลับไปแนบผิว ตำแหน่งบนแพทเทิร์นคงเดิม */
export function flatten(S: ReverseState, g: Grip) { if (isAd(g)) { const a = addonOf(S, g); if (a) { delete a.z; delete a.rx; delete a.ry; } } else delete S.pose[g]; }

type V = readonly [number, number, number];
export type Frame = { c: V; /** ขวา */ r: V; /** บน */ u: V; /** ออกนอกผิว */ n: V };
/** เมทริกซ์ 4×4 (เรียงตามแถว) ที่เลื่อน/หมุนของรอบจุด c ตามแกนของผิว · ระยะเป็น มม. */
export function poseMatrix(f: Frame, p: Pose): number[] {
  const D = Math.PI / 180, [cx, sx, cy, sy, cz, sz] = [p.rx ?? 0, p.ry ?? 0, p.rz ?? 0].flatMap((a) => [Math.cos(a * D), Math.sin(a * D)]);
  const E = [[cy * cz, -cy * sz, sy], [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy], [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy]], B = [0, 1, 2].map((i) => [f.r[i], f.u[i], f.n[i]]);
  const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => { let q = 0; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) q += B[i][a] * E[a][b] * B[j][b]; return q; })), go = [(p.x ?? 0) / 10, (p.y ?? 0) / 10, (p.z ?? 0) / 10];
  return [0, 1, 2].flatMap((i) => [...R[i], f.c[i] + B[i][0] * go[0] + B[i][1] * go[1] + B[i][2] * go[2] - (R[i][0] * f.c[0] + R[i][1] * f.c[1] + R[i][2] * f.c[2])]).concat([0, 0, 0, 1]);
}
