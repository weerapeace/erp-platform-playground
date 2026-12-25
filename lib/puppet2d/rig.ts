/**
 * สตูดิโอขยับรูปวาด — กระดูกและน้ำหนัก (pure · เทสต์ lib/__tests__/puppet2d.test.ts)
 */
import type { Bone, Pt, PuppetDoc, PuppetLayer } from "./types";

/** เมทริกซ์ 2 มิติ [a b c d e f] แบบเดียวกับ canvas */
export type Mat = [number, number, number, number, number, number];
export const ID: Mat = [1, 0, 0, 1, 0, 0];
const D = Math.PI / 180;
export const mul = (m: Mat, n: Mat): Mat => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
export const apply = (m: Mat, x: number, y: number): Pt => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
const rotAt = (x: number, y: number, deg: number): Mat => {
  const c = Math.cos(deg * D), s = Math.sin(deg * D);
  return [c, s, -s, c, x - c * x + s * y, y - s * x - c * y];
};
export const ss = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1e-9))); return t * t * (3 - 2 * t); };
/** องศา → ช่วง -180..180 */
export const wrapDeg = (d: number) => { const r = ((d + 180) % 360 + 360) % 360 - 180; return r === -180 ? 180 : r; };

/** มุมของกระดูกแต่ละตัว + เลื่อนทั้งตัว */
export type Pose = { rot: Record<string, number>; x: number; y: number };
export const REST: Pose = { rot: {}, x: 0, y: 0 };

/** เรียงแม่มาก่อนลูก · แม่หาย/วนเป็นวง = ถือว่าไม่มีแม่ */
export function boneOrder(bones: readonly Bone[]): Bone[] {
  const by = new Map(bones.map((b) => [b.id, b]));
  const out: Bone[] = [], state = new Map<string, 1 | 2>();
  const visit = (b: Bone) => {
    if (state.has(b.id)) return;
    state.set(b.id, 1);
    const p = b.parent ? by.get(b.parent) : undefined;
    if (p && !state.has(p.id)) visit(p);
    state.set(b.id, 2); out.push(b);
  };
  bones.forEach(visit);
  return out;
}

export function worldMats(bones: readonly Bone[], pose: Pose): Map<string, Mat> {
  const out = new Map<string, Mat>();
  const base: Mat = [1, 0, 0, 1, pose.x, pose.y];
  for (const b of boneOrder(bones)) out.set(b.id, mul((b.parent && out.get(b.parent)) || base, rotAt(b.x, b.y, pose.rot[b.id] ?? 0)));
  return out;
}
export const matDeg = (m: Mat) => Math.atan2(m[1], m[0]) / D;

/** ลูกหลานทั้งหมดของกระดูก (รวมตัวเอง) */
export function boneTree(bones: readonly Bone[], id: string): Set<string> {
  const out = new Set([id]);
  for (let grew = true; grew;) { grew = false; for (const b of bones) if (b.parent && out.has(b.parent) && !out.has(b.id)) { out.add(b.id); grew = true; } }
  return out;
}

/** ลากปลายกระดูกไปที่ target → มุมใหม่ของกระดูกตัวนั้น (ต่อเนื่องจากมุมเดิม ไม่กระโดดข้ามรอบ) */
export function aimBone(bones: readonly Bone[], pose: Pose, id: string, target: Pt): number {
  const b = bones.find((x) => x.id === id); if (!b) return 0;
  const cur = pose.rot[id] ?? 0;
  const m = worldMats(bones, pose).get(id)!;
  const pv = apply(m, b.x, b.y), tip = apply(m, b.tx, b.ty);
  if (Math.hypot(target.x - pv.x, target.y - pv.y) < 1) return cur;
  const want = Math.atan2(target.y - pv.y, target.x - pv.x) / D, now = Math.atan2(tip.y - pv.y, tip.x - pv.x) / D;
  return Math.max(-360, Math.min(360, cur + wrapDeg(want - now)));
}

/** จัดกระดูก: ย้ายจุดต่อ 1 จุด → ทุกปลาย/จุดหมุนที่ทับกันอยู่ย้ายตาม (แขนไม่หลุดจากกัน) */
export function moveJoint(bones: readonly Bone[], from: Pt, to: Pt, eps = 1): Bone[] {
  const hit = (x: number, y: number) => Math.hypot(x - from.x, y - from.y) <= eps;
  return bones.map((b) => {
    const p = hit(b.x, b.y), q = hit(b.tx, b.ty);
    return p || q ? { ...b, ...(p ? { x: to.x, y: to.y } : {}), ...(q ? { tx: to.x, ty: to.y } : {}) } : b;
  });
}

export function segDist(x: number, y: number, b: Pick<Bone, "x" | "y" | "tx" | "ty">): number {
  const dx = b.tx - b.x, dy = b.ty - b.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((x - b.x) * dx + (y - b.y) * dy) / l)) : 0;
  return Math.hypot(x - b.x - t * dx, y - b.y - t * dy);
}

/** น้ำหนักของจุด 1 จุด ต่อกระดูกที่ชั้นนี้ผูกไว้ (รวมกัน = 1 เสมอ) · ไม่ผูกอะไร = ว่าง (อยู่นิ่งตามทั้งตัว) */
export function pointWeights(ids: readonly string[], bones: readonly Bone[], x: number, y: number): [string, number][] {
  const mine = ids.map((i) => bones.find((b) => b.id === i)).filter((b): b is Bone => !!b);
  const joints = mine.filter((b) => b.kind === "joint"), sways = mine.filter((b) => b.kind === "sway");
  const w = new Map<string, number>();
  const add = (id: string, v: number) => { if (v > 0) w.set(id, (w.get(id) ?? 0) + v); };
  let left = 1;
  if (sways.length) {
    const s = sways.map((b) => {
      const dx = b.tx - b.x, dy = b.ty - b.y, l2 = dx * dx + dy * dy || 1, len = Math.sqrt(l2);
      const along = ((x - b.x) * dx + (y - b.y) * dy) / l2;
      return ss(0, 1, along) * (1 - ss(len * 0.9, len * 1.8, segDist(x, y, b)));
    });
    const sum = s.reduce((a, v) => a + v, 0), k = sum > 1 ? 1 / sum : 1;
    sways.forEach((b, i) => add(b.id, s[i] * k));
    left = Math.max(0, 1 - sum * k);
    if (!joints.length) {   // ผูกแต่ผม → โคนผมตามกระดูกแม่ (หัว)
      const p = sways[0].parent; if (p && bones.some((b) => b.id === p)) add(p, left);
      else add(sways[0].id, left);
      left = 0;
    }
  }
  if (joints.length === 1) add(joints[0].id, left);
  else if (joints.length) {
    const d = joints.map((b) => 1 / (segDist(x, y, b) ** 2 + 16) ** 2);
    const sum = d.reduce((a, v) => a + v, 0);
    const keep = d.map((v) => (v / sum < 0.02 ? 0 : v)), ks = keep.reduce((a, v) => a + v, 0);
    joints.forEach((b, i) => add(b.id, (keep[i] / ks) * left));
  }
  return [...w.entries()];
}

/** กระดูกตั้งต้นจากกรอบตัวละคร (สัดส่วนยืนตรงเต็มตัว) — ผู้ใช้ลากจุดให้ตรงข้อต่อเอง */
export function defaultBones(box: { x: number; y: number; w: number; h: number }): Bone[] {
  const X = (f: number) => Math.round(box.x + box.w * f), Y = (f: number) => Math.round(box.y + box.h * f);
  const b = (id: string, name: string, name_en: string, parent: string | null, x: number, y: number, tx: number, ty: number, kind: Bone["kind"] = "joint", amp?: number): Bone =>
    ({ id, name, name_en, parent, kind, x: X(x), y: Y(y), tx: X(tx), ty: Y(ty), ...(amp ? { amp } : {}) });
  // ผอมสูง = ตัวละครสัดส่วนคนจริง (หัว ~1/5) · ป้อม = ตัวหัวโต (หัว ~1/3)
  if (box.w < box.h * 0.48) return [
    b("hip", "สะโพก", "Hips", null, 0.5, 0.53, 0.5, 0.47),
    b("body", "ลำตัว", "Body", "hip", 0.5, 0.47, 0.5, 0.21),
    b("head", "หัว", "Head", "body", 0.5, 0.21, 0.5, 0.03),
    b("arm", "ต้นแขนขวา", "Right upper arm", "body", 0.34, 0.25, 0.22, 0.36),
    b("fore", "ปลายแขนขวา", "Right forearm", "arm", 0.22, 0.36, 0.18, 0.47),
    b("hand", "มือขวา", "Right hand", "fore", 0.18, 0.47, 0.17, 0.52),
    b("arm2", "ต้นแขนซ้าย", "Left upper arm", "body", 0.66, 0.25, 0.78, 0.36),
    b("fore2", "ปลายแขนซ้าย", "Left forearm", "arm2", 0.78, 0.36, 0.82, 0.47),
    b("hand2", "มือซ้าย", "Left hand", "fore2", 0.82, 0.47, 0.83, 0.52),
    ...legBones((i, n, e, p, x, y, tx, ty) => b(i, n, e, p, 0.5 + (x - 0.5) * 1.7, y === 0.58 ? 0.54 : y === 0.76 ? 0.74 : y, 0.5 + (tx - 0.5) * 1.7, ty === 0.76 ? 0.74 : ty), "hip"),
    b("hair", "ผมซ้าย", "Hair, left", "head", 0.66, 0.12, 0.76, 0.38, "sway", 3),
    b("hair2", "ผมขวา", "Hair, right", "head", 0.34, 0.12, 0.24, 0.38, "sway", 3),
    b("skirt", "กระโปรง", "Skirt", "body", 0.5, 0.45, 0.5, 0.58, "sway", 2),
  ];
  // "ขวา/ซ้าย" = ข้างของตัวละคร (แขนขวาอยู่ฝั่งซ้ายของภาพ) · รหัสไม่มีเลข = ขวา · ลงท้าย 2 = ซ้าย
  return [
    b("hip", "สะโพก", "Hips", null, 0.5, 0.56, 0.5, 0.52),
    b("body", "ลำตัว", "Body", "hip", 0.5, 0.52, 0.5, 0.31),
    b("head", "หัว", "Head", "body", 0.5, 0.31, 0.5, 0.08),
    b("arm", "ต้นแขนขวา", "Right upper arm", "body", 0.38, 0.35, 0.3, 0.42),
    b("fore", "ปลายแขนขวา", "Right forearm", "arm", 0.3, 0.42, 0.24, 0.49),
    b("hand", "มือขวา", "Right hand", "fore", 0.24, 0.49, 0.22, 0.53),
    b("arm2", "ต้นแขนซ้าย", "Left upper arm", "body", 0.62, 0.35, 0.7, 0.42),
    b("fore2", "ปลายแขนซ้าย", "Left forearm", "arm2", 0.7, 0.42, 0.76, 0.49),
    b("hand2", "มือซ้าย", "Left hand", "fore2", 0.76, 0.49, 0.78, 0.53),
    ...legBones(b, "hip"),
    b("hair", "ผมซ้าย", "Hair, left", "head", 0.62, 0.2, 0.68, 0.5, "sway", 3),
    b("hair2", "ผมขวา", "Hair, right", "head", 0.38, 0.2, 0.32, 0.5, "sway", 3),
    b("skirt", "กระโปรง", "Skirt", "body", 0.5, 0.5, 0.5, 0.64, "sway", 2),
  ];
}
type Mk = (id: string, name: string, name_en: string, parent: string | null, x: number, y: number, tx: number, ty: number) => Bone;
const legBones = (b: Mk, root: string): Bone[] => [
  b("thigh", "ต้นขาขวา", "Right thigh", root, 0.43, 0.58, 0.43, 0.76),
  b("shin", "หน้าแข้งขวา", "Right shin", "thigh", 0.43, 0.76, 0.43, 0.93),
  b("foot", "เท้าขวา", "Right foot", "shin", 0.43, 0.93, 0.41, 0.98),
  b("thigh2", "ต้นขาซ้าย", "Left thigh", root, 0.57, 0.58, 0.57, 0.76),
  b("shin2", "หน้าแข้งซ้าย", "Left shin", "thigh2", 0.57, 0.76, 0.57, 0.93),
  b("foot2", "เท้าซ้าย", "Left foot", "shin2", 0.57, 0.93, 0.59, 0.98),
];
export const ARM_IDS = ["arm", "fore", "hand"];
export const LEG_IDS = ["thigh", "shin", "foot"];
/** ข้าง: "" = ขวาของตัวละคร · "2" = ซ้าย */
export type Side = "" | "2";
export const SIDES: Side[] = ["", "2"];
const both = (ids: readonly string[]) => SIDES.flatMap((s) => ids.map((i) => i + s));

/** งานรุ่นแรก (แขนข้างเดียว ขาชิ้นเดียว) → เติมแขนอีกข้างและขาสองข้าง · ของเดิมอยู่ครบ */
export function addFullBody(doc: PuppetDoc): PuppetDoc {
  const has = (id: string) => doc.bones.some((b) => b.id === id), body = doc.bones.find((b) => b.id === "body"); if (!body) return doc;
  const root = doc.bones.find((b) => !b.parent) ?? body, low = Math.max(root.y, root.ty), top = Math.min(root.y, root.ty), H = Math.max(low, doc.h * 0.7) - top || doc.h * 0.4;
  const add: Bone[] = [];
  if (!has("arm2")) for (const id of ARM_IDS) { const a = doc.bones.find((b) => b.id === id); if (a) add.push({ ...a, id: `${id}2`, name: a.name.replace(/ขวา|$/, "ซ้าย"), name_en: `Left ${a.name_en.replace(/^right /i, "").toLowerCase()}`, parent: a.parent && ARM_IDS.includes(a.parent) ? `${a.parent}2` : a.parent, x: 2 * body.x - a.x, tx: 2 * body.x - a.tx }); }
  if (!has("thigh") && !has("thigh2")) {
    const W = H * 0.9, mk: Mk = (id, name, name_en, parent, x, y, tx, ty) => ({ id, name, name_en, parent, kind: "joint", x: Math.round(body.x + (x - 0.5) * W), y: Math.round(top + ((y - 0.52) / 0.46) * H), tx: Math.round(body.x + (tx - 0.5) * W), ty: Math.round(top + ((ty - 0.52) / 0.46) * H) });
    add.push(...legBones(mk, root.id));
  }
  return add.length ? { ...doc, bones: [...doc.bones, ...add] } : doc;
}
export const isFullBody = (bones: readonly Bone[]) => [...both(ARM_IDS), ...both(LEG_IDS)].every((i) => bones.some((b) => b.id === i));

/** สลับแขนซ้าย-ขวา (กลับด้านรอบแกนลำตัว) */
export function flipArm(bones: readonly Bone[]): Bone[] {
  const c = bones.find((b) => b.id === "body")?.x ?? 0;
  return bones.map((b) => (ARM_IDS.includes(b.id.replace(/2$/, "")) ? { ...b, x: 2 * c - b.x, tx: 2 * c - b.tx } : b));
}

const NAME_HINTS: { re: RegExp; bones: string[]; sided?: boolean; role?: PuppetLayer["role"] }[] = [
  { re: /brow|คิ้ว|眉/i, bones: ["head"], role: "brow" },
  { re: /eye|pupil|iris|lash|ตา(?!ม)|目|瞳/i, bones: ["head"], role: "eye" },
  { re: /mouth|lip|ปาก|口/i, bones: ["head"], role: "mouth" },
  { re: /hair|ผม|髪/i, bones: ["hair"], sided: true },
  { re: /hand|มือ|手/i, bones: ["hand"], sided: true },
  { re: /arm|sleeve|แขน|腕|袖/i, bones: ARM_IDS, sided: true },
  { re: /skirt|dress|กระโปรง|スカート/i, bones: ["body", "hip", "legs", "skirt"] },
  { re: /head|face|หัว|หน้า|顔|頭/i, bones: ["head"] },
  { re: /thigh|ต้นขา/i, bones: ["thigh"], sided: true }, { re: /foot|shoe|boot|เท้า|รองเท้า|足/i, bones: ["foot"], sided: true },
  { re: /leg|shin|sock|ขา|แข้ง|ถุงเท้า/i, bones: LEG_IDS, sided: true },
];
/** เดาว่าชั้นนี้ควรขยับตามอะไร: ชื่อชั้นก่อน → ตำแหน่ง (อยู่ในหัวทั้งชิ้น = หัว · ไม่งั้นงอตามลำตัว) */
export function guessBind(l: Pick<PuppetLayer, "name" | "left" | "top" | "w" | "h">, bones: readonly Bone[]): { bones: string[]; role: PuppetLayer["role"] } {
  const has = (ids: string[]) => ids.filter((i) => bones.some((b) => b.id === i));
  const head = bones.find((b) => b.id === "head"), body = bones.find((b) => b.id === "body");
  // ข้าง: ชื่อบอก (L/R ซ้าย/ขวา) ก่อน → ตำแหน่งเทียบแกนลำตัว · คร่อมกลาง = ทั้งสองข้าง
  const sides = (hair = false): Side[] => {
    const flip = (s: Side): Side[] => (hair ? [s ? "" : "2"] : [s]);   // ผม: รหัสเดิม "hair" = ซ้ายของตัวละคร
    if (/(^|[^a-z])(l|left)([^a-z]|$)|ซ้าย/i.test(l.name)) return flip("2");
    if (/(^|[^a-z])(r|right)([^a-z]|$)|ขวา/i.test(l.name)) return flip("");
    if (!body) return SIDES;
    const m = l.w * 0.2; return l.left + l.w - m <= body.x ? flip("") : l.left + m >= body.x ? flip("2") : SIDES;
  };
  const legs = () => { const b = has(sides().flatMap((s) => LEG_IDS.map((i) => i + s))); return b.length ? b : has(["legs"]); };
  for (const h of NAME_HINTS) if (h.re.test(l.name)) {
    const hair = h.bones[0] === "hair", want = h.sided ? sides(hair).flatMap((s) => h.bones.map((i) => i + s)) : h.bones;
    let b = has(want); if (h.sided && !b.length) b = has(h.bones);
    if (!b.length && h.re.test("leg")) b = has(["legs"]);
    if (!b.length && h.re.test("foot")) b = has(["legs"]);
    if (hair && b.length) b = [...has(["head"]), ...b];
    if (b.length) return { bones: b, role: h.role ?? "none" };
  }
  if (head && l.top + l.h <= head.y + Math.abs(head.y - head.ty) * 0.15) return { bones: ["head"], role: "none" };
  if (head && body && l.top < head.y) return { bones: [...has(["hip", "body", "head"]), ...(l.top + l.h > body.y + Math.abs(body.y - body.ty) * 0.6 ? legs() : [])], role: "none" };
  if (body && l.top >= body.y) return { bones: legs(), role: "none" };
  return { bones: [...has(["hip", "body"]), ...(body && l.top + l.h > body.y + Math.abs(body.y - body.ty) * 0.6 ? legs() : [])], role: "none" };
}

/** ลบกระดูก (พร้อมลูกหลาน) → ชั้นที่ผูกไว้ย้ายไปแม่ · จังหวะของตัวที่ลบหายไปด้วย */
export function removeBone(doc: PuppetDoc, id: string): PuppetDoc {
  const b = doc.bones.find((x) => x.id === id); if (!b) return doc;
  const gone = boneTree(doc.bones, id);
  const tracks = Object.fromEntries(Object.entries(doc.tracks).filter(([k]) => !gone.has(k)));
  const layers = doc.layers.map((l) => {
    if (!l.bones.some((i) => gone.has(i))) return l;
    const keep = l.bones.filter((i) => !gone.has(i));
    return { ...l, bones: keep.length || !b.parent ? keep : [b.parent] };
  });
  return { ...doc, bones: doc.bones.filter((x) => !gone.has(x.id)), tracks, layers };
}

/** ตาข่ายของชั้น: จุดเรียงแถว + สามเหลี่ยม (uv = x/w, y/h) */
export function gridMesh(w: number, h: number, step: number): { pts: Float32Array; idx: Uint16Array } {
  let nx = Math.max(1, Math.ceil(w / step)), ny = Math.max(1, Math.ceil(h / step));
  const over = Math.sqrt(((nx + 1) * (ny + 1)) / 60000);   // ดัชนี 16 บิต
  if (over > 1) { nx = Math.floor(nx / over) || 1; ny = Math.floor(ny / over) || 1; }
  const pts = new Float32Array((nx + 1) * (ny + 1) * 2), idx = new Uint16Array(nx * ny * 6);
  let p = 0, q = 0;
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    pts[p++] = (w * i) / nx; pts[p++] = (h * j) / ny;
    if (i < nx && j < ny) { const a = j * (nx + 1) + i; idx[q++] = a; idx[q++] = a + 1; idx[q++] = a + nx + 1; idx[q++] = a + 1; idx[q++] = a + nx + 2; idx[q++] = a + nx + 1; }
  }
  return { pts, idx };
}
