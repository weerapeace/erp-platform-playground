/** สตูดิโอขยับรูปวาด — ตรวจโครงงานที่อ่านจากไฟล์/ที่เก็บ (pure) · โครงหลักผิด = null · ค่าเพี้ยน = ค่าเริ่ม */
import { DUR_MAX, DUR_MIN, FACES, type Bone, type FaceKey, type Key, type LayerRole, type PuppetDoc, type PuppetLayer } from "./types";

type R = Record<string, unknown>;
const obj = (v: unknown): v is R => !!v && typeof v === "object" && !Array.isArray(v);
const num = (v: unknown, d: number, a = -1e5, b = 1e5) => (typeof v === "number" && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const str = (v: unknown, n = 80) => (typeof v === "string" ? v.slice(0, n) : "");
const face = (v: unknown): FaceKey | null => FACES.find((f) => f.key === v)?.key ?? null;

export function cleanDoc(raw: unknown): PuppetDoc | null {
  if (!obj(raw) || raw.v !== 1 || !Array.isArray(raw.layers) || !Array.isArray(raw.bones)) return null;
  const w = num(raw.w, 0, 0, 8192), h = num(raw.h, 0, 0, 8192); if (w < 1 || h < 1) return null;
  const bones: Bone[] = raw.bones.filter(obj).slice(0, 60).map((b) => ({
    id: str(b.id), name: str(b.name), name_en: str(b.name_en), parent: str(b.parent) || null, kind: b.kind === "sway" ? "sway" as const : "joint" as const,
    x: num(b.x, 0), y: num(b.y, 0), tx: num(b.tx, 0), ty: num(b.ty, 0), ...(b.amp != null ? { amp: num(b.amp, 3, 0, 40) } : {}),
  })).filter((b) => b.id && !b.id.startsWith("@"));
  const ids = new Set(bones.map((b) => b.id));
  const layers: PuppetLayer[] = raw.layers.filter(obj).slice(0, 400).map((l) => ({
    id: str(l.id), name: str(l.name), src: str(l.src), left: num(l.left, 0), top: num(l.top, 0), w: num(l.w, 1, 1, 8192), h: num(l.h, 1, 1, 8192), opacity: num(l.opacity, 1, 0, 1),
    hidden: l.hidden === true || undefined, locked: l.locked === true || undefined, groupId: str(l.groupId) || null, groupName: str(l.groupName) || null,
    role: (l.role === "eye" || l.role === "mouth" ? l.role : "none") as LayerRole, face: face(l.face), bones: Array.isArray(l.bones) ? l.bones.filter((b): b is string => typeof b === "string" && ids.has(b)) : [],
  })).filter((l) => l.id && l.src);
  if (!layers.length) return null;
  const dur = num(raw.dur, 2, DUR_MIN, DUR_MAX);
  const keys = (v: unknown): Key[] => (Array.isArray(v) ? v.filter(obj).map((k) => ({ t: num(k.t, 0, 0, dur), v: num(k.v, 0) })).sort((a, b) => a.t - b.t) : []);
  const tracks = Object.fromEntries(Object.entries(obj(raw.tracks) ? raw.tracks : {}).filter(([k]) => ids.has(k) || k === "@x" || k === "@y").map(([k, v]) => [k, keys(v)]));
  const faces = (Array.isArray(raw.faces) ? raw.faces.filter(obj) : []).map((m) => ({ t: num(m.t, 0, 0, dur), face: face(m.face) ?? "normal" as const })).sort((a, b) => a.t - b.t);
  const eyes = (Array.isArray(raw.eyes) ? raw.eyes.filter(obj) : []).slice(0, 4).map((e) => ({ x: num(e.x, 0), y: num(e.y, 0), w: num(e.w, 1, 1), h: num(e.h, 1, 1) }));
  return { v: 1, w, h, layers, bones, dur, speed: num(raw.speed, 1, 0.25, 3), tracks, faces, autoSway: raw.autoSway !== false, autoBlink: raw.autoBlink !== false, eyes };
}
