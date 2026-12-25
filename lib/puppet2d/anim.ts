/**
 * สตูดิโอขยับรูปวาด — จังหวะ · ท่าสำเร็จรูป · สีหน้า · ผมพลิ้ว (pure)
 *   ทุกอย่างเป็นฟังก์ชันของเวลา t ล้วน ๆ → เล่น เลื่อนเวลา และส่งออกได้ภาพเดียวกัน · วนต่อเนื่องไม่กระตุก
 *   หลัก "ผมตามหัวช้ากว่านิดหน่อย" ยกมาจากตัวมาสคอตหน้าเว็บ (docs/website-mascot.md)
 */
import { matDeg, wrapDeg, worldMats, type Pose } from "./rig";
import type { Bone, FaceKey, FaceMark, Key, PuppetDoc, Tracks } from "./types";

export const mod = (t: number, d: number) => ((t % d) + d) % d;
const EPS = 0.02;   // จังหวะที่ห่างกันน้อยกว่านี้ = จังหวะเดียวกัน
export const round2 = (n: number) => Math.round(n * 100) / 100;

/** ค่าของช่อง ณ เวลา t — ไหลนุ่มระหว่างจังหวะ · จังหวะท้ายต่อกลับจังหวะแรก */
export function sample(keys: readonly Key[] | undefined, t: number, dur: number): number {
  if (!keys?.length) return 0;
  if (keys.length === 1) return keys[0].v;
  const x = mod(t, dur);
  let i = keys.length - 1;
  for (let k = 0; k < keys.length; k++) if (keys[k].t <= x) i = k;
  if (x < keys[0].t) i = keys.length - 1;
  const a = keys[i], b = keys[(i + 1) % keys.length];
  const span = mod(b.t - a.t, dur) || dur, p = Math.min(1, mod(x - a.t, dur) / span);
  return a.v + (b.v - a.v) * p * p * (3 - 2 * p);
}

export function setKey(keys: readonly Key[] | undefined, t: number, v: number): Key[] {
  const k = { t: round2(t), v: Math.round(v * 10) / 10 };
  return [...(keys ?? []).filter((x) => Math.abs(x.t - k.t) >= EPS), k].sort((a, b) => a.t - b.t);
}
export const dropKey = (keys: readonly Key[] | undefined, t: number): Key[] => (keys ?? []).filter((x) => Math.abs(x.t - t) >= EPS);
/** ย้ายจังหวะ (ลากบนไทม์ไลน์) · ทับจังหวะอื่น = แทนที่ */
export function moveKey(keys: readonly Key[] | undefined, from: number, to: number): Key[] {
  const k = (keys ?? []).find((x) => Math.abs(x.t - from) < EPS);
  return k ? setKey(dropKey(keys, from), to, k.v) : [...(keys ?? [])];
}
export function setFace(marks: readonly FaceMark[], t: number, face: FaceKey): FaceMark[] {
  const at = round2(t);
  return [...marks.filter((m) => Math.abs(m.t - at) >= EPS), { t: at, face }].sort((a, b) => a.t - b.t);
}
export const dropFace = (marks: readonly FaceMark[], t: number) => marks.filter((m) => Math.abs(m.t - t) >= EPS);
/** สีหน้า ณ เวลา t = จังหวะล่าสุดที่ผ่านมา (ก่อนจังหวะแรก = จังหวะท้ายของรอบก่อน) */
export function faceAt(marks: readonly FaceMark[], t: number, dur: number): FaceKey {
  if (!marks.length) return "normal";
  const x = mod(t, dur);
  return (marks.filter((m) => m.t <= x + 1e-6).pop() ?? marks[marks.length - 1]).face;
}

/** เปลี่ยนความยาว = ยืด/หดทุกจังหวะตามสัดส่วน */
export function scaleDur(doc: PuppetDoc, dur: number): PuppetDoc {
  const k = dur / doc.dur;
  return { ...doc, dur,
    tracks: Object.fromEntries(Object.entries(doc.tracks).map(([id, ks]) => [id, ks.map((x) => ({ ...x, t: round2(x.t * k) }))])),
    faces: doc.faces.map((m) => ({ ...m, t: round2(m.t * k) })) };
}

/** ท่าจากจังหวะที่ตั้งไว้ (ยังไม่รวมผม/กระโปรง) */
export function keyedPose(doc: Pick<PuppetDoc, "tracks" | "bones" | "dur">, t: number): Pose {
  const rot: Record<string, number> = {};
  for (const b of doc.bones) if (doc.tracks[b.id]?.length) rot[b.id] = sample(doc.tracks[b.id], t, doc.dur);
  return { rot, x: sample(doc.tracks["@x"], t, doc.dur), y: sample(doc.tracks["@y"], t, doc.dur) };
}

const LAG = 0.14;
/** ท่าเต็ม ณ เวลา t: จังหวะ + ผม/กระโปรงพลิ้วเอง (แกว่งเบา ๆ + ตามแม่ช้ากว่านิดหน่อย) */
export function poseAt(doc: Pick<PuppetDoc, "tracks" | "bones" | "dur" | "autoSway">, t: number): Pose {
  const p = keyedPose(doc, t);
  const sways = doc.bones.filter((b) => b.kind === "sway");
  if (!doc.autoSway || !sways.length) return p;
  const now = worldMats(doc.bones, p), before = keyedPose(doc, t - LAG), old = worldMats(doc.bones, before);
  const cycles = Math.max(1, Math.round(doc.dur / 2.4));   // จำนวนรอบเต็ม = วนแล้วต่อกันพอดี
  sways.forEach((b: Bone, i) => {
    const par = b.parent;
    const drag = par && now.has(par) && old.has(par) ? wrapDeg(matDeg(old.get(par)!) - matDeg(now.get(par)!)) : 0;
    const slide = Math.max(-8, Math.min(8, (p.x - before.x) * 0.12));
    const idle = (b.amp ?? 3) * Math.sin((2 * Math.PI * cycles * t) / doc.dur + i * 0.9);
    p.rot[b.id] = (p.rot[b.id] ?? 0) + idle + Math.max(-18, Math.min(18, drag * 1.1)) + slide;
  });
  return p;
}

/** กะพริบตาเอง: 0 = ลืม · 1 = หลับ */
export function blinkAt(t: number, dur: number): number {
  const n = Math.max(1, Math.round(dur / 3)), step = dur / n, q = mod(t, step) - step * 0.6;
  return q < 0 ? 0 : q < 0.07 ? q / 0.07 : q < 0.11 ? 1 : q < 0.22 ? 1 - (q - 0.11) / 0.11 : 0;
}

export type FaceShape = { /** ตาเปิด 1..0 */ open: number; /** โค้งแบบตายิ้ม 0..1 */ arc: number; mx: number; my: number };
const SHAPE: Record<FaceKey, FaceShape> = {
  normal: { open: 1, arc: 0, mx: 1, my: 1 }, smile: { open: 0.3, arc: 0.55, mx: 1.18, my: 0.95 },
  closed: { open: 0.07, arc: 0, mx: 1, my: 1 }, open: { open: 1, arc: 0, mx: 1.1, my: 2.2 },
};
/** รูปหน้า ณ เวลา t · own = มีชั้นวาดเฉพาะของสีหน้านี้แล้ว (ไม่ต้องบีบ/ยืด) */
export function faceShape(doc: Pick<PuppetDoc, "faces" | "dur" | "autoBlink">, t: number, own: { eye: boolean; mouth: boolean }): FaceShape & { face: FaceKey } {
  const face = faceAt(doc.faces, t, doc.dur), s = { ...SHAPE[face] };
  if (own.eye) { s.open = 1; s.arc = 0; }
  if (own.mouth) { s.mx = 1; s.my = 1; }
  if (doc.autoBlink && (face === "normal" || face === "open")) s.open = Math.max(0.07, s.open * (1 - blinkAt(t, doc.dur)));
  return { ...s, face };
}
/** ชั้นไหนโชว์ในสีหน้านี้ · มีชั้นเฉพาะสีหน้า (ตา/ปาก) = ชั้นปกติของส่วนนั้นหลบให้ */
export function layerShown(l: { hidden?: boolean; role: string; face?: FaceKey | null }, face: FaceKey, own: { eye: boolean; mouth: boolean }): boolean {
  if (l.hidden) return false;
  if (l.face) return l.face === face;
  return !((l.role === "eye" && own.eye) || (l.role === "mouth" && own.mouth));
}
export const ownFace = (layers: readonly { hidden?: boolean; role: string; face?: FaceKey | null }[], face: FaceKey) => ({
  eye: layers.some((l) => !l.hidden && l.role === "eye" && l.face === face), mouth: layers.some((l) => !l.hidden && l.role === "mouth" && l.face === face),
});

export type PresetKey = "wave" | "breathe" | "nod" | "still";
export const PRESETS: { key: PresetKey; th: string; en: string; icon: string; dur: number }[] = [
  { key: "wave", th: "โบกมือ", en: "Wave", icon: "hand-stop", dur: 2 },
  { key: "breathe", th: "ยืนหายใจ", en: "Breathe", icon: "man", dur: 3 },
  { key: "nod", th: "พยักหน้า", en: "Nod", icon: "mood-smile", dur: 2 },
];
const ks = (...p: [number, number][]): Key[] => p.map(([t, v]) => ({ t, v }));
/** ท่าสำเร็จรูป: คิดมุมจากกระดูกจริง (แขนชี้ลงแค่ไหน/ข้างไหนก็ยกขึ้นถูกทาง) */
export function presetTracks(key: PresetKey, bones: readonly Bone[]): { tracks: Tracks; dur: number } {
  const b = (id: string) => bones.find((x) => x.id === id);
  const deg = (x: Bone) => Math.atan2(x.ty - x.y, x.tx - x.x) * (180 / Math.PI);
  const raw: Tracks = {};
  const body: Tracks = { body: ks([0, -0.8], [1, 0.8]), head: ks([0, 0.8], [1, -0.8]) };
  if (key === "wave") {
    const arm = b("arm"), fore = b("fore");
    const side = arm ? (arm.tx < arm.x ? -1 : 1) : -1;   // แขนอยู่ฝั่งซ้ายของภาพ = -1
    if (arm && fore) {
      // เป้า: ต้นแขนกางออกเฉียงลงเล็กน้อย · ปลายแขนชี้ขึ้น
      const upA = wrapDeg((side < 0 ? 150 : 30) - deg(arm));
      const upF = wrapDeg((side < 0 ? -105 : -75) - deg(fore) - upA);
      raw.arm = ks([0, 0], [0.4, upA], [1.6, upA]);
      raw.fore = ks([0, 0], [0.4, upF], [0.7, upF + 16 * side], [1, upF - 12 * side], [1.3, upF + 16 * side], [1.6, upF]);
      raw.hand = ks([0, 0], [0.45, -8 * side], [0.75, 12 * side], [1.05, -12 * side], [1.35, 12 * side], [1.65, 0]);
    }
    raw.head = ks([0, 0], [0.5, 3 * side], [1.5, 3 * side]);
    raw.body = ks([0, 0], [0.5, 1 * side], [1.5, 1 * side]);
  } else if (key === "breathe") {
    Object.assign(raw, { body: body.body.map((k) => ({ ...k, t: k.t * 1.5 })), head: body.head.map((k) => ({ ...k, t: k.t * 1.5 })), arm: ks([0, 0], [1.5, 1.5]), "@y": ks([0, 0], [1.5, -3]) });
  } else if (key === "nod") {
    raw.head = ks([0, 0], [0.3, 7], [0.6, -2], [0.9, 6], [1.3, 0]);
    raw["@y"] = ks([0, 0], [0.3, 4], [0.6, 0], [0.9, 4], [1.3, 0]);
  }
  const tracks = Object.fromEntries(Object.entries(raw).filter(([k]) => k.startsWith("@") || b(k)));
  return { tracks, dur: PRESETS.find((p) => p.key === key)?.dur ?? 2 };
}

/** แยกตาซ้าย/ขวา: คอลัมน์ที่มีพิกเซลตา → ช่องว่างกว้างสุดช่วงกลาง */
export function splitEyes(cols: readonly boolean[]): [number, number][] {
  const a = cols.indexOf(true), b = cols.lastIndexOf(true);
  if (a < 0) return [];
  const len = b - a + 1; let best = 0, at = 0, run = 0;
  for (let i = a; i <= b; i++) {
    if (cols[i]) { run = 0; continue; }
    run++;
    const mid = (i - run / 2 - a) / len;
    if (run > best && mid > 0.25 && mid < 0.75) { best = run; at = i - run + 1; }
  }
  return best >= Math.max(2, len * 0.04) ? [[a, at - 1], [at + best, b]] : [[a, b]];
}
