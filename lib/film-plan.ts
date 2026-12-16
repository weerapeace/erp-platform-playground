/**
 * 🎬 กติกา "โหมดวางแผนถ่ายหนัง" ของสตูดิโอจำลอง (เจ้าของเลือก 2026-12-16 · ข้อ 1–9)
 *   ไฟล์นี้ไม่มีหน้าจอ — เก็บรูปแบบข้อมูล + ตัวคำนวณทั้งหมด เพื่อให้หน้าจอ (components/lesson-anim/film-lab) บาง และเทสต์ได้
 *   ① ห้อง: ผนัง + ประตู/หน้าต่าง (อยู่บนผนัง) · ห้องสำเร็จรูป · วัดระยะ · รูปแปลนไว้วาดทับ (trace)
 *   ② กล้องหลายตัวพร้อมกัน (A B C …) แต่ละตัวมีเลนส์/สูง/ทิศ/อุปกรณ์ (ขาตั้ง สไลเดอร์ ดอลลี่ กิมบอล มือถือ)
 *   ③ ไทม์ไลน์: จุดตั้ง (key) ต่อสิ่งของ → ตำแหน่ง ณ เวลา t (ค่อย ๆ เร่ง/ผ่อน) · นักแสดงเดินตามจุด
 *   ④ ตรวจภาษาหนัง: เส้น 180° · กฎ 30° · ช็อตครบทุกคน · ขาตั้งไฟ/กล้องติดเฟรม · คนเดินหลุดเฟรม · สีไฟปนกัน · กล้องอยู่นอกห้อง
 *   ⑤ ค่ากล้องวิดีโอ: fps · ชัตเตอร์เป็นองศา · T-stop · ND · ISO · สัดส่วนจอแบบหนัง → แสงพอดีกี่สต็อป + ระยะชัด
 *   ⑥⑦ คลังของ / นักแสดง = รูปทรงที่ระบบสร้างเอง (ไม่ติดลิขสิทธิ์) + โมเดลจากคลังโมเดล 3D กลาง
 *   ⑨ เวลา: กลางวัน / แดดเย็น / กลางคืน + ทิศแดด (แดดลอดหน้าต่าง)
 *   พิกัดผัง: เมตร · x = ขวา · y = ลง (เข้าห้อง) · มุม 0° = ชี้ไปทางขวา หมุนตามเข็มนาฬิกา (ตามจอ)
 *   ใช้ซ้ำจาก lib/studio-light: ชนิดไฟ + สีไฟเคลวิน + สูตรระยะชัด (dofRange)
 * คู่มือ docs/studio-sim.md
 */
import { tr } from "@/lib/lang";
import { dofRange, newId, type LightType } from "@/lib/studio-light";

export type Pt = { x: number; y: number };
export type FilmWall = { id: string; a: Pt; b: Pt };
export type OpeningKind = "door" | "window";
export type FilmOpening = { id: string; wall: string; t: number; w: number; kind: OpeningKind };
export type ActorLook = "woman" | "man" | "child";
export type ActorPose = "stand" | "sit";
export type FilmActor = { id: string; name: string; look: ActorLook; outfit: string; skin: "light" | "tan" | "deep"; h: number; x: number; y: number; turn: number; pose: ActorPose };
export type PropKind =
  | "sofa" | "armchair" | "chair" | "table" | "coffee" | "desk" | "bed" | "shelf" | "tvstand" | "counter" | "fridge" | "plant" | "lamp" | "rug" | "door" | "car" | "laptop" | "cup" | "phone" | "stand" | "model";
export type FilmProp = { id: string; kind: PropKind; name: string; x: number; y: number; turn: number; color?: string; model?: { ref: string; name: string; h: number } | null };
export type FilmLightType = Exclude<LightType, "flash">;
export type FilmLight = { id: string; name: string; type: FilmLightType; power: number; k: number; x: number; y: number; h: number; ax: number; ay: number; soft: boolean };
export type CamRig = "tripod" | "slider" | "dolly" | "gimbal" | "handheld";
export type FilmCam = { id: string; name: string; x: number; y: number; h: number; pan: number; tilt: number; lens: number; rig: CamRig; follow: string | null; focus: string | null; crossOk: boolean };
/** จุดตั้งของไทม์ไลน์ — เก็บเฉพาะค่าที่ขยับได้ */
export type FilmKey = { t: number; x: number; y: number; pan?: number; lens?: number; power?: number; turn?: number };
export type FilmTrack = { id: string; keys: FilmKey[] };
export type FilmShot = { id: string; cam: string; t: number; name: string; note: string };
export type Aspect = "2.39" | "1.85" | "16:9" | "9:16" | "4:5";
export type FilmSensor = "ff" | "s35" | "phone";
export type TimeOfDay = "day" | "gold" | "night";
export type FilmVideo = { fps: number; angle: number; tstop: number; nd: number; iso: number; sensor: FilmSensor; aspect: Aspect };
export type FilmTrace = { src: string; x: number; y: number; w: number; opacity: number };

export type FilmPlan = {
  v: 1;
  walls: FilmWall[];
  openings: FilmOpening[];
  actors: FilmActor[];
  props: FilmProp[];
  lights: FilmLight[];
  cams: FilmCam[];
  tracks: FilmTrack[];
  shots: FilmShot[];
  duration: number;
  video: FilmVideo;
  tod: TimeOfDay;
  sunAz: number;
  roomLights: boolean;
  wallH: number;
  wallColor: string;
  floor: "wood" | "tile" | "concrete" | "carpet";
  trace: FilmTrace | null;
  /** คู่นักแสดงที่ใช้ขีดเส้น 180° (ว่าง = 2 คนแรก) */
  axis: [string, string] | null;
};

export const MAX = { walls: 40, openings: 20, actors: 8, props: 40, lights: 12, cams: 6, shots: 24, keys: 24 } as const;
export const DURATION_MAX = 60;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const num = (v: unknown, d: number, lo = -1e6, hi = 1e6) => (typeof v === "number" && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const str = (v: unknown, d: string, n = 60) => (typeof v === "string" ? v.slice(0, n) : d);
const HEXC = /^#[0-9a-f]{6}$/i;
export const rad = (d: number) => (d * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;
/** มุม → −180…180 */
export const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

// ─────────────────────────── ป้ายชื่อ (2 ภาษา · เรียกตอนแสดงผล)
export const LOOKS: Record<ActorLook, { label: () => string; h: number }> = {
  woman: { label: () => tr("ผู้หญิง", "Woman"), h: 1.62 },
  man: { label: () => tr("ผู้ชาย", "Man"), h: 1.75 },
  child: { label: () => tr("เด็ก", "Child"), h: 1.2 },
};
export const OUTFITS = ["#5b6472", "#b5262b", "#2f4a6b", "#e9e4da", "#1c1c1c", "#2f6b4f", "#c08a3e", "#8b5cf6"];
export const RIGS: Record<CamRig, () => string> = {
  tripod: () => tr("ขาตั้ง", "Tripod"), slider: () => tr("สไลเดอร์", "Slider"), dolly: () => tr("ดอลลี่ (ราง)", "Dolly (track)"), gimbal: () => tr("กิมบอล", "Gimbal"), handheld: () => tr("ถือมือ", "Handheld"),
};
/** ของในคลัง: ขนาด กว้าง × ลึก × สูง (เมตร) · หมวด */
export type PropGroup = "furniture" | "kitchen" | "small" | "gear" | "outdoor";
export const PROPS: Record<PropKind, { label: () => string; w: number; d: number; h: number; group: PropGroup; color: string }> = {
  sofa: { label: () => tr("โซฟา", "Sofa"), w: 2, d: 0.9, h: 0.85, group: "furniture", color: "#7d8694" },
  armchair: { label: () => tr("อาร์มแชร์", "Armchair"), w: 0.9, d: 0.85, h: 0.85, group: "furniture", color: "#8a6f5a" },
  chair: { label: () => tr("เก้าอี้", "Chair"), w: 0.46, d: 0.46, h: 0.9, group: "furniture", color: "#8a6a4a" },
  table: { label: () => tr("โต๊ะทานข้าว", "Dining table"), w: 1.6, d: 0.9, h: 0.75, group: "furniture", color: "#8a6a4a" },
  coffee: { label: () => tr("โต๊ะกลาง", "Coffee table"), w: 1.1, d: 0.6, h: 0.42, group: "furniture", color: "#a07e58" },
  desk: { label: () => tr("โต๊ะทำงาน", "Desk"), w: 1.4, d: 0.7, h: 0.75, group: "furniture", color: "#d9cbb6" },
  bed: { label: () => tr("เตียง", "Bed"), w: 1.6, d: 2.05, h: 0.55, group: "furniture", color: "#e8e6e1" },
  shelf: { label: () => tr("ชั้นหนังสือ", "Bookshelf"), w: 1, d: 0.35, h: 1.9, group: "furniture", color: "#6b4f3a" },
  tvstand: { label: () => tr("ชั้นทีวี + ทีวี", "TV + stand"), w: 1.6, d: 0.45, h: 1.25, group: "furniture", color: "#3a3a3a" },
  rug: { label: () => tr("พรม", "Rug"), w: 2, d: 1.4, h: 0.02, group: "furniture", color: "#c9b79c" },
  counter: { label: () => tr("เคาน์เตอร์ครัว", "Kitchen counter"), w: 2.4, d: 0.65, h: 0.9, group: "kitchen", color: "#e2ddd3" },
  fridge: { label: () => tr("ตู้เย็น", "Fridge"), w: 0.7, d: 0.7, h: 1.8, group: "kitchen", color: "#d8dbe0" },
  plant: { label: () => tr("ต้นไม้", "Plant"), w: 0.5, d: 0.5, h: 1.4, group: "small", color: "#3f7d3a" },
  lamp: { label: () => tr("โคมตั้งพื้น", "Floor lamp"), w: 0.4, d: 0.4, h: 1.6, group: "small", color: "#efe6cf" },
  laptop: { label: () => tr("โน้ตบุ๊ก", "Laptop"), w: 0.33, d: 0.23, h: 0.02, group: "small", color: "#9aa0a8" },
  cup: { label: () => tr("แก้ว", "Cup"), w: 0.08, d: 0.08, h: 0.1, group: "small", color: "#f2f2f2" },
  phone: { label: () => tr("มือถือ", "Phone"), w: 0.08, d: 0.16, h: 0.01, group: "small", color: "#1c1c1c" },
  door: { label: () => tr("ประตูตั้งลอย", "Free-standing door"), w: 0.9, d: 0.1, h: 2.05, group: "furniture", color: "#a07e58" },
  stand: { label: () => tr("แท่นวางสินค้า", "Product plinth"), w: 0.5, d: 0.5, h: 0.6, group: "gear", color: "#e8e6e1" },
  car: { label: () => tr("รถยนต์", "Car"), w: 1.8, d: 4.5, h: 1.45, group: "outdoor", color: "#2f4a6b" },
  model: { label: () => tr("จากคลังโมเดล 3D", "From 3D library"), w: 0.5, d: 0.5, h: 0.5, group: "small", color: "#e8e6e1" },
};
export const PROP_GROUPS: { key: PropGroup; label: () => string }[] = [
  { key: "furniture", label: () => tr("เฟอร์นิเจอร์", "Furniture") },
  { key: "kitchen", label: () => tr("ครัว", "Kitchen") },
  { key: "small", label: () => tr("ของชิ้นเล็ก", "Small props") },
  { key: "gear", label: () => tr("อุปกรณ์", "Gear") },
  { key: "outdoor", label: () => tr("นอกบ้าน", "Outdoor") },
];
/** ความสว่างที่ 1 เมตร ตอนแรงสุด (ลักซ์ · ค่าประมาณของไฟถ่ายวิดีโอทั่วไป) */
export const FILM_LIGHTS: Record<FilmLightType, { label: () => string; lux1m: number; k: number }> = {
  cob: { label: () => tr("ไฟ COB 300W", "COB 300W"), lux1m: 30000, k: 5600 },
  panel: { label: () => tr("ไฟแผง LED 1×1", "LED panel 1×1"), lux1m: 6000, k: 5600 },
  tube: { label: () => tr("ไฟหลอดยาว", "Tube light"), lux1m: 1200, k: 3200 },
  window: { label: () => tr("ไฟจำลองหน้าต่าง", "Window light"), lux1m: 9000, k: 5600 },
};
export const ASPECTS: { key: Aspect; w: number; h: number; label: () => string }[] = [
  { key: "2.39", w: 2.39, h: 1, label: () => tr("2.39:1 หนังจอกว้าง", "2.39:1 scope") },
  { key: "1.85", w: 1.85, h: 1, label: () => tr("1.85:1 หนัง", "1.85:1 flat") },
  { key: "16:9", w: 16, h: 9, label: () => "16:9" },
  { key: "9:16", w: 9, h: 16, label: () => tr("9:16 รีล", "9:16 reel") },
  { key: "4:5", w: 4, h: 5, label: () => tr("4:5 ฟีด", "4:5 feed") },
];
export const aspectRatio = (a: Aspect) => { const x = ASPECTS.find((v) => v.key === a) ?? ASPECTS[0]; return x.w / x.h; };
/** ความกว้างเซนเซอร์ (มม.) — มือถือ: เลนส์ที่ใส่ถือเป็นค่าเทียบ FF */
export const FILM_SENSORS: Record<FilmSensor, { w: number; label: () => string }> = {
  ff: { w: 36, label: () => "Full frame" },
  s35: { w: 24.9, label: () => "Super 35" },
  phone: { w: 36, label: () => tr("มือถือ", "Phone") },
};
export const PHONE_T = 1.8;
export const FPS_LIST = [24, 25, 30, 50, 60, 120] as const;
export const ANGLE_LIST = [45, 90, 144, 172.8, 180, 270, 360] as const;
export const T_LIST = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16] as const;
export const ND_LIST = [0, 0.3, 0.6, 0.9, 1.2, 1.5, 1.8] as const;
export const FILM_ISO = [100, 200, 400, 800, 1600, 3200, 6400] as const;
export const LENS_LIST = [14, 18, 24, 28, 35, 50, 65, 85, 100, 135] as const;
export const PHONE_LENS = [13, 24, 48, 77] as const;
export const TODS: Record<TimeOfDay, { label: () => string; sunLux: number; k: number; elev: number; sky: string }> = {
  day: { label: () => tr("กลางวัน", "Day"), sunLux: 20000, k: 5600, elev: 55, sky: "#cfe3f5" },
  gold: { label: () => tr("แดดเย็น", "Golden hour"), sunLux: 6000, k: 3400, elev: 10, sky: "#f4c993" },
  night: { label: () => tr("กลางคืน", "Night"), sunLux: 0, k: 4100, elev: -10, sky: "#141a2b" },
};

// ─────────────────────────── ห้องสำเร็จรูป
function box(x0: number, y0: number, x1: number, y1: number): FilmWall[] {
  const P = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
  return P.map((a, i) => ({ id: newId(), a, b: P[(i + 1) % 4] }));
}
export type RoomPreset = "living" | "bedroom" | "kitchen" | "office" | "studio" | "empty";
export const ROOM_PRESETS: Record<RoomPreset, () => string> = {
  living: () => tr("ห้องนั่งเล่น 6×4.5 ม.", "Living room 6×4.5 m"),
  bedroom: () => tr("ห้องนอน 4×3.6 ม.", "Bedroom 4×3.6 m"),
  kitchen: () => tr("ครัว 4.5×3 ม.", "Kitchen 4.5×3 m"),
  office: () => tr("ออฟฟิศ 7×5 ม.", "Office 7×5 m"),
  studio: () => tr("สตูดิโอเปล่า 10×8 ม.", "Empty studio 10×8 m"),
  empty: () => tr("ไม่มีผนัง (กลางแจ้ง)", "No walls (outdoors)"),
};
const P = (kind: PropKind, x: number, y: number, turn = 0, name?: string): FilmProp => ({ id: newId(), kind, name: name ?? PROPS[kind].label(), x, y, turn });
export function roomPreset(k: RoomPreset): Pick<FilmPlan, "walls" | "openings" | "props"> {
  const make = (w: number, h: number, ops: [number, number, number, OpeningKind][], props: FilmProp[]) => {
    const walls = box(0, 0, w, h);
    return { walls, openings: ops.map(([wi, t, ow, kind]) => ({ id: newId(), wall: walls[wi].id, t, w: ow, kind })), props };
  };
  if (k === "living") return make(6, 4.5, [[0, 0.5, 1.8, "window"], [3, 0.8, 0.9, "door"]], [P("sofa", 3, 0.75), P("rug", 3, 2), P("coffee", 3, 1.9), P("tvstand", 3, 4.2, 180), P("plant", 5.5, 0.4), P("lamp", 0.4, 0.5)]);
  if (k === "bedroom") return make(4, 3.6, [[1, 0.5, 1.4, "window"], [2, 0.8, 0.9, "door"]], [P("bed", 1.4, 1.2), P("shelf", 3.7, 3.3, 180), P("lamp", 0.4, 0.4)]);
  if (k === "kitchen") return make(4.5, 3, [[0, 0.7, 1.2, "window"], [3, 0.5, 0.9, "door"]], [P("counter", 2, 0.35), P("fridge", 4.1, 0.4), P("table", 2.2, 2)]);
  if (k === "office") return make(7, 5, [[0, 0.3, 2, "window"], [0, 0.75, 2, "window"], [2, 0.15, 1, "door"]], [P("desk", 2, 1.5), P("chair", 2, 2.1, 180), P("desk", 5, 1.5), P("chair", 5, 2.1, 180), P("shelf", 6.8, 4, 90), P("plant", 0.4, 4.6)]);
  if (k === "studio") return make(10, 8, [[2, 0.5, 2.4, "door"]], []);
  return { walls: [], openings: [], props: [] };
}

// ─────────────────────────── ค่าเริ่มต้น
export const newActor = (i: number, x = 3, y = 2.5): FilmActor => {
  const look: ActorLook = i % 2 ? "man" : "woman";
  return { id: newId(), name: [tr("มายด์", "Mind"), tr("ต้น", "Ton"), tr("ฝน", "Fon"), tr("บอส", "Boss"), tr("แพร", "Prae"), tr("เจ", "Jay"), tr("ปลา", "Pla"), tr("เอก", "Ek")][i % 8], look, outfit: OUTFITS[i % OUTFITS.length], skin: "tan", h: LOOKS[look].h, x, y, turn: 0, pose: "stand" };
};
export const newCam = (i: number, x = 3, y = 4, pan = -90): FilmCam => ({ id: newId(), name: camLetter(i), x, y, h: 1.5, pan, tilt: 0, lens: [35, 85, 50, 24, 65, 135][i % 6], rig: "tripod", follow: null, focus: null, crossOk: false });
export const newFilmLight = (x = 1, y = 3.5): FilmLight => ({ id: newId(), name: FILM_LIGHTS.panel.label(), type: "panel", power: 60, k: 5600, x, y, h: 2, ax: 3, ay: 2.4, soft: true });
export const camLetter = (i: number) => String.fromCharCode(65 + (i % 26));

export function defaultPlan(): FilmPlan {
  const room = roomPreset("living");
  const a1 = { ...newActor(0, 2.4, 2.7), turn: -15 }, a2 = { ...newActor(1, 3.7, 2.5), turn: 165 };
  return {
    v: 1, ...room,
    actors: [a1, a2],
    lights: [{ ...newFilmLight(1.1, 3.9), name: tr("ไฟหลัก", "Key"), ax: a1.x, ay: a1.y }, { ...newFilmLight(5.2, 3.6), name: tr("ไฟเติม", "Fill"), power: 30, ax: a2.x, ay: a2.y }],
    cams: [{ ...newCam(0, 3.05, 4.1, -90), lens: 28, focus: a1.id }, { ...newCam(1, 1.4, 3.6, -20), lens: 85, h: 1.62, focus: a2.id }, { ...newCam(2, 4.8, 3.4, -150), lens: 50, focus: a1.id }],
    tracks: [], shots: [], duration: 8,
    video: { fps: 24, angle: 180, tstop: 2.8, nd: 0.9, iso: 800, sensor: "ff", aspect: "2.39" },   // กลางวันในห้อง + ไฟ 2 ดวง ที่ T2.8 ต้องใส่ ND ราว 0.9 (เหมือนกองจริง)
    tod: "day", sunAz: 120, roomLights: true, wallH: 2.7, wallColor: "#ede6da", floor: "wood", trace: null, axis: null,
  };
}

// ─────────────────────────── ตรวจค่าที่อ่านมา (จากที่บันทึก / ลิงก์) — ค่าเพี้ยน = ใช้ค่าเริ่มต้น
const pt = (v: unknown): Pt => { const o = (v ?? {}) as Record<string, unknown>; return { x: num(o.x, 0, -50, 50), y: num(o.y, 0, -50, 50) }; };
const oneOf = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
const arr = (v: unknown, n: number) => (Array.isArray(v) ? v.slice(0, n) : []);
const id = (v: unknown) => (typeof v === "string" && v ? v.slice(0, 40) : newId());
export function cleanPlan(v: unknown): FilmPlan {
  const d = defaultPlan();
  if (!v || typeof v !== "object") return d;
  const o = v as Record<string, unknown>;
  const walls: FilmWall[] = arr(o.walls, MAX.walls).map((w: Record<string, unknown>) => ({ id: id(w?.id), a: pt(w?.a), b: pt(w?.b) })).filter((w) => dist(w.a, w.b) > 0.05);
  const wallIds = new Set(walls.map((w) => w.id));
  const openings: FilmOpening[] = arr(o.openings, MAX.openings).map((x: Record<string, unknown>) => ({ id: id(x?.id), wall: str(x?.wall, ""), t: num(x?.t, 0.5, 0, 1), w: num(x?.w, 0.9, 0.4, 6), kind: oneOf(x?.kind, ["door", "window"] as const, "door") })).filter((x) => wallIds.has(x.wall));
  const actors: FilmActor[] = arr(o.actors, MAX.actors).map((a: Record<string, unknown>, i) => {
    const look = oneOf(a?.look, ["woman", "man", "child"] as const, "woman");
    return { id: id(a?.id), name: str(a?.name, newActor(i).name, 40), look, outfit: typeof a?.outfit === "string" && HEXC.test(a.outfit) ? a.outfit : OUTFITS[0], skin: oneOf(a?.skin, ["light", "tan", "deep"] as const, "tan"), h: num(a?.h, LOOKS[look].h, 0.8, 2.1), x: num(a?.x, 3, -50, 50), y: num(a?.y, 2, -50, 50), turn: wrap(num(a?.turn, 0)), pose: oneOf(a?.pose, ["stand", "sit"] as const, "stand") };
  });
  const kinds = Object.keys(PROPS) as PropKind[];
  const props: FilmProp[] = arr(o.props, MAX.props).map((p: Record<string, unknown>) => {
    const kind = oneOf(p?.kind, kinds, "chair");
    const m = p?.model as Record<string, unknown> | null | undefined;
    const model = kind === "model" && m && typeof m.ref === "string" ? { ref: m.ref.slice(0, 300), name: str(m.name, "", 80), h: num(m.h, 50, 1, 600) } : null;
    return { id: id(p?.id), kind, name: str(p?.name, PROPS[kind].label(), 40), x: num(p?.x, 0, -50, 50), y: num(p?.y, 0, -50, 50), turn: wrap(num(p?.turn, 0)), color: typeof p?.color === "string" && HEXC.test(p.color) ? p.color : undefined, model };
  }).filter((p) => p.kind !== "model" || p.model);
  const lights: FilmLight[] = arr(o.lights, MAX.lights).map((l: Record<string, unknown>) => {
    const type = oneOf(l?.type, ["cob", "panel", "tube", "window"] as const, "panel");
    return { id: id(l?.id), name: str(l?.name, FILM_LIGHTS[type].label(), 40), type, power: num(l?.power, 60, 0, 100), k: num(l?.k, FILM_LIGHTS[type].k, 2000, 10000), x: num(l?.x, 1, -50, 50), y: num(l?.y, 1, -50, 50), h: num(l?.h, 2, 0.2, 6), ax: num(l?.ax, 3, -50, 50), ay: num(l?.ay, 2, -50, 50), soft: l?.soft !== false };
  });
  const actorIds = new Set(actors.map((a) => a.id));
  const cams: FilmCam[] = arr(o.cams, MAX.cams).map((c: Record<string, unknown>, i) => ({
    id: id(c?.id), name: str(c?.name, camLetter(i), 20), x: num(c?.x, 3, -50, 50), y: num(c?.y, 4, -50, 50), h: num(c?.h, 1.5, 0.1, 6), pan: wrap(num(c?.pan, -90)), tilt: num(c?.tilt, 0, -80, 80), lens: num(c?.lens, 35, 8, 300),
    rig: oneOf(c?.rig, ["tripod", "slider", "dolly", "gimbal", "handheld"] as const, "tripod"),
    follow: typeof c?.follow === "string" && actorIds.has(c.follow) ? c.follow : null, focus: typeof c?.focus === "string" && actorIds.has(c.focus) ? c.focus : null, crossOk: c?.crossOk === true,
  }));
  const ids = new Set([...actors, ...props, ...lights, ...cams].map((x) => x.id));
  const duration = num(o.duration, 8, 1, DURATION_MAX);
  const tracks: FilmTrack[] = arr(o.tracks, 80).map((t: Record<string, unknown>) => ({
    id: str(t?.id, ""),
    keys: arr(t?.keys, MAX.keys).map((k: Record<string, unknown>) => {
      const key: FilmKey = { t: num(k?.t, 0, 0, duration), x: num(k?.x, 0, -50, 50), y: num(k?.y, 0, -50, 50) };
      if (typeof k?.pan === "number") key.pan = wrap(num(k.pan, 0));
      if (typeof k?.lens === "number") key.lens = num(k.lens, 35, 8, 300);
      if (typeof k?.power === "number") key.power = num(k.power, 50, 0, 100);
      if (typeof k?.turn === "number") key.turn = wrap(num(k.turn, 0));
      return key;
    }).sort((a, b) => a.t - b.t),
  })).filter((t) => ids.has(t.id) && t.keys.length > 0);
  const camIds = new Set(cams.map((c) => c.id));
  const shots: FilmShot[] = arr(o.shots, MAX.shots).map((s: Record<string, unknown>) => ({ id: id(s?.id), cam: str(s?.cam, ""), t: num(s?.t, 0, 0, duration), name: str(s?.name, "", 60), note: str(s?.note, "", 300) })).filter((s) => camIds.has(s.cam));
  const vv = (o.video ?? {}) as Record<string, unknown>;
  const video: FilmVideo = {
    fps: (FPS_LIST as readonly number[]).includes(vv.fps as number) ? (vv.fps as number) : 24, angle: num(vv.angle, 180, 11, 360), tstop: num(vv.tstop, 2.8, 1, 22), nd: num(vv.nd, 0, 0, 3), iso: num(vv.iso, 800, 50, 25600),
    sensor: oneOf(vv.sensor, ["ff", "s35", "phone"] as const, "ff"), aspect: oneOf(vv.aspect, ["2.39", "1.85", "16:9", "9:16", "4:5"] as const, "2.39"),
  };
  const tr0 = o.trace as Record<string, unknown> | null | undefined;
  const trace = tr0 && typeof tr0.src === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(tr0.src) && tr0.src.length < 600_000
    ? { src: tr0.src, x: num(tr0.x, 0, -50, 50), y: num(tr0.y, 0, -50, 50), w: num(tr0.w, 8, 0.5, 100), opacity: num(tr0.opacity, 0.5, 0.05, 1) } : null;
  const ax = Array.isArray(o.axis) && o.axis.length === 2 && actorIds.has(o.axis[0]) && actorIds.has(o.axis[1]) && o.axis[0] !== o.axis[1] ? [o.axis[0], o.axis[1]] as [string, string] : null;
  return {
    v: 1, walls, openings, actors, props, lights, cams, tracks, shots, duration, video,
    tod: oneOf(o.tod, ["day", "gold", "night"] as const, "day"), sunAz: wrap(num(o.sunAz, 120)), roomLights: o.roomLights !== false,
    wallH: num(o.wallH, 2.7, 2, 6), wallColor: typeof o.wallColor === "string" && HEXC.test(o.wallColor) ? o.wallColor : d.wallColor,
    floor: oneOf(o.floor, ["wood", "tile", "concrete", "carpet"] as const, "wood"), trace, axis: ax,
  };
}

// ─────────────────────────── ไทม์ไลน์ ③
const ease = (x: number) => x * x * (3 - 2 * x);
const lerpAng = (a: number, b: number, k: number) => a + wrap(b - a) * k;
/** ค่าของสิ่งของ ณ เวลา t (ไม่มีจุดตั้ง = ค่าปัจจุบัน) */
export function keyAt(track: FilmTrack | undefined, t: number): FilmKey | null {
  if (!track || !track.keys.length) return null;
  const ks = track.keys;
  if (t <= ks[0].t) return ks[0];
  if (t >= ks[ks.length - 1].t) return ks[ks.length - 1];
  const i = ks.findIndex((k) => k.t > t);
  const a = ks[i - 1], b = ks[i], k = ease((t - a.t) / Math.max(1e-6, b.t - a.t));
  const mix = (p?: number, q?: number) => (p == null ? q : q == null ? p : p + (q - p) * k);
  const out: FilmKey = { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  if (a.pan != null || b.pan != null) out.pan = a.pan != null && b.pan != null ? wrap(lerpAng(a.pan, b.pan, k)) : (a.pan ?? b.pan);
  if (a.turn != null || b.turn != null) out.turn = a.turn != null && b.turn != null ? wrap(lerpAng(a.turn, b.turn, k)) : (a.turn ?? b.turn);
  const ln = mix(a.lens, b.lens); if (ln != null) out.lens = ln;
  const pw = mix(a.power, b.power); if (pw != null) out.power = pw;
  return out;
}
/** ฉาก ณ เวลา t — ทุกอย่างที่มีจุดตั้งถูกเลื่อนไปตำแหน่ง ณ เวลานั้น · กล้องที่ "ตาม" นักแสดง หันหาเอง */
export function planAt(p: FilmPlan, t: number): FilmPlan {
  if (!p.tracks.length && !p.cams.some((c) => c.follow)) return p;
  const tk = new Map(p.tracks.map((x) => [x.id, x]));
  const actors = p.actors.map((a) => { const k = keyAt(tk.get(a.id), t); return k ? { ...a, x: k.x, y: k.y, turn: k.turn ?? a.turn } : a; });
  const props = p.props.map((a) => { const k = keyAt(tk.get(a.id), t); return k ? { ...a, x: k.x, y: k.y, turn: k.turn ?? a.turn } : a; });
  const lights = p.lights.map((a) => { const k = keyAt(tk.get(a.id), t); return k ? { ...a, x: k.x, y: k.y, power: k.power ?? a.power } : a; });
  const byId = new Map(actors.map((a) => [a.id, a]));
  const cams = p.cams.map((c) => {
    const k = keyAt(tk.get(c.id), t);
    const c2 = k ? { ...c, x: k.x, y: k.y, pan: k.pan ?? c.pan, lens: k.lens ?? c.lens } : c;
    const f = c2.follow ? byId.get(c2.follow) : null;
    return f ? { ...c2, pan: deg(Math.atan2(f.y - c2.y, f.x - c2.x)) } : c2;
  });
  return { ...p, actors, props, lights, cams };
}
/** ใส่/แทนจุดตั้งที่เวลา t (ห่างไม่ถึง 0.05 วิ = แทนจุดเดิม) */
export function setKey(p: FilmPlan, objId: string, key: FilmKey): FilmPlan {
  const tracks = p.tracks.some((x) => x.id === objId) ? p.tracks : [...p.tracks, { id: objId, keys: [] }];
  return { ...p, tracks: tracks.map((x) => x.id !== objId ? x : { ...x, keys: [...x.keys.filter((k) => Math.abs(k.t - key.t) > 0.05), key].sort((a, b) => a.t - b.t).slice(0, MAX.keys) }) };
}
export function removeKey(p: FilmPlan, objId: string, t: number): FilmPlan {
  return { ...p, tracks: p.tracks.map((x) => (x.id === objId ? { ...x, keys: x.keys.filter((k) => Math.abs(k.t - t) > 0.05) } : x)).filter((x) => x.keys.length) };
}
/** ตำแหน่ง/ค่าปัจจุบันของสิ่งของ (ไว้สร้างจุดตั้ง) */
export function keyFromObj(o: FilmActor | FilmProp | FilmLight | FilmCam, t: number): FilmKey {
  const k: FilmKey = { t, x: o.x, y: o.y };
  if ("pan" in o) { k.pan = o.pan; k.lens = o.lens; }
  if ("power" in o) k.power = o.power;
  if ("turn" in o) k.turn = o.turn;
  return k;
}
/** นักแสดงกำลังเดินไหม (ไว้แกว่งขา) */
export function isMoving(p: FilmPlan, objId: string, t: number): boolean {
  const tk = p.tracks.find((x) => x.id === objId); if (!tk) return false;
  const a = keyAt(tk, t - 0.05), b = keyAt(tk, t + 0.05);
  return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) > 0.01;
}

// ─────────────────────────── กล้อง ⑤ (มุมรับภาพ · ขนาดภาพ · แสง · ระยะชัด)
export function camFov(c: Pick<FilmCam, "lens">, v: FilmVideo): { h: number; v: number } {
  const sw = FILM_SENSORS[v.sensor].w, ar = aspectRatio(v.aspect);
  // เซนเซอร์วิดีโอ 16:9 · จอกว้างกว่า = ตัดบน-ล่าง · จอแคบกว่า (4:5 / 9:16) = ครอปจากกลางเซนเซอร์
  const sensH = ar >= 16 / 9 ? sw / ar : (sw * 9) / 16;
  const sensW = ar >= 16 / 9 ? sw : sensH * ar;
  return { h: 2 * deg(Math.atan(sensW / 2 / c.lens)), v: 2 * deg(Math.atan(sensH / 2 / c.lens)) };
}
/** ชัตเตอร์เป็นวินาที จากองศา: 180° ที่ 24fps = 1/48 */
export const shutterSec = (v: Pick<FilmVideo, "fps" | "angle">) => v.angle / (360 * v.fps);
export const shutterText = (v: Pick<FilmVideo, "fps" | "angle">) => `1/${Math.round(1 / shutterSec(v))}`;
const tStop = (v: FilmVideo) => (v.sensor === "phone" ? PHONE_T : v.tstop);

/** สิ่งที่กล้องตัวนี้มองเห็น (ในกรวยมุมกล้องแนวนอน) */
export function inView(c: FilmCam, v: FilmVideo, q: Pt, margin = 0): boolean {
  const d = dist(c, q); if (d < 0.25) return false;
  const off = Math.abs(wrap(deg(Math.atan2(q.y - c.y, q.x - c.x)) - c.pan));
  return off <= camFov(c, v).h / 2 + margin;
}
/** ตัวหลักของช็อต = นักแสดงที่โฟกัส หรือคนที่ใกล้แกนกล้องที่สุดในเฟรม */
export function mainSubject(p: FilmPlan, c: FilmCam): FilmActor | null {
  const f = c.focus ? p.actors.find((a) => a.id === c.focus) : null;
  if (f && inView(c, p.video, f)) return f;
  let best: FilmActor | null = null, bs = 1e9;
  for (const a of p.actors) {
    if (!inView(c, p.video, a)) continue;
    const off = Math.abs(wrap(deg(Math.atan2(a.y - c.y, a.x - c.x)) - c.pan));
    const s = off * 0.05 + dist(c, a);
    if (s < bs) { bs = s; best = a; }
  }
  return best;
}
export type ShotSize = "ecu" | "cu" | "mcu" | "ms" | "fs" | "ws";
export const SHOT_SIZES: Record<ShotSize, () => string> = {
  ecu: () => tr("ใกล้มาก", "Extreme close-up"), cu: () => tr("ภาพใกล้", "Close-up"), mcu: () => tr("ใกล้ระดับอก", "Medium close-up"),
  ms: () => tr("ครึ่งตัว", "Medium shot"), fs: () => tr("เต็มตัว", "Full shot"), ws: () => tr("ภาพกว้าง", "Wide shot"),
};
export function shotSize(p: FilmPlan, c: FilmCam): { size: ShotSize; subject: FilmActor | null; inFrame: FilmActor[] } {
  const inFrame = p.actors.filter((a) => inView(c, p.video, a));
  const subject = mainSubject(p, c);
  if (!subject) return { size: "ws", subject: null, inFrame };
  const fov = camFov(c, p.video);
  const visH = 2 * dist(c, subject) * Math.tan(rad(fov.v / 2));
  const k = visH / subject.h;
  const size: ShotSize = k < 0.18 ? "ecu" : k < 0.32 ? "cu" : k < 0.5 ? "mcu" : k < 0.8 ? "ms" : k < 1.4 ? "fs" : "ws";
  return { size, subject, inFrame };
}

/** แสงที่ตกบนจุด q (ลักซ์) — ไฟแต่ละดวง: ความแรง × จางตามระยะยกกำลังสอง × มุมออกจากแกนไฟ + แดดผ่านหน้าต่าง + ไฟห้อง */
export function luxAt(p: FilmPlan, q: Pt, qh = 1.5): { lux: number; parts: { id: string; name: string; lux: number; k: number }[] } {
  const parts: { id: string; name: string; lux: number; k: number }[] = [];
  for (const l of p.lights) {
    if (l.power <= 0) continue;
    const d3 = Math.hypot(l.x - q.x, l.y - q.y, l.h - qh);
    const aim = Math.atan2(l.ay - l.y, l.ax - l.x), to = Math.atan2(q.y - l.y, q.x - l.x);
    const off = Math.abs(wrap(deg(to - aim)));
    const spread = l.soft ? 70 : 35;
    const beam = off <= spread / 2 ? 1 : Math.max(0, 1 - (off - spread / 2) / 30);
    const lux = (FILM_LIGHTS[l.type].lux1m * (l.power / 100) * (l.soft ? 0.45 : 1) * beam) / Math.max(0.25, d3 * d3);
    if (lux > 0.5) parts.push({ id: l.id, name: l.name, lux, k: l.k });
  }
  const tod = TODS[p.tod];
  const wins = p.openings.filter((o) => o.kind === "window");
  if (tod.sunLux > 0 && wins.length) {
    for (const o of wins) {
      const w = p.walls.find((x) => x.id === o.wall); if (!w) continue;
      const c = { x: w.a.x + (w.b.x - w.a.x) * o.t, y: w.a.y + (w.b.y - w.a.y) * o.t };
      const d = Math.max(0.6, dist(c, q));
      const lux = (tod.sunLux * 0.12 * o.w) / (d * d);   // แสงฟ้าที่ลอดหน้าต่าง (ประมาณ)
      parts.push({ id: o.id, name: tr("หน้าต่าง", "Window"), lux, k: tod.k + 600 });
    }
  }
  if (p.roomLights) parts.push({ id: "__room", name: tr("ไฟห้อง", "Room lights"), lux: 150, k: 3500 });
  return { lux: parts.reduce((s, x) => s + x.lux, 0), parts };
}
export type FilmExposure = { lux: number; ev100: number; stops: number; label: string; tone: "ok" | "warn" | "bad"; tstop: number; shutter: string; dof: { near: number; far: number; at: number } | null; keyK: number };
/** แสงพอดีไหม: เทียบค่าที่ต้องใช้ (EV ของฉาก) กับค่ากล้อง (T-stop · ชัตเตอร์ · ISO · ND) */
export function exposure(p: FilmPlan, c: FilmCam): FilmExposure {
  const subj = mainSubject(p, c);
  const q = subj ?? { x: c.x + Math.cos(rad(c.pan)) * 2, y: c.y + Math.sin(rad(c.pan)) * 2 };
  const { lux, parts } = luxAt(p, q, subj ? subj.h * 0.9 : 1.2);
  const ev100 = Math.log2(Math.max(0.1, lux) / 2.5);
  const v = p.video, T = tStop(v);
  const camEv = Math.log2((T * T) / shutterSec(v)) - Math.log2(v.iso / 100) + v.nd / 0.3;
  const stops = Math.round((ev100 - camEv) * 10) / 10;
  const a = Math.abs(stops);
  const label = a < 0.4 ? tr("แสงพอดี", "Exposed well") : stops > 0 ? tr(`สว่างเกิน ${stops.toFixed(1)} สต็อป`, `${stops.toFixed(1)} stops over`) : tr(`มืด ${a.toFixed(1)} สต็อป`, `${a.toFixed(1)} stops under`);
  const top = parts.slice().sort((x, y) => y.lux - x.lux)[0];
  let dof: FilmExposure["dof"] = null;
  const f = c.focus ? p.actors.find((x) => x.id === c.focus) : subj;
  if (f) {
    const at = dist(c, f), crop = 36 / FILM_SENSORS[v.sensor].w;
    const real = v.sensor === "phone" ? c.lens / 6.5 : c.lens;   // มือถือ: เลนส์จริงสั้นมาก (เซนเซอร์เล็ก)
    const coc = v.sensor === "phone" ? 0.005 : 0.03 / crop;
    dof = { ...dofRange(real, T, at, coc), at };
  }
  return { lux: Math.round(lux), ev100, stops, label, tone: a < 0.7 ? "ok" : a < 1.7 ? "warn" : "bad", tstop: T, shutter: shutterText(v), dof, keyK: top?.k ?? 5600 };
}
/** ND ที่ควรใส่ให้แสงพอดี (ปัดเป็นขั้น 0.3) */
export function suggestNd(p: FilmPlan, c: FilmCam): number {
  const e = exposure(p, c);
  const nd = Math.max(0, Math.round((p.video.nd + e.stops * 0.3) / 0.3) * 0.3);
  return Math.min(1.8, Math.round(nd * 10) / 10);
}

// ─────────────────────────── ตรวจภาษาหนัง ④
export type FilmCheck = { id: string; level: "bad" | "warn" | "tip"; title: string; desc: string; target?: string; fix?: "crossOk" };
/** ฝั่งของเส้น 180° (+1 / −1) */
export const sideOf = (a: Pt, b: Pt, q: Pt) => Math.sign((b.x - a.x) * (q.y - a.y) - (b.y - a.y) * (q.x - a.x));
export function axisPair(p: FilmPlan): [FilmActor, FilmActor] | null {
  if (p.axis) { const a = p.actors.find((x) => x.id === p.axis![0]), b = p.actors.find((x) => x.id === p.axis![1]); if (a && b) return [a, b]; }
  return p.actors.length >= 2 ? [p.actors[0], p.actors[1]] : null;
}
/** จุดในห้องไหม (ใช้ผนังทั้งหมดเป็นรูปปิด · ไม่มีผนัง = กลางแจ้ง ถือว่าอยู่ในห้องเสมอ) */
export function insideRoom(p: FilmPlan, q: Pt): boolean {
  if (p.walls.length < 3) return true;
  let n = 0;
  for (const w of p.walls) {
    const { a, b } = w;
    if ((a.y > q.y) !== (b.y > q.y) && q.x < ((b.x - a.x) * (q.y - a.y)) / (b.y - a.y) + a.x) n++;
  }
  return n % 2 === 1;
}
/** ระยะจากจุดถึงผนังที่ใกล้ที่สุดด้านหลังกล้อง (ถอยได้อีกกี่เมตร) */
export function backRoom(p: FilmPlan, c: FilmCam): number | null {
  if (p.walls.length < 3) return null;
  const dx = -Math.cos(rad(c.pan)), dy = -Math.sin(rad(c.pan));
  let best: number | null = null;
  for (const w of p.walls) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y;
    const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-9) continue;
    const s = ((w.a.x - c.x) * ey - (w.a.y - c.y) * ex) / den;
    const u = ((w.a.x - c.x) * dy - (w.a.y - c.y) * dx) / den;
    if (s > 0 && u >= 0 && u <= 1 && (best == null || s < best)) best = s;
  }
  return best;
}
export function filmChecks(p0: FilmPlan, opts?: { samples?: number }): FilmCheck[] {
  const out: FilmCheck[] = [];
  const p = p0;
  const name = (c: FilmCam) => tr(`กล้อง ${c.name}`, `Camera ${c.name}`);
  // เส้น 180°
  const ax = axisPair(p);
  if (ax && p.cams.length >= 2) {
    const [A, B] = ax;
    const ref = p.cams.find((c) => sideOf(A, B, c) !== 0);
    if (ref) {
      const s0 = sideOf(A, B, ref);
      for (const c of p.cams) {
        if (c === ref || c.crossOk) continue;
        if (sideOf(A, B, c) === -s0) out.push({ id: `cross-${c.id}`, level: "bad", target: c.id, fix: "crossOk", title: tr(`${name(c)} ข้ามเส้น 180°`, `${name(c)} crosses the 180° line`), desc: tr(`อยู่คนละฝั่งเส้น ${A.name}–${B.name} กับ${name(ref)} ตัดต่อแล้วทิศที่คนหันจะสลับ · ย้ายกล้อง หรือกด "ตั้งใจข้าม" ถ้ามีช็อตพาข้าม`, `It's on the other side of the ${A.name}–${B.name} line from ${name(ref)}; screen direction will flip in the edit. Move it, or mark it as intended if you have a bridging shot.`) });
      }
    }
  }
  // ช็อตลิสต์ — กฎ 30° + ครอบคลุมทุกคน
  const shotCams = p.shots.map((s) => ({ s, pl: planAt(p, s.t) })).map(({ s, pl }) => ({ s, pl, c: pl.cams.find((c) => c.id === s.cam) })).filter((x) => x.c);
  for (let i = 1; i < shotCams.length; i++) {
    const a = shotCams[i - 1], b = shotCams[i];
    const sa = mainSubject(a.pl, a.c!), sb = mainSubject(b.pl, b.c!);
    if (!sa || !sb || sa.id !== sb.id) continue;
    const angA = deg(Math.atan2(a.c!.y - sa.y, a.c!.x - sa.x)), angB = deg(Math.atan2(b.c!.y - sb.y, b.c!.x - sb.x));
    const lensK = Math.max(a.c!.lens, b.c!.lens) / Math.min(a.c!.lens, b.c!.lens);
    const dK = Math.max(dist(a.c!, sa), dist(b.c!, sb)) / Math.max(0.1, Math.min(dist(a.c!, sa), dist(b.c!, sb)));
    if (Math.abs(wrap(angA - angB)) < 30 && lensK * dK < 1.5) out.push({ id: `j30-${b.s.id}`, level: "warn", target: b.s.cam, title: tr(`ช็อต ${i}→${i + 1} ภาพกระโดด (กฎ 30°)`, `Shots ${i}→${i + 1} jump cut (30° rule)`), desc: tr(`มุมต่างกันไม่ถึง 30° และขนาดภาพใกล้เคียงกัน · ขยับกล้องอีกตัว หรือเปลี่ยนเลนส์ให้ต่างกันชัด`, `Less than 30° apart with similar framing. Move one camera or change lenses clearly.`) });
  }
  if (p.shots.length) {
    for (const a of p.actors) {
      const close = shotCams.some(({ pl, c }) => { const r = shotSize(pl, c!); return r.subject?.id === a.id && ["ecu", "cu", "mcu", "ms"].includes(r.size); });
      if (!close) out.push({ id: `cov-${a.id}`, level: "tip", target: a.id, title: tr(`ยังไม่มีช็อตใกล้ของ${a.name}`, `No close shot of ${a.name} yet`), desc: tr("ตอนตัดต่อมักต้องใช้ภาพสีหน้า/ปฏิกิริยา", "Editors usually need reaction shots") });
    }
  } else if (p.cams.length) out.push({ id: "noshots", level: "tip", title: tr("ยังไม่มีช็อตลิสต์", "No shot list yet"), desc: tr('เลือกกล้อง แล้วกด "+ เก็บช็อต" ที่เวลาที่ต้องการ — ระบบจะตรวจกฎ 30° และช็อตครบทุกคนให้', 'Pick a camera and press "+ Add shot" at a time — the 30° rule and coverage are then checked') });
  // ติดเฟรม: ขาตั้งไฟ / กล้องตัวอื่น · กล้องนอกห้อง · คนเดินหลุดเฟรม
  for (const c of p.cams) {
    for (const l of p.lights) if (inView(c, p.video, l, -2) && dist(c, l) > 0.6) out.push({ id: `seel-${c.id}-${l.id}`, level: "warn", target: l.id, title: tr(`${name(c)} เห็นขาตั้ง "${l.name}"`, `${name(c)} sees the "${l.name}" stand`), desc: tr("เลื่อนไฟออกนอกกรวยมุมกล้อง หรือเปลี่ยนมุม/เลนส์", "Move the light out of the camera cone, or change the angle/lens") });
    for (const o of p.cams) if (o !== c && inView(c, p.video, o, -2)) out.push({ id: `seec-${c.id}-${o.id}`, level: "warn", target: o.id, title: tr(`${name(c)} เห็น${name(o)}`, `${name(c)} sees ${name(o)}`), desc: tr("ถ่ายพร้อมกันไม่ได้ · แยกถ่ายทีละเทค หรือย้ายกล้อง", "Can't roll both at once — shoot separate takes or move a camera") });
    if (!insideRoom(p, c)) out.push({ id: `out-${c.id}`, level: "bad", target: c.id, title: tr(`${name(c)} อยู่นอกห้อง`, `${name(c)} is outside the room`), desc: tr("ถอยกล้องทะลุผนังไม่ได้ในสถานที่จริง · ใช้เลนส์กว้างขึ้นแทน", "You can't back through a real wall — use a wider lens instead") });
  }
  const n = opts?.samples ?? 12;
  const movers = p.tracks.filter((x) => p.actors.some((a) => a.id === x.id)).map((x) => x.id);
  if (movers.length) {
    for (const c0 of p.cams) {
      for (const aid of movers) {
        const a0 = p.actors.find((a) => a.id === aid)!;
        let was = false, left: number | null = null;
        for (let i = 0; i <= n; i++) {
          const t = (p.duration * i) / n, pl = planAt(p, t), c = pl.cams.find((x) => x.id === c0.id)!, a = pl.actors.find((x) => x.id === aid)!;
          const vis = inView(c, p.video, a);
          if (vis) was = true; else if (was && left == null) left = t;
        }
        if (left != null && (c0.follow === aid || c0.focus === aid)) out.push({ id: `exit-${c0.id}-${aid}`, level: "warn", target: c0.id, title: tr(`${a0.name}เดินหลุดเฟรม${name(c0)}`, `${a0.name} walks out of ${name(c0)}`), desc: tr(`ราว ${left.toFixed(1)} วิ · ตั้งกล้องให้แพนตาม หรือใช้เลนส์กว้างขึ้น`, `Around ${left.toFixed(1)} s — make the camera follow, or go wider`) });
      }
    }
  }
  // สีไฟปนกัน
  const ks = p.lights.filter((l) => l.power > 5).map((l) => l.k);
  if (TODS[p.tod].sunLux > 0 && p.openings.some((o) => o.kind === "window")) ks.push(TODS[p.tod].k);
  if (ks.length >= 2 && Math.max(...ks) - Math.min(...ks) >= 1500) out.push({ id: "mixk", level: "tip", title: tr("สีไฟปนกัน", "Mixed colour temperatures"), desc: tr(`มีทั้ง ${Math.min(...ks)}K และ ${Math.max(...ks)}K · ตั้งใจให้ส้ม/ฟ้าก็ได้ ถ้าไม่ตั้งใจให้ปรับไฟให้ใกล้กัน หรือใส่เจลสี`, `${Math.min(...ks)}K and ${Math.max(...ks)}K together — fine if intended; otherwise match them or gel`) });
  // แสงกล้องแต่ละตัว
  for (const c of p.cams) {
    const e = exposure(p, c);
    if (e.tone === "bad") out.push({ id: `exp-${c.id}`, level: "warn", target: c.id, title: tr(`${name(c)}: ${e.label}`, `${name(c)}: ${e.label}`), desc: tr(`ลองใส่ ND ${suggestNd(p, c)} หรือปรับ ISO/ไฟ`, `Try ND ${suggestNd(p, c)} or adjust ISO/lights`) });
  }
  const rank = { bad: 0, warn: 1, tip: 2 } as const;
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

// ─────────────────────────── ช็อตลิสต์
export function shotRow(p: FilmPlan, s: FilmShot, i: number) {
  const pl = planAt(p, s.t), c = pl.cams.find((x) => x.id === s.cam);
  const r = c ? shotSize(pl, c) : null;
  const tk = p.tracks.find((x) => x.id === s.cam);
  const moving = !!tk && tk.keys.length >= 2;
  const move = c?.follow ? tr("แพนตาม", "Follow pan") : moving ? (c?.rig === "dolly" || c?.rig === "slider" ? tr("เคลื่อนบนราง", "Track move") : tr("เคลื่อนกล้อง", "Camera move")) : tr("นิ่ง", "Static");
  return {
    no: i + 1, name: s.name || `${tr("ช็อต", "Shot")} ${i + 1}`, cam: c?.name ?? "?", t: s.t,
    size: r ? SHOT_SIZES[r.size]() : "", lens: c ? `${Math.round(c.lens)}mm` : "", rig: c ? RIGS[c.rig]() : "", move,
    who: r ? r.inFrame.map((a) => a.name).join(", ") : "", subject: r?.subject?.name ?? "", note: s.note,
  };
}
export const newShot = (cam: string, t: number): FilmShot => ({ id: newId(), cam, t: Math.round(t * 10) / 10, name: "", note: "" });

/** จุดกึ่งกลาง + ขอบเขตของฉาก (ไว้ตั้งกรอบผัง) */
export function planBounds(p: FilmPlan): { x0: number; y0: number; x1: number; y1: number } {
  const pts: Pt[] = [...p.walls.flatMap((w) => [w.a, w.b]), ...p.actors, ...p.cams, ...p.lights, ...p.props];
  if (p.trace) pts.push({ x: p.trace.x, y: p.trace.y }, { x: p.trace.x + p.trace.w, y: p.trace.y + p.trace.w * 0.7 });
  if (!pts.length) return { x0: 0, y0: 0, x1: 6, y1: 4.5 };
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  return { x0: Math.min(...xs) - 0.8, y0: Math.min(...ys) - 0.8, x1: Math.max(...xs) + 0.8, y1: Math.max(...ys) + 0.8 };
}
/** จุดบนผนังของประตู/หน้าต่าง */
export function openingSpan(p: FilmPlan, o: FilmOpening): { a: Pt; b: Pt; c: Pt; ang: number } | null {
  const w = p.walls.find((x) => x.id === o.wall); if (!w) return null;
  const L = dist(w.a, w.b), ux = (w.b.x - w.a.x) / L, uy = (w.b.y - w.a.y) / L;
  const c = { x: w.a.x + (w.b.x - w.a.x) * o.t, y: w.a.y + (w.b.y - w.a.y) * o.t };
  return { a: { x: c.x - ux * o.w / 2, y: c.y - uy * o.w / 2 }, b: { x: c.x + ux * o.w / 2, y: c.y + uy * o.w / 2 }, c, ang: deg(Math.atan2(uy, ux)) };
}
/** ผนังที่ใกล้จุดที่สุด (ไว้วางประตู/หน้าต่าง) */
export function nearestWall(p: FilmPlan, q: Pt): { wall: FilmWall; t: number; d: number } | null {
  let best: { wall: FilmWall; t: number; d: number } | null = null;
  for (const w of p.walls) {
    const ex = w.b.x - w.a.x, ey = w.b.y - w.a.y, L2 = ex * ex + ey * ey;
    const t = clamp(((q.x - w.a.x) * ex + (q.y - w.a.y) * ey) / L2, 0, 1);
    const d = Math.hypot(w.a.x + ex * t - q.x, w.a.y + ey * t - q.y);
    if (!best || d < best.d) best = { wall: w, t, d };
  }
  return best;
}
export const snap = (v: number, step = 0.1) => Math.round(v / step) * step;
