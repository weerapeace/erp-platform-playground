/**
 * สตูดิโอขยับรูปวาด — จังหวะ · สีหน้า · ปากพูด · ผมพลิ้ว (pure)
 *   ทุกอย่างเป็นฟังก์ชันของเวลา t ล้วน ๆ → เล่น เลื่อนเวลา และส่งออกได้ภาพเดียวกัน · วนต่อเนื่องไม่กระตุก
 *   หลัก "ผมตามหัวช้ากว่านิดหน่อย" ยกมาจากตัวมาสคอตหน้าเว็บ (docs/website-mascot.md)
 */
import { matDeg, wrapDeg, worldMats, type Pose } from "./rig";
import { VOICE_HZ, type Bone, type FaceKey, type FaceMark, type Key, type PuppetDoc, type Say } from "./types";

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
    faces: doc.faces.map((m) => ({ ...m, t: round2(m.t * k) })),
    ...(doc.seq ? { seq: doc.seq.map((s) => ({ ...s, t: round2(s.t * k) })) } : {}),
    ...(doc.says ? { says: doc.says.map((s) => ({ ...s, t: round2(s.t * k), dur: round2(s.dur * k) })) } : {}) };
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

/** คำพูดที่กำลังพูด ณ เวลา t */
export const sayAt = (says: readonly Say[] | undefined, t: number, dur: number): Say | null => { const x = mod(t, dur); return says?.find((s) => x >= s.t && x < s.t + s.dur) ?? null; };
/** จุดเหนือหัว ณ เวลา t (วางกล่องคำพูด) */
export function headTop(doc: Pick<PuppetDoc, "tracks" | "bones" | "dur" | "autoSway" | "w">, t: number): { x: number; y: number } {
  const h = doc.bones.find((b) => b.id === "head"); if (!h) return { x: doc.w / 2, y: 0 };
  const m = worldMats(doc.bones, poseAt(doc, t)).get("head")!, x = h.tx + (h.tx - h.x) * 0.06, y = h.ty + (h.ty - h.y) * 0.06;
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}
/** ปากอ้าแค่ไหน 0..1: มีไฟล์เสียง = ตามความดัง · ไม่มี = ขยับเป็นพยางค์ตลอดคำพูด */
export function talkAt(doc: Pick<PuppetDoc, "says" | "voice" | "dur">, t: number): number {
  const x = mod(t, doc.dur), v = doc.voice;
  if (v && x >= v.at && x < v.at + v.dur) {
    const p = (x - v.at) * VOICE_HZ, i = Math.floor(p), a = v.level[i] ?? 0, b = v.level[i + 1] ?? 0;
    return a + (b - a) * (p - i);
  }
  const s = sayAt(doc.says, x, doc.dur); if (!s) return 0;
  const u = x - s.t, edge = Math.min(1, u / 0.08, (s.dur - u) / 0.12);
  return Math.max(0, edge) * Math.abs(Math.sin(u * 13)) * (0.65 + 0.35 * Math.sin(u * 5.1 + 1));
}

/** tilt = หัวตากดลง (ตาโกรธ) · bend = มุมปากขึ้น + / ลง - · by/bt = คิ้วเลื่อน/เอียง (เท่าของความสูงตา) */
export type FaceShape = { /** ตาเปิด 1..0 */ open: number; /** โค้งแบบตายิ้ม 0..1 */ arc: number; mx: number; my: number; tilt: number; bend: number; by: number; bt: number };
const CALM = { tilt: 0, bend: 0, by: 0, bt: 0 };
const SHAPE: Record<FaceKey, FaceShape> = {
  normal: { ...CALM, open: 1, arc: 0, mx: 1, my: 1 }, smile: { ...CALM, open: 0.3, arc: 0.55, mx: 1.18, my: 0.95, bend: 0.25, by: -0.12 },
  closed: { ...CALM, open: 0.07, arc: 0, mx: 1, my: 1 }, open: { ...CALM, open: 1, arc: 0, mx: 1.1, my: 2.2 },
  angry: { open: 0.8, arc: 0, mx: 0.95, my: 1, tilt: 0.3, bend: -0.8, by: 0.16, bt: 0.4 }, surprise: { open: 1.12, arc: 0, mx: 0.75, my: 2.4, tilt: 0, bend: 0, by: -0.35, bt: -0.08 },
};
type Own = { eye: boolean; mouth: boolean; brow?: boolean };
/** รูปหน้า ณ เวลา t · own = มีชั้นวาดเฉพาะของสีหน้านี้แล้ว (ไม่ต้องบีบ/ยืด) */
export function faceShape(doc: Pick<PuppetDoc, "faces" | "dur" | "autoBlink">, t: number, own: Own): FaceShape & { face: FaceKey } {
  const face = faceAt(doc.faces, t, doc.dur), s = { ...SHAPE[face] };
  if (own.eye) { s.open = 1; s.arc = 0; s.tilt = 0; }
  if (own.mouth) { s.mx = 1; s.my = 1; s.bend = 0; }
  if (own.brow) { s.by = 0; s.bt = 0; }
  if (doc.autoBlink && face !== "smile" && face !== "closed") s.open = Math.max(0.07, s.open * (1 - blinkAt(t, doc.dur)));
  return { ...s, face };
}
/** ชั้นไหนโชว์ในสีหน้านี้ · มีชั้นเฉพาะสีหน้า (ตา/ปาก) = ชั้นปกติของส่วนนั้นหลบให้ */
export function layerShown(l: { hidden?: boolean; role: string; face?: FaceKey | null }, face: FaceKey, own: Own): boolean {
  if (l.hidden) return false;
  if (l.face) return l.face === face;
  return !((l.role === "eye" && own.eye) || (l.role === "mouth" && own.mouth) || (l.role === "brow" && !!own.brow));
}
export const ownFace = (layers: readonly { hidden?: boolean; role: string; face?: FaceKey | null }[], face: FaceKey) => ({
  eye: layers.some((l) => !l.hidden && l.role === "eye" && l.face === face), mouth: layers.some((l) => !l.hidden && l.role === "mouth" && l.face === face), brow: layers.some((l) => !l.hidden && l.role === "brow" && l.face === face),
});
/** ทุกอย่างของหน้า ณ เวลา t: ปากแยกจากตา (พูดอยู่ + มีภาพปากอ้าที่วาดไว้ = สลับไปมา · ไม่มี = ยืดปากเดิม) */
export function faceNow(doc: Pick<PuppetDoc, "layers" | "faces" | "dur" | "autoBlink" | "says" | "voice">, t: number) {
  const face = faceAt(doc.faces, t, doc.dur), talk = talkAt(doc, t), drawn = ownFace(doc.layers, "open").mouth;
  const mouthFace: FaceKey = talk > 0.4 && drawn ? "open" : face;
  const own = { ...ownFace(doc.layers, face), mouth: ownFace(doc.layers, mouthFace).mouth }, shape = faceShape(doc, t, own);
  if (talk && !own.mouth) { shape.my = Math.max(shape.my * 0.8, 0.8) + talk * 1.7; shape.bend *= 1 - talk; }
  return { ...shape, mouthFace, own, shown: (l: { hidden?: boolean; role: string; face?: FaceKey | null }) => layerShown(l, l.role === "mouth" ? mouthFace : face, own) };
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
