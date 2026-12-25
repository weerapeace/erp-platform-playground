/**
 * สตูดิโอขยับรูปวาด — การ์ดท่า (pure · เทสต์ lib/__tests__/puppet2d.test.ts)
 *   ทุกท่าเริ่มและจบที่ท่าพัก → เอามาต่อกันเป็นชุดได้ · มุมคิดจากกระดูกจริงของตัวนั้น (แขน/ขาเอียงแค่ไหนก็ถูกทาง)
 *   กดการ์ด = ต่อท้ายชุด (doc.seq) · จังหวะจริงอยู่ใน tracks จึงแก้ทีละข้อบนไทม์ไลน์ต่อได้ และตามการ์ดไปตอนสลับลำดับ
 */
import { faceAt, round2 } from "./anim";
import { wrapDeg, type Side } from "./rig";
import { DUR_MAX, type Bone, type FaceKey, type FaceMark, type Key, type PuppetDoc, type Say, type SeqStep, type Tracks } from "./types";

export type PoseKey = "breathe" | "wave" | "wave2" | "jump" | "fold" | "shake" | "flick" | "dance" | "nod";
/** peak = วินาทีที่เห็นท่าชัดสุด (ภาพบนการ์ด) · needs = กระดูกที่ต้องมีชิ้นแยก ท่าถึงจะสวย */
export const POSES: { key: PoseKey; th: string; en: string; dur: number; peak: number; needs: string[] }[] = [
  { key: "breathe", th: "ยืนหายใจ", en: "Breathe", dur: 3, peak: 0, needs: [] },
  { key: "wave", th: "โบกมือขวา", en: "Wave right", dur: 2, peak: 0.8, needs: ["arm"] },
  { key: "wave2", th: "โบกมือซ้าย", en: "Wave left", dur: 2, peak: 0.8, needs: ["arm2"] },
  { key: "jump", th: "กระโดด", en: "Jump", dur: 1.4, peak: 0.7, needs: ["thigh", "thigh2"] },
  { key: "fold", th: "พับขา", en: "Kick back", dur: 2.2, peak: 0.9, needs: ["shin2"] },
  { key: "shake", th: "ส่ายหัว", en: "Shake head", dur: 1.6, peak: 0.5, needs: ["head"] },
  { key: "flick", th: "สะบัดผม", en: "Flick hair", dur: 1.8, peak: 0.6, needs: ["hair"] },
  { key: "dance", th: "เต้น", en: "Dance", dur: 3.2, peak: 0.4, needs: ["arm", "arm2"] },
  { key: "nod", th: "พยักหน้า", en: "Nod", dur: 1.6, peak: 0.3, needs: ["head"] },
];
export const poseOf = (k: string) => POSES.find((p) => p.key === k);

const D = 180 / Math.PI, END = 0.04;
const ks = (...p: [number, number][]): Key[] => p.map(([t, v]) => ({ t, v: Math.round(v * 10) / 10 }));

/** จังหวะของท่า (เริ่มที่ 0 วินาที) */
export function presetTracks(key: PoseKey, bones: readonly Bone[]): { tracks: Tracks; dur: number } {
  const b = (id: string) => bones.find((x) => x.id === id), dur = poseOf(key)?.dur ?? 2;
  const deg = (x: Bone) => Math.atan2(x.ty - x.y, x.tx - x.x) * D, len = (x?: Bone) => (x ? Math.hypot(x.tx - x.x, x.ty - x.y) : 0);
  const body = b("body"), mid = body?.x ?? 0, size = len(body) + len(b("head"));
  /** ฝั่งในภาพ: ซ้าย = -1 · ขวา = 1 */
  const sideOf = (id: string, s: Side) => { const x = b(id + s); return !x ? (s ? 1 : -1) : Math.abs(x.x - mid) > 1 ? Math.sign(x.x - mid) : x.tx < x.x ? -1 : 1; };
  const raw: Tracks = {}, put = (id: string, ...p: [number, number][]) => { raw[id] = ks(...p); };
  const legLen = (s: Side) => len(b("thigh" + s)) + len(b("shin" + s)), hasLegs = !!legLen("") && !!legLen("2");
  /** ย่อเข่า 2 ข้างโดยเท้าอยู่กับพื้น · deg = มุมต้นขากางออก · คืนระยะที่ตัวลง */
  const drop = (a: number) => (hasLegs ? Math.min(legLen(""), legLen("2")) * (1 - Math.cos(a / D)) : size * 0.02);
  const wave = (s: Side) => {
    const arm = b("arm" + s), fore = b("fore" + s), side = sideOf("arm", s);
    if (arm && fore) {
      // เป้า: ต้นแขนกางออกเฉียงลงเล็กน้อย · ปลายแขนชี้ขึ้น
      const upA = wrapDeg((side < 0 ? 150 : 30) - deg(arm)), upF = wrapDeg((side < 0 ? -105 : -75) - deg(fore) - upA);
      put("arm" + s, [0, 0], [0.4, upA], [1.6, upA]);
      put("fore" + s, [0, 0], [0.4, upF], [0.7, upF + 16 * side], [1, upF - 12 * side], [1.3, upF + 16 * side], [1.6, upF]);
      put("hand" + s, [0, 0], [0.45, -8 * side], [0.75, 12 * side], [1.05, -12 * side], [1.35, 12 * side], [1.65, 0]);
    }
    put("head", [0, 0], [0.5, 3 * side], [1.5, 3 * side]); put("body", [0, 0], [0.5, side], [1.5, side]);
  };

  if (key === "wave") wave(""); else if (key === "wave2") wave("2");
  else if (key === "breathe") {
    put("body", [0, 0], [0.75, -0.8], [2.25, 0.8]); put("head", [0, 0], [0.75, 0.8], [2.25, -0.8]); put("@y", [0, 0], [1.5, -3]);
    put("arm", [0, 0], [1.5, 1.5]); put("arm2", [0, 0], [1.5, -1.5]);
  } else if (key === "nod") {
    put("head", [0, 0], [0.3, 7], [0.6, -2], [0.9, 6], [1.3, 0]); put("@y", [0, 0], [0.3, 4], [0.6, 0], [0.9, 4], [1.3, 0]);
  } else if (key === "shake") {
    put("head", [0, 0], [0.25, -9], [0.55, 9], [0.85, -8], [1.15, 6], [1.4, 0]); put("body", [0, 0], [0.3, 1], [0.6, -1], [0.9, 1], [1.4, 0]);
  } else if (key === "flick") {
    put("head", [0, 0], [0.3, -11], [0.6, 13], [0.95, -2], [1.3, 0]); put("body", [0, 0], [0.3, -2], [0.6, 3], [1.1, 0]);
    for (const h of bones) if (h.kind === "sway" && h.parent === "head") put(h.id, [0, 0], [0.32, 12], [0.68, -34], [1, 16], [1.3, -6], [1.6, 0]);
  } else if (key === "jump") {
    const low = 26, land = 20, up = -size * 0.34;
    put("@y", [0, 0], [0.28, drop(low)], [0.45, 0], [0.7, up], [0.95, 0], [1.08, drop(land)], [1.32, 0]);
    put("body", [0, 0], [0.28, 2], [0.7, -2], [1.08, 1.5], [1.32, 0]); put("head", [0, 0], [0.28, 3], [0.7, -3], [1.08, 3], [1.32, 0]);
    for (const s of ["", "2"] as Side[]) {
      const o = -sideOf("thigh", s), a = -sideOf("arm", s);   // เครื่องหมายของ "กางออก"
      put("thigh" + s, [0, 0], [0.28, o * low], [0.45, 0], [0.7, -o * 8], [0.95, 0], [1.08, o * land], [1.32, 0]);
      put("shin" + s, [0, 0], [0.28, -2 * o * low], [0.45, 0], [0.7, o * 52], [0.95, 0], [1.08, -2 * o * land], [1.32, 0]);
      put("foot" + s, [0, 0], [0.28, o * low], [0.45, o * 6], [0.7, o * 16], [0.95, 0], [1.08, o * land], [1.32, 0]);
      put("arm" + s, [0, 0], [0.28, -a * 8], [0.7, a * 42], [1.08, a * 6], [1.32, 0]); put("fore" + s, [0, 0], [0.28, -a * 5], [0.7, a * 24], [1.08, 0]);
    }
  } else if (key === "fold") {
    const s: Side = b("shin2") ? "2" : "", o = -sideOf("thigh", s);
    put("thigh" + s, [0, 0], [0.45, o * 9], [1.6, o * 9], [2, 0]); put("shin" + s, [0, 0], [0.5, o * 98], [0.9, o * 90], [1.3, o * 98], [1.6, o * 94], [2.02, 0]);
    put("foot" + s, [0, 0], [0.5, o * 14], [1.6, o * 14], [2, 0]);
    put("body", [0, 0], [0.5, o * 3], [1.6, o * 3], [2.02, 0]); put("head", [0, 0], [0.5, -o * 6], [1.6, -o * 6], [2.05, 0]);
    for (const q of ["", "2"] as Side[]) { const a = -sideOf("arm", q); put("arm" + q, [0, 0], [0.5, a * 16], [1.6, a * 16], [2.02, 0]); }
  } else if (key === "dance") {
    const dx = size * 0.055, beat = [0.4, 1.2, 2, 2.8], z: [number, number] = [0, 0], alt = (v: number): [number, number][] => [z, ...beat.map((t, i): [number, number] => [t, i % 2 ? -v : v])];
    put("@x", ...alt(-dx)); put("body", ...alt(4)); put("head", ...alt(-7));
    for (const s of ["", "2"] as Side[]) {
      const side = sideOf("arm", s), arm = b("arm" + s), fore = b("fore" + s), first = s === "";
      if (arm && fore) {   // แขนยกสลับข้างตามจังหวะ อีกข้างแกว่งข้างตัว
        const upA = wrapDeg((side < 0 ? 200 : -20) - deg(arm)), upF = wrapDeg((side < 0 ? -80 : -100) - deg(fore) - upA), o = -side;
        put("arm" + s, z, ...beat.map((t, i): [number, number] => [t, i % 2 === (first ? 0 : 1) ? upA : o * 14]));
        put("fore" + s, z, ...beat.map((t, i): [number, number] => [t, i % 2 === (first ? 0 : 1) ? upF : o * 22]));
      }
      const L = legLen(s), f = L ? Math.asin(Math.min(0.5, dx / L)) * D : 0;   // สะโพกส่าย ขาเอนกลับให้เท้าอยู่ที่เดิม
      if (f) { put("thigh" + s, ...alt(-f)); put("foot" + s, ...alt(f)); }
    }
  }
  const tracks: Tracks = {};
  for (const [id, v] of Object.entries(raw)) {
    if (!id.startsWith("@") && !b(id)) continue;
    tracks[id] = [...v.filter((k) => k.t < dur - END - 0.02), { t: round2(dur - END), v: 0 }];
  }
  return { tracks, dur };
}

/* ─────────── ชุดท่า ─────────── */
type Seg = { step: SeqStep; len: number; tracks: Tracks; faces: FaceMark[]; says: Say[] };
const sid = () => `q${Math.random().toString(36).slice(2, 9)}`;
const hasKeys = (d: PuppetDoc) => Object.values(d.tracks).some((k) => k.length);
/** ชุดของงานนี้ · งานที่ขยับเองมาก่อน = 1 การ์ด "ท่าที่ทำเอง" */
export const seqOf = (d: PuppetDoc): SeqStep[] => (d.seq?.length ? d.seq : hasKeys(d) ? [{ id: "own", pose: "custom", t: 0 }] : []);
export const stepRange = (d: PuppetDoc, id: string | null): [number, number] | null => {
  const s = seqOf(d), i = s.findIndex((x) => x.id === id); return i < 0 ? null : [s[i].t, s[i + 1]?.t ?? d.dur];
};
/** การ์ดที่กำลังเล่น ณ เวลา t */
export const stepAt = (d: PuppetDoc, t: number): string | null => seqOf(d).filter((s) => s.t <= t + 1e-6).pop()?.id ?? null;

function split(d: PuppetDoc): Seg[] {
  const seq = seqOf(d);
  return seq.map((step, i) => {
    const a = step.t, last = i === seq.length - 1, z = last ? d.dur : seq[i + 1].t, inside = (t: number) => t >= a - 0.005 && (last || t < z - 0.005);
    const faces = d.faces.filter((f) => inside(f.t)).map((f) => ({ ...f, t: round2(f.t - a) }));
    if (d.faces.length && !faces.some((f) => f.t < 0.02)) faces.unshift({ t: 0, face: faceAt(d.faces, a, d.dur) });   // หน้าที่ค้างมาจากการ์ดก่อน ติดไปกับการ์ดนี้
    return {
      step, len: z - a, faces, says: (d.says ?? []).filter((s) => inside(s.t)).map((s) => ({ ...s, t: round2(s.t - a) })),
      tracks: Object.fromEntries(Object.entries(d.tracks).map(([id, k]) => [id, k.filter((x) => inside(x.t)).map((x) => ({ ...x, t: round2(x.t - a) }))])),
    };
  });
}
function join(d: PuppetDoc, segs: Seg[]): PuppetDoc {
  if (!segs.length) return { ...d, tracks: {}, faces: [], says: [], seq: [], dur: 2 };
  let t = 0; const seq: SeqStep[] = [], tracks: Tracks = {}, faces: FaceMark[] = [], says: Say[] = [];
  for (const s of segs) {
    seq.push({ ...s.step, t: round2(t) });
    for (const [id, k] of Object.entries(s.tracks)) if (k.length) (tracks[id] ??= []).push(...k.map((x) => ({ ...x, t: round2(x.t + t) })));
    for (const f of s.faces) if (faces.at(-1)?.face !== f.face) faces.push({ ...f, t: round2(f.t + t) });
    says.push(...s.says.map((x) => ({ ...x, t: round2(x.t + t) }))); t = round2(t + s.len);
  }
  return { ...d, seq, tracks, faces, says, dur: t };
}
/** ต่อท่าท้ายชุด · ยาวเกิน DUR_MAX = null */
export function addStep(d: PuppetDoc, pose: PoseKey): { doc: PuppetDoc; step: SeqStep } | null {
  const r = presetTracks(pose, d.bones), segs = split(d), first = !segs.length;
  if (!first && d.dur + r.dur > DUR_MAX) return null;
  const step: SeqStep = { id: sid(), pose, t: first ? 0 : d.dur }, face = d.faces.length ? faceAt(d.faces, d.dur, d.dur) : null;
  const seg: Seg = { step, len: r.dur, tracks: r.tracks, faces: first ? d.faces.filter((f) => f.t < r.dur) : face ? [{ t: 0, face: first ? face : "normal" }] : [], says: first ? (d.says ?? []).filter((s) => s.t < r.dur) : [] };
  return { doc: join(d, [...segs, seg]), step: { ...step } };
}
export const removeStep = (d: PuppetDoc, id: string): PuppetDoc => join(d, split(d).filter((s) => s.step.id !== id));
export function moveStep(d: PuppetDoc, from: number, to: number): PuppetDoc {
  const s = split(d); if (from === to || !s[from] || !s[to]) return d;
  const [m] = s.splice(from, 1); s.splice(to, 0, m); return join(d, s);
}
/** สีหน้าทั้งช่วง (การ์ดที่เลือก) · ไม่เลือก = ทั้งรอบ */
export function faceRange(d: PuppetDoc, range: [number, number] | null, face: FaceKey): PuppetDoc {
  if (!range) return { ...d, faces: face === "normal" ? [] : [{ t: 0, face }] };
  const [a, z] = range, after = faceAt(d.faces, z >= d.dur - 0.01 ? 0 : z, d.dur), keep = d.faces.filter((f) => f.t < a - 0.005 || f.t >= z - 0.005);
  if (a > 0.01 && !d.faces.length) keep.push({ t: 0, face: "normal" });
  const out = [...keep, { t: a, face }]; if (z < d.dur - 0.01 && !out.some((f) => Math.abs(f.t - z) < 0.02)) out.push({ t: z, face: after });
  return { ...d, faces: out.sort((x, y) => x.t - y.t) };
}
/** ความยาวคำพูดที่อ่านทัน */
export const sayLength = (text: string) => round2(Math.max(1.2, Math.min(8, 0.5 + [...text].filter((c) => !/[\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]/.test(c)).length * 0.085)));
/** ใส่คำพูดในช่วง · รอบสั้นกว่าคำพูด = ยืดท้ายรอบให้ (ท่าไม่ช้าลง) */
export function addSay(d: PuppetDoc, at: number, th: string, en = ""): PuppetDoc {
  const dur = sayLength(th || en), says = (d.says ?? []).filter((s) => s.t + s.dur <= at + 0.01 || s.t >= at + dur - 0.01);
  return growTo({ ...d, says: [...says, { id: sid(), t: round2(at), dur, th, en }].sort((a, b) => a.t - b.t) }, at + dur);
}
export const growTo = (d: PuppetDoc, end: number): PuppetDoc => (end > d.dur ? { ...d, dur: Math.min(DUR_MAX, Math.ceil(end * 10) / 10) } : d);
