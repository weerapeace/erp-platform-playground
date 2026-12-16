/**
 * 🎬 สตูดิโอจำลอง — กติกาแสงกลาง (ไม่มี React · ใช้ได้ทั้งหน้าเว็บ ทดสอบ และ API ตอนบันทึกชุดไฟ)
 *   ตัววาด = components/lesson-anim/studio-lab.tsx (สตูดิโอเต็ม) · studio.tsx (ฉากสอนไฟดวงเดียว ใช้สีแสงจากไฟล์นี้)
 *
 * หลักฟิสิกส์ที่ใช้ (ประมาณให้เห็นความต่างชัด ไม่ใช่เรนเดอร์จริง):
 *   - แสงลดตามระยะยกกำลังสอง (inverse-square): ถอยไฟ 2 เท่า แสงเหลือ 1/4
 *   - ความนุ่ม = ขนาดแหล่งแสง ÷ ระยะ (ขนาดที่ "เห็น" จากตัวแบบ) — ใหญ่/ใกล้ = นุ่ม · เล็ก/ไกล = แข็ง
 *   - แสงนุ่ม "ห่อ" ตัวแบบมากกว่า (wrap) → เส้นแบ่งแสงเงาไล่เนียน · แสงแข็ง = ตัดคม
 *   - สีแสงตามเคลวิน + ไวต์บาลานซ์กล้อง (ไฟสองสีในฉากเดียว → สองฝั่งสีต่างกัน)
 *   - Flag บังเฉพาะเส้นทางแสงที่ผ่านแผ่นจริง (คิดจากผังบน) · รีเฟล็กสะท้อนแสงของไฟทุกดวงกลับ · V-flat ดำดูดแสงสะท้อนในห้อง
 *   - ฉากหลังได้แสงตามระยะไฟ→ฉาก + มุมลำแสง (grid/snoot ลำแคบ แทบไม่หกโดนฉาก)
 *   - เงาสะท้อนบนของเงา (กระเป๋าหนังเงา) = รูปทรงของตัวปรับแสง · แววตา (catchlight) ก็เช่นกัน
 * คู่มือ docs/studio-sim.md
 * โหมด English (2026-11-30): ข้อความโชว์ผู้ใช้ = tr("ไทย","English") · ป้ายในตารางเป็น getter (อ่านตอนใช้ ไม่ใช่ตอนโหลดไฟล์ — ภาษาตั้งหลังเปิดหน้า)
 */
import { tr } from "@/lib/lang";

export type LightType = "cob" | "panel" | "tube" | "flash" | "window";
export type ModifierKey = "bare" | "softbox" | "strip" | "octa" | "umbrella" | "dish" | "grid" | "snoot" | "barn" | "diff" | "window";
export type ControlKind = "refl-white" | "refl-silver" | "refl-gold" | "vflat" | "flag" | "scrim";
export type SkyKind = "clear" | "thin" | "overcast" | "shade";
export type SubjectKind = "bag" | "face" | "half" | "full";
export type BagShape = "tote" | "cross" | "round";
export type BagMaterial = "gloss" | "matte" | "fabric";
/** ฉากหลัง (เจ้าของเลือก 2026-11-30: เอาอิฐ/ไม้/ปูนออก · เพิ่มสีเอง "custom" ใช้สีจาก bgColor) */
export type Backdrop = "white" | "gray" | "black" | "blue" | "grad" | "custom";

/** ไฟหนึ่งดวง · a = มุมรอบตัวแบบ (0 = ข้างกล้อง · + = ขวาของภาพ · ±180 = หลังตัวแบบ) · d = ระยะ (ม.) · h = มุมสูง (องศา, + = สูงกว่าตัวแบบ)
 *  tilt = เอียงหัวไฟขึ้น/ลงจากจุดเล็งตัวแบบ (องศา · + = เงยขึ้น) → ตัวแบบไปอยู่ขอบลำแสง (feathering) แสงอ่อนลง/นุ่มขึ้น ฉากหลังได้แสงต่างไป */
export type StudioLight = { id: string; kind: "light"; type: LightType; mod: ModifierKey; a: number; d: number; h: number; power: number; k: number; tilt: number;
  /** ไฟ RGB: มีค่า = ใช้สีนี้ (#rrggbb) แทนเคลวิน */
  color?: string;
  /** ส่องที่: ไม่มี = ตัวแบบ · "bg" = ฉากหลังอย่างเดียว (ไฟส่องฉาก) */
  aim?: "bg";
};
const HEX = /^#[0-9a-f]{6}$/i;
export const hexRgb = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
/** สีของไฟ: RGB ถ้าตั้งไว้ · ไม่งั้นตามเคลวิน */
export const lightRgb = (l: { k: number; color?: string }): [number, number, number] => (l.color && HEX.test(l.color) ? hexRgb(l.color) : kelvinRgb(l.k));
/** สีไฟ RGB สำเร็จรูป */
export const RGB_PRESETS = ["#ff2f92", "#ef4444", "#f97316", "#facc15", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6"];
/** ตัวคุมแสง (รีเฟล็ก / V-flat / Flag) · วางด้วย a, d แบบเดียวกับไฟ */
export type StudioControl = { id: string; kind: ControlKind; a: number; d: number };
export type StudioItem = StudioLight | StudioControl;

export type StudioSetup = {
  subject: SubjectKind;
  /** model = โมเดลจากคลังโมเดล 3D กลางแทนกระเป๋าที่วาด (ref ไฟล์ · ชื่อ · สูงจริง ซม.) — จอ 3D ใช้โมเดลจริง · จอ 2D ยังวาดเป็นกระเป๋า */
  bag: { shape: BagShape; material: BagMaterial; color: string; model?: { ref: string; name: string; h: number } | null };
  skin: "light" | "tan" | "deep";
  backdrop: Backdrop;
  bgDist: number;        // ระยะตัวแบบ → ฉากหลัง (ม.)
  lens: number;          // ทางยาวโฟกัส (มม.)
  camA: number;          // ตำแหน่งกล้องรอบตัวแบบ (องศา) · 0 = ตรงหน้า
  camH: number;          // มุมกล้องสูง/ต่ำ (องศา)
  wb: "auto" | number;   // ไวต์บาลานซ์กล้อง
  /** สีฉากหลังเมื่อ backdrop = "custom" (#rrggbb) */
  bgColor: string;
  ambient: number;       // แสงในห้อง 0-1 (ปิดไฟห้อง = 0)
  /** กลางแจ้ง (เจ้าของเลือก 2026-11-29): มีแดด + แสงฟ้า แทนฉากหลังและไฟห้อง */
  location: "studio" | "outdoor";
  sun: { time: number; az: number; sky: SkyKind };   // เวลา 6-18 น. · ทิศแดด (มุมรอบตัวแบบแบบเดียวกับไฟ) · สภาพฟ้า
  /** ท่าตัวแบบ (เจ้าของเลือก 2026-11-29): turn = หันตัวในฉาก (องศา · 0 = หันหน้าทิศ 0 ของผัง · + = หันไปทางขวาของผัง) · head = หันหน้า · nod = เงย(+)/ก้ม(−) */
  pose: { turn: number; head: number; nod: number };
  /** ค่ากล้อง: auto = กล้องวัดแสงให้ · manual = ตั้งรูรับแสง/ชัตเตอร์/ISO เอง (ภาพสว่าง-มืดตามจริง) */
  cam: { mode: "auto" | "manual"; f: number; shutter: number; iso: number };
  /** ภาพนิ่ง / วิดีโอ — วิดีโอใช้แฟลชไม่ได้ · ชัตเตอร์ล็อก 1/50 (กฎ 180° ที่ 25fps) */
  media: "photo" | "video";
  /** กรอบภาพ (เจ้าของเลือก 2026-12-16): 4:3 = เต็มจอ · 9:16/4:5/1:1/16:9 = กรอบตามแพลตฟอร์ม (มืดนอกกรอบ) */
  frame?: FrameRatio;
  /** เซนเซอร์: ff = ฟูลเฟรม · aps = APS-C · phone = มือถือ — เลนส์เป็นค่าเทียบฟูลเฟรมเสมอ (กรอบภาพเท่าเดิม ต่างที่ความเบลอ) */
  sensor?: SensorKind;
  /** โฟกัสที่ไหน: subject = ตัวแบบ (ค่าเริ่ม) · bg = ฉากหลัง (ตัวแบบเบลอแทน) */
  focus?: "subject" | "bg";
  /** null/ไม่มี = ล็อกขนาดตัวแบบ (เปลี่ยนเลนส์แล้วกล้องเดินเข้า-ออกเอง) · ตัวเลข = ล็อกระยะกล้อง (ม.) เปลี่ยนเลนส์แล้วตัวแบบใหญ่/เล็กลง */
  camDist?: number | null;
  /** ช็อตลิสต์ (เจ้าของเลือก 2026-12-16 ข้อ 2): มุมกล้องที่เก็บไว้ · กดใช้ = ย้ายกล้องกลับไปมุมนั้น */
  shots?: StudioShot[];
  /** คนเพิ่ม + พร็อพ (ข้อ 3) — โชว์ในผังบนและจอ 3D · ยังไม่เข้าการคำนวณแสง */
  extras?: StudioExtra[];
  items: StudioItem[];
};

export type StudioShot = { id: string; name: string; camA: number; camH: number; lens: number; camDist: number | null; frame: FrameRatio; focus: "subject" | "bg"; note: string };
export type ExtraKind = "person" | "table" | "sofa" | "chair" | "stand" | "model";
export type StudioExtra = { id: string; kind: ExtraKind; name: string; a: number; d: number; turn: number; model?: { ref: string; name: string; h: number } | null };
export const MAX_SHOTS = 12;
export const MAX_EXTRAS = 6;
export const EXTRA_KINDS: Record<ExtraKind, { label: string; w: number; dep: number; h: number }> = {
  person: { get label() { return tr("คน", "Person"); }, w: 0.45, dep: 0.3, h: 1.68 },
  table: { get label() { return tr("โต๊ะ", "Table"); }, w: 1.2, dep: 0.7, h: 0.75 },
  sofa: { get label() { return tr("โซฟา", "Sofa"); }, w: 1.8, dep: 0.85, h: 0.85 },
  chair: { get label() { return tr("เก้าอี้", "Chair"); }, w: 0.5, dep: 0.5, h: 0.9 },
  stand: { get label() { return tr("แท่นวางสินค้า", "Display stand"); }, w: 0.5, dep: 0.5, h: 0.6 },
  model: { get label() { return tr("โมเดลจากคลัง 3D", "3D library model"); }, w: 0.6, dep: 0.6, h: 1 },
};
/** ตัวอักษรกล้องของช็อต: A, B, C … */
export const shotLetter = (i: number) => String.fromCharCode(65 + (i % 26));
/** เก็บมุมกล้องตอนนี้เป็นช็อตใหม่ */
export function captureShot(s: StudioSetup, name: string): StudioShot {
  return { id: newId(), name: name.slice(0, 80), camA: s.camA, camH: s.camH, lens: s.lens, camDist: s.camDist ?? null, frame: s.frame ?? "4:3", focus: s.focus ?? "subject", note: "" };
}
/** ใช้มุมกล้องของช็อต (ค่าอื่นของฉากไม่เปลี่ยน) */
export const applyShot = (s: StudioSetup, sh: StudioShot): StudioSetup => ({ ...s, camA: sh.camA, camH: sh.camH, lens: sh.lens, camDist: sh.camDist, frame: sh.frame, focus: sh.focus });
/** ขนาดภาพของช็อต (บอกเองจากกรอบ) + ใครอยู่ในเฟรม */
export function shotInfo(s: StudioSetup, sh: StudioShot): { size: string; sizeEn: string; inFrame: string[] } {
  const v = applyShot(s, sh);
  const H = frameHeight(v) / subjectScale(v);   // กรอบสูงจริงกี่เมตร ณ ตัวแบบ
  let size: [string, string];
  if (v.subject === "bag") {
    const k = H / bagHeight(v);
    size = k < 1.4 ? ["ดีเทล", "Detail"] : k < 3.2 ? ["เต็มชิ้น", "Product"] : ["ภาพกว้าง", "Wide"];
  } else {
    size = H < 0.3 ? ["ใกล้มาก", "Extreme close-up"] : H < 0.6 ? ["ภาพใกล้", "Close-up"] : H < 1.2 ? ["ครึ่งตัว", "Medium"] : H < 2.4 ? ["เต็มตัว", "Full"] : ["ภาพกว้าง", "Wide"];
  }
  const u = subjectDistance(v);
  const [cx, cz] = planXZ(v.camA, u);
  const half = Math.atan((16 * frameRect(v.frame).w) / v.lens);   // ครึ่งมุมรับภาพแนวนอน (เซนเซอร์ 32×24)
  const ang = (x: number, z: number) => Math.atan2(x - cx, z - cz);
  const a0 = ang(0, 0);
  const inFrame = [v.subject === "bag" ? (v.bag.model?.name || tr("สินค้า", "Product")) : tr("ตัวแบบ", "Subject")];
  for (const e of v.extras ?? []) {
    const [x, z] = planXZ(e.a, e.d);
    let d = ang(x, z) - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    const toward = (x - cx) * -cx + (z - cz) * -cz > 0;   // อยู่หน้ากล้อง
    if (toward && Math.abs(d) <= half + Math.atan(EXTRA_KINDS[e.kind].w / 2 / Math.max(0.3, Math.hypot(x - cx, z - cz)))) inFrame.push(e.name || EXTRA_KINDS[e.kind].label);
  }
  return { size: size[0], sizeEn: size[1], inFrame };
}

export type FrameRatio = "4:3" | "9:16" | "4:5" | "1:1" | "16:9";
export const FRAMES: { key: FrameRatio; w: number; h: number; get label(): string }[] = [
  { key: "4:3", w: 4, h: 3, get label() { return tr("เต็มจอ", "Full"); } },
  { key: "9:16", w: 9, h: 16, get label() { return tr("9:16 รีล/สตอรี่", "9:16 Reels/Story"); } },
  { key: "4:5", w: 4, h: 5, get label() { return tr("4:5 ฟีด", "4:5 Feed"); } },
  { key: "1:1", w: 1, h: 1, get label() { return "1:1"; } },
  { key: "16:9", w: 16, h: 9, get label() { return tr("16:9 วิดีโอ", "16:9 Video"); } },
];
/** กรอบภาพในจอกล้อง 4:3 (สัดส่วนของกว้าง/สูงจอ 0-1) */
export function frameRect(r: FrameRatio | undefined): { x: number; y: number; w: number; h: number } {
  const f = FRAMES.find((x) => x.key === r) ?? FRAMES[0];
  const ar = f.w / f.h, box = 4 / 3;
  const w = ar >= box ? 1 : ar / box, h = ar >= box ? box / ar : 1;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
export type SensorKind = "ff" | "aps" | "phone";
/** ตัวคูณเซนเซอร์ (crop) · มือถือ = กล้องหลักรุ่นทั่วไปประมาณ 4 เท่า (รูรับแสงคงที่ f/1.8) */
export const SENSORS: Record<SensorKind, { crop: number; label: string; note: string }> = {
  ff: { crop: 1, get label() { return "Full frame"; }, get note() { return tr("เซนเซอร์ใหญ่ หลังเบลอง่ายที่สุด", "Big sensor — easiest background blur"); } },
  aps: { crop: 1.5, get label() { return "APS-C"; }, get note() { return tr("กล้องมิเรอร์เลสทั่วไป เบลอน้อยกว่าฟูลเฟรมนิดหน่อย", "Typical mirrorless — a little less blur than full frame"); } },
  phone: { crop: 4, get label() { return tr("มือถือ", "Phone"); }, get note() { return tr("เซนเซอร์เล็ก รูรับแสงคงที่ f/1.8 — หลังแทบไม่เบลอ (โหมดพอร์ตเทรตใช้ซอฟต์แวร์เบลอแทน)", "Small sensor, fixed f/1.8 — background barely blurs (portrait mode fakes it in software)"); } },
};
export const PHONE_F = 1.8;
export const sensorOf = (s: Pick<StudioSetup, "sensor">) => SENSORS[s.sensor ?? "ff"];

export const F_LIST = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22] as const;
export const SHUTTER_LIST = [15, 30, 60, 125, 250, 500, 1000, 2000] as const;   // ตัวหาร (1/x วินาที)
export const ISO_LIST = [100, 200, 400, 800, 1600, 3200, 6400] as const;
export const VIDEO_SHUTTER = 50;
/** ท่าสำเร็จ (เทียบกับทิศกล้อง) */
export const POSES: { key: string; label: string; turn: number; head: number; nod: number; note: string }[] = [
  { key: "front", get label() { return tr("ตรง", "Straight"); }, turn: 0, head: 0, nod: 0, get note() { return tr("หันตรงกล้อง", "Facing the camera"); } },
  { key: "q34", get label() { return tr("เฉียง 3/4", "3/4 turn"); }, turn: 35, head: -12, nod: 0, get note() { return tr("หันตัวเฉียง หน้ากลับมาหากล้องนิดหน่อย — ท่าถ่ายบุคคลยอดนิยม", "Body turned, face turned slightly back to camera — the most popular portrait pose"); } },
  { key: "profile", get label() { return tr("ด้านข้าง", "Profile"); }, turn: 90, head: 0, nod: 0, get note() { return tr("เห็นหน้าครึ่งเดียว (profile)", "Only half the face is visible (profile)"); } },
  { key: "chin", get label() { return tr("เชิดคาง", "Chin up"); }, turn: 15, head: 0, nod: 10, get note() { return tr("เงยหน้านิด ๆ ไฟสูงเข้าตาง่ายขึ้น", "Face tilted up a little — a high light reaches the eyes more easily"); } },
];

// ───────── ตารางอุปกรณ์ ─────────

/** output = ความแรงเทียบ COB 100% ไฟเปล่า ที่ 1 ม. */
export const LIGHT_TYPES: Record<LightType, { label: string; output: number; k: number; note: string; gear: string }> = {
  cob: { get label() { return tr("ไฟ COB", "COB light"); }, output: 1, k: 5600, get note() { return tr("ไฟ LED ดวงเดียวแรง ๆ ใส่ตัวปรับแสงได้ทุกแบบ — ไฟหลักยอดนิยม", "A single powerful LED that takes any modifier — the most popular key light"); }, get gear() { return tr("ไฟ COB (หัว Bowens)", "COB light (Bowens mount)"); } },
  panel: { get label() { return tr("LED panel", "LED panel"); }, output: 0.45, k: 5600, get note() { return tr("แผงไฟแบน แสงกึ่งนุ่มในตัว ไม่ค่อยแรง เหมาะเป็นไฟเสริม", "Flat panel with built-in semi-soft light, not very strong — good as a fill"); }, get gear() { return tr("ไฟ LED panel", "LED panel light"); } },
  tube: { get label() { return tr("ไฟแท่ง (Tube)", "Tube light"); }, output: 0.25, k: 5600, get note() { return tr("ไฟแท่งยาว ใช้ทำแสงขอบ/แถบสะท้อนยาวบนสินค้าเงา หรือเป็นไฟในเฟรม", "Long tube for rim light, long reflections on glossy products, or as a light in frame"); }, get gear() { return tr("ไฟแท่ง LED tube", "LED tube light"); } },
  flash: { get label() { return tr("แฟลชสตูดิโอ", "Studio flash"); }, output: 2.5, k: 5500, get note() { return tr("แรงมากแต่วาบเดียว หยุดการเคลื่อนไหวได้ — ดูผลจริงต้องกดถ่าย (ไฟนำทางช่วยเล็ง)", "Very strong but only a burst, freezes motion — you see the result only after the shot (modeling light helps aim)"); }, get gear() { return tr("แฟลชสตูดิโอ + ทริกเกอร์", "Studio flash + trigger"); } },
  window: { get label() { return tr("แสงหน้าต่าง", "Window light"); }, output: 1.3, k: 5600, get note() { return tr("แสงธรรมชาติจากหน้าต่าง ใหญ่และนุ่ม แต่ความแรง/สีเปลี่ยนตามเวลาและอากาศ", "Natural light from a window, big and soft, but strength/color change with time and weather"); }, get gear() { return tr("หน้าต่าง (+ ผ้าม่านขาวถ้าแดดแรง)", "Window (+ white curtain if the sun is strong)"); } },
};

/** size = ขนาดหน้าแสง (ม.) · eff = แสงที่เหลือหลังผ่านตัวปรับแสง · spread = ครึ่งมุมลำแสง (องศา) · shape = ทรงจุดสะท้อน/แววตา */
export const MODIFIERS: Record<ModifierKey, { label: string; size: number; eff: number; spread: number; shape: "dot" | "rect" | "strip" | "round" | "ring" | "window"; note: string }> = {
  bare: { get label() { return tr("ไฟเปล่า", "Bare"); }, size: 0.1, eff: 1, spread: 60, shape: "dot", get note() { return tr("แสงแข็งสุด เงาคม จุดสะท้อนเล็กจ้า", "Hardest light, crisp shadows, tiny bright highlight"); } },
  softbox: { get label() { return tr("Softbox 60×90", "Softbox 60×90"); }, size: 0.8, eff: 0.5, spread: 50, shape: "rect", get note() { return tr("กล่องผ้า แสงนุ่ม คุมทิศได้ดี แววตาเป็นสี่เหลี่ยม", "Fabric box, soft light with good control, rectangular catchlight"); } },
  strip: { get label() { return tr("Strip box 30×120", "Strip box 30×120"); }, size: 0.6, eff: 0.45, spread: 45, shape: "strip", get note() { return tr("ซอฟต์บ็อกซ์ยาวแคบ — ทำแสงขอบ (rim) และแถบสะท้อนยาวบนของเงา", "Long narrow softbox — for rim light and long reflections on glossy items"); } },
  octa: { get label() { return tr("Octa 120", "Octa 120"); }, size: 1.2, eff: 0.45, spread: 55, shape: "round", get note() { return tr("ซอฟต์บ็อกซ์แปดเหลี่ยมใหญ่ นุ่มมาก แววตากลมเป็นธรรมชาติ — ถ่ายคนยอดนิยม", "Large octagonal softbox, very soft, natural round catchlight — a portrait favorite"); } },
  umbrella: { get label() { return tr("ร่มทะลุ", "Shoot-through umbrella"); }, size: 1, eff: 0.55, spread: 75, shape: "round", get note() { return tr("ราคาถูก นุ่ม แต่แสงกระจายทั่วห้อง คุมยาก", "Cheap and soft, but light spills everywhere — hard to control"); } },
  dish: { get label() { return tr("Beauty dish", "Beauty dish"); }, size: 0.55, eff: 0.7, spread: 40, shape: "ring", get note() { return tr("จานสะท้อน แสงกึ่งแข็ง คมชัดแต่ไม่กระด้าง — งานบิวตี้/แฟชั่น", "Reflector dish, semi-hard light, crisp but not harsh — beauty/fashion work"); } },
  grid: { get label() { return tr("Softbox + Grid", "Softbox + Grid"); }, size: 0.7, eff: 0.4, spread: 22, shape: "rect", get note() { return tr("ตาข่ายหน้าซอฟต์บ็อกซ์ แสงยังนุ่มแต่ลำแคบ ไม่หกโดนฉากหลัง", "Grid on a softbox: still soft but a narrow beam that doesn't spill onto the background"); } },
  snoot: { get label() { return tr("Snoot", "Snoot"); }, size: 0.05, eff: 0.3, spread: 8, shape: "dot", get note() { return tr("กรวยบีบลำแสงเป็นวงเล็ก ส่องเฉพาะจุด", "A cone that squeezes the beam into a small spot"); } },
  barn: { get label() { return tr("Barn doors", "Barn doors"); }, size: 0.15, eff: 0.9, spread: 30, shape: "dot", get note() { return tr("บานพับ 4 ด้าน ตัดขอบลำแสงไม่ให้โดนที่ไม่ต้องการ", "Four flaps that cut the beam edges off where you don't want light"); } },
  diff: { get label() { return tr("ผ้า Diffuser 1.5 ม.", "Diffuser 1.5 m"); }, size: 1.5, eff: 0.4, spread: 70, shape: "rect", get note() { return tr("ผ้าขาวขึงหน้าไฟ ทำแหล่งแสงใหญ่มาก — ไล่แสงเนียนบนสินค้าเงา", "White fabric stretched in front of the light makes a huge source — smooth gradients on glossy products"); } },
  window: { get label() { return tr("บานหน้าต่าง", "Window frame"); }, size: 1.6, eff: 1, spread: 80, shape: "window", get note() { return tr("หน้าต่างคือซอฟต์บ็อกซ์ธรรมชาติ แววตาเห็นเป็นกรอบหน้าต่าง", "A window is a natural softbox; the catchlight shows the window frame"); } },
};

export const CONTROLS: Record<ControlKind, { label: string; albedo: number; k: number | null; note: string; gear: string }> = {
  "refl-white": { get label() { return tr("รีเฟล็กขาว", "White reflector"); }, albedo: 0.28, k: null, get note() { return tr("สะท้อนแสงนุ่ม ๆ กลับเข้าด้านเงา เปิดเงาให้อ่อนลงแบบธรรมชาติ", "Bounces soft light back into the shadow side, opening shadows naturally"); }, get gear() { return tr("รีเฟล็กขาว (หรือโฟมบอร์ดขาว)", "White reflector (or white foam board)"); } },
  "refl-silver": { get label() { return tr("รีเฟล็กเงิน", "Silver reflector"); }, albedo: 0.45, k: null, get note() { return tr("สะท้อนแรงและคมกว่าขาว เพิ่มประกาย", "Stronger and crisper than white, adds sparkle"); }, get gear() { return tr("รีเฟล็กเงิน", "Silver reflector"); } },
  "refl-gold": { get label() { return tr("รีเฟล็กทอง", "Gold reflector"); }, albedo: 0.4, k: 3000, get note() { return tr("สะท้อนแสงอุ่นออกทอง ผิวดูสุขภาพดี — ใช้น้อย ๆ", "Warm golden bounce, skin looks healthy — use sparingly"); }, get gear() { return tr("รีเฟล็กทอง", "Gold reflector"); } },
  vflat: { get label() { return tr("V-flat ดำ", "Black V-flat"); }, albedo: -0.1, k: null, get note() { return tr("แผ่นดำ (negative fill) ดูดแสงสะท้อนในห้อง ด้านเงาเข้มขึ้น ภาพมีมิติ", "Black board (negative fill) absorbs room bounce, deeper shadows, more depth"); }, get gear() { return tr("V-flat ดำ (โฟมบอร์ดดำพับ)", "Black V-flat (folded black foam board)"); } },
  flag: { get label() { return tr("Flag", "Flag"); }, albedo: 0, k: null, get note() { return tr("แผ่นทึบบังแสงเฉพาะทาง — กันแสงหกโดนฉากหลัง/เลนส์", "An opaque board that blocks light on one path — stops spill on the background/lens"); }, get gear() { return tr("Flag ผ้าดำ + ขาตั้ง C-stand", "Black flag + C-stand"); } },
  scrim: { get label() { return tr("สกริม (ผ้ากรองแสง)", "Scrim"); }, albedo: 0, k: null, get note() { return tr("ผ้าขาวบางขึงระหว่างแสงกับตัวแบบ — แดดจัดกลายเป็นแสงนุ่ม เงาจาง (มืดลง ~1.5 สต็อป)", "Thin white fabric between the light and subject — harsh sun becomes soft, shadows fade (about 1.5 stops darker)"); }, get gear() { return tr("สกริม/ผ้ากรองแสง 1.8×1.8 ม. + ขาตั้ง", "Scrim 1.8×1.8 m + stand"); } },
};

/** สภาพฟ้า: direct = แดดตรง (เทียบ COB) · soft = ความนุ่มของแดด · sky = แสงจากฟ้า (นุ่มมาก) · k = สีแสงฟ้า */
export const SKIES: Record<SkyKind, { label: string; direct: number; soft: number; sky: number; k: number; note: string }> = {
  clear: { get label() { return tr("แดดจัด", "Clear sun"); }, direct: 4, soft: 0.03, sky: 0.45, k: 7500, get note() { return tr("ดวงอาทิตย์ = แหล่งแสงเล็กมาก (อยู่ไกล) เงาคมเข้ม", "The sun is a tiny (far away) source — crisp, dark shadows"); } },
  thin: { get label() { return tr("เมฆบาง", "Thin clouds"); }, direct: 2, soft: 0.45, sky: 0.6, k: 7000, get note() { return tr("เมฆเป็นผ้ากรองธรรมชาติ แดดนุ่มลง เงายังเห็นทิศ", "Clouds act as a natural diffuser; softer sun, shadows still show direction"); } },
  overcast: { get label() { return tr("ครึ้มฟ้า", "Overcast"); }, direct: 0, soft: 1, sky: 1.3, k: 6500, get note() { return tr("ทั้งฟ้าเป็นซอฟต์บ็อกซ์ยักษ์ แสงนุ่มทั่ว ภาพแบน สีออกฟ้า", "The whole sky is a giant softbox — soft everywhere, flat, a bit blue"); } },
  shade: { get label() { return tr("ใต้ร่มไม้", "Open shade"); }, direct: 0, soft: 1, sky: 0.7, k: 7000, get note() { return tr("แสงมาจากฝั่งฟ้าเปิด นุ่ม สีออกฟ้า", "Light comes from the open sky side — soft and a bit blue"); } },
};
export const SUN_ID = "__sun";
/** มุมสูงดวงอาทิตย์ตามเวลา (ประเทศไทย เที่ยงสูง ~78°) */
export const sunElevation = (time: number) => Math.max(2, 78 * Math.sin((Math.PI * (time - 6)) / 12));
/** สีแดดตามมุมสูง: ใกล้ขอบฟ้า = ส้ม (golden hour) */
export const sunKelvin = (el: number) => (el < 8 ? 3000 : el < 18 ? 3800 : el < 30 ? 4800 : 5600);

/** rgb = สีเฉลี่ยของฉาก (ใช้คำนวณความสว่าง) · pattern = ลายที่วาด (ไม่มี = สีพื้น) · cyc = ฉากโค้งไร้รอยต่อพื้น-ผนัง (กระดาษ/ผ้า) */
export const BACKDROPS: Record<Backdrop, { label: string; rgb: [number, number, number]; pattern?: "grad" | "brick" | "wood" | "concrete"; cyc: boolean; gear: string }> = {
  white: { get label() { return tr("ฉากขาว", "White"); }, rgb: [242, 242, 240], cyc: true, get gear() { return tr("ฉากกระดาษขาว + ขาฉาก", "White paper backdrop + stand"); } },
  gray: { get label() { return tr("ฉากเทา", "Gray"); }, rgb: [128, 128, 126], cyc: true, get gear() { return tr("ฉากกระดาษเทา + ขาฉาก", "Gray paper backdrop + stand"); } },
  black: { get label() { return tr("ฉากดำ", "Black"); }, rgb: [22, 22, 22], cyc: true, get gear() { return tr("ฉากกระดาษ/ผ้าดำ + ขาฉาก", "Black paper/cloth backdrop + stand"); } },
  blue: { get label() { return tr("ฉากน้ำเงิน", "Blue"); }, rgb: [52, 88, 140], cyc: true, get gear() { return tr("ฉากกระดาษน้ำเงิน + ขาฉาก", "Blue paper backdrop + stand"); } },
  grad: { get label() { return tr("ไล่เทา", "Gray gradient"); }, rgb: [112, 112, 112], pattern: "grad", cyc: true, get gear() { return tr("ฉากผ้าไล่เฉด (หรือฉากเทา + ไฟส่องฉากเฉพาะกลาง)", "Painted gradient backdrop (or gray + a background light in the middle)"); } },
  custom: { get label() { return tr("สีเอง", "Custom color"); }, rgb: [128, 128, 126], cyc: true, get gear() { return tr("ฉากกระดาษ/ผ้าตามสีที่เลือก + ขาฉาก", "Paper/cloth backdrop in the chosen color + stand"); } },
};

/** ฉากหลังของชุดนี้ (สีเอง = ใช้ bgColor) */
export function backdropOf(s: Pick<StudioSetup, "backdrop" | "bgColor">) {
  const b = BACKDROPS[s.backdrop] ?? BACKDROPS.gray;
  return s.backdrop === "custom" ? { ...b, rgb: HEX.test(s.bgColor) ? hexRgb(s.bgColor) : b.rgb } : b;
}
/** สีฉากสำเร็จ (กดแล้วเป็น "สีเอง") */
export const BACKDROP_SWATCHES = ["#b9483a", "#e8c547", "#2f6b4f", "#d9c3a9", "#6b4f8a", "#1f3a5f"];

export const SUBJECTS: Record<SubjectKind, { label: string; person: boolean }> = {
  bag: { get label() { return tr("สินค้า (กระเป๋า)", "Product (bag)"); }, person: false },
  face: { get label() { return tr("คน · ใกล้ (หน้า)", "Person · close (face)"); }, person: true },
  half: { get label() { return tr("คน · ครึ่งตัว", "Person · half body"); }, person: true },
  full: { get label() { return tr("คน · เต็มตัว", "Person · full body"); }, person: true },
};
export const BAG_SHAPES: Record<BagShape, string> = { get tote() { return tr("ทรงโท้ท (หูหิ้ว)", "Tote (handles)"); }, get cross() { return tr("สะพายข้าง (ฝาพับ)", "Crossbody (flap)"); }, get round() { return tr("ทรงกลม", "Round"); } };
export const BAG_MATERIALS: Record<BagMaterial, { label: string; gloss: number }> = {
  gloss: { get label() { return tr("หนังเงา", "Glossy leather"); }, gloss: 1 }, matte: { get label() { return tr("หนังด้าน", "Matte leather"); }, gloss: 0.25 }, fabric: { get label() { return tr("ผ้า", "Fabric"); }, gloss: 0 },
};
export const BAG_COLORS = ["#1c1c1c", "#7a3b16", "#b5262b", "#e9e4da", "#2f4a6b"];
export const SKIN: Record<StudioSetup["skin"], [number, number, number]> = { light: [236, 196, 170], tan: [205, 152, 116], deep: [140, 94, 66] };

// ───────── ไฟแต่ละชนิดใส่ตัวปรับแสงอะไรได้ (ข้อ 1 · เจ้าของเลือก 2026-11-29) ─────────

/** ตัวปรับแสงที่ใส่ได้จริงต่อชนิดไฟ (ตัวแรก = ค่าเริ่มเมื่อเปลี่ยนชนิดแล้วตัวเดิมใส่ไม่ได้) */
export const ALLOWED_MODS: Record<LightType, ModifierKey[]> = {
  cob: ["softbox", "bare", "strip", "octa", "umbrella", "dish", "grid", "snoot", "barn", "diff"],
  flash: ["softbox", "bare", "strip", "octa", "umbrella", "dish", "grid", "snoot", "barn", "diff"],
  panel: ["bare", "softbox", "grid", "barn", "diff"],
  tube: ["bare", "grid", "diff"],
  window: ["window", "diff"],
};
/** เหตุผลที่ใส่ไม่ได้ (โชว์ตอนชี้/แตะตัวที่เป็นสีเทา) */
export const MOD_REASON: Record<LightType, string> = {
  get cob() { return tr("ไฟ COB ไม่มีบานหน้าต่าง", "A COB light has no window frame"); },
  get flash() { return tr("แฟลชไม่มีบานหน้าต่าง", "A flash has no window frame"); },
  get panel() { return tr("แผงไฟ LED ไม่มีเมาท์ Bowens — ใส่ได้แค่โดมผ้า ตาข่าย บานพับ หรือผ้ากรองข้างหน้า", "An LED panel has no Bowens mount — only a fabric dome, grid, barn doors or a diffuser in front"); },
  get tube() { return tr("ไฟแท่งไม่มีเมาท์ Bowens — ใส่ได้แค่ตาข่าย (grid) หรือผ้ากรองข้างหน้า", "A tube light has no Bowens mount — only a grid or a diffuser in front"); },
  get window() { return tr("หน้าต่างใส่ตัวปรับแสงไม่ได้ — ปรับได้แค่ผ้าม่าน/ผ้ากรองแสง", "A window can't take modifiers — only curtains / a diffuser"); },
};
export const canUseMod = (type: LightType, mod: ModifierKey) => ALLOWED_MODS[type].includes(mod);
export const fitMod = (type: LightType, mod: ModifierKey): ModifierKey => (canUseMod(type, mod) ? mod : ALLOWED_MODS[type][0]);

type ModSpec = (typeof MODIFIERS)[ModifierKey];
/** สเปกตัวปรับแสงที่ใช้จริง (บางชนิดไฟ "ไฟเปล่า" หน้าตาไม่เหมือนกัน เช่น ไฟแท่ง = แถบยาว · แผงไฟ = แผ่นสี่เหลี่ยม) */
export function modSpec(l: { type: LightType; mod: ModifierKey }): ModSpec {
  const mod = fitMod(l.type, l.mod);
  if (l.type === "window") return mod === "diff" ? { ...MODIFIERS.diff, label: tr("ผ้าม่านขาว/ผ้ากรอง", "White curtain / diffuser"), size: 1.6 } : MODIFIERS.window;
  if (l.type === "tube") {
    if (mod === "bare") return { ...MODIFIERS.bare, label: tr("ไฟแท่งเปล่า", "Bare tube"), size: 0.45, spread: 65, shape: "strip", note: tr("แท่งยาว 1.2 ม. — แสงยาวแคบ จุดสะท้อนเป็นเส้น", "A 1.2 m tube — long narrow light, line-shaped reflection") };
    if (mod === "grid") return { ...MODIFIERS.grid, label: tr("ไฟแท่ง + Grid", "Tube + grid"), size: 0.4, spread: 25, shape: "strip" };
  }
  if (l.type === "panel") {
    if (mod === "bare") return { ...MODIFIERS.bare, label: tr("แผงไฟเปล่า", "Bare panel"), size: 0.3, spread: 55, shape: "rect", note: tr("หน้าแผงกว้าง ~30 ซม. แสงกึ่งนุ่มในตัว", "Panel face ~30 cm, semi-soft light built in") };
    if (mod === "softbox") return { ...MODIFIERS.softbox, label: tr("โดมผ้า (Softbox แผง)", "Panel softbox dome"), size: 0.6 };
  }
  return MODIFIERS[mod];
}

/** ลำแสงอ่อนลงเมื่อห่างแกนกลาง: กลางลำ (35% ของมุมลำ) เต็ม → ขอบลำครึ่งหนึ่ง → นอกลำหายใน ~25° */
export function beamAt(off: number, spread: number): number {
  const o = Math.abs(off), core = spread * 0.35;
  if (o <= core) return 1;
  if (o <= spread) return 1 - 0.5 * ((o - core) / Math.max(1, spread - core));
  return Math.max(0, 0.5 * (1 - (o - spread) / 25));
}

// ───────── ค่าเริ่ม + ตรวจค่า ─────────

let seq = 0;
export const newId = () => `i${Date.now().toString(36)}${(seq++).toString(36)}`;

export function defaultSetup(): StudioSetup {
  return {
    subject: "bag", bag: { shape: "tote", material: "gloss", color: "#7a3b16" }, skin: "tan",
    backdrop: "gray", bgColor: "#b9483a", bgDist: 1.2, lens: 85, camA: 0, camH: 5, wb: "auto", ambient: 0.1,
    location: "studio", sun: { time: 16.5, az: -120, sky: "clear" },
    pose: { turn: 0, head: 0, nod: 0 }, cam: { mode: "auto", f: 4, shutter: 125, iso: 400 }, media: "photo",
    items: [
      { id: "k1", kind: "light", type: "cob", mod: "softbox", a: 45, d: 1.4, h: 30, power: 100, k: 5600, tilt: 0 },
      { id: "f1", kind: "light", type: "cob", mod: "umbrella", a: -50, d: 2, h: 10, power: 40, k: 5600, tilt: 0 },
    ],
  };
}

export const newLight = (a = -60): StudioLight => ({ id: newId(), kind: "light", type: "panel", mod: "softbox", a, d: 1.6, h: 20, power: 60, k: 5600, tilt: 0 });
export const newControl = (kind: ControlKind, a = -70): StudioControl => ({ id: newId(), kind, a, d: kind === "flag" ? 0.9 : kind === "scrim" ? 0.7 : 0.8 });

const num = (v: unknown, lo: number, hi: number, dflt: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
const pick = <T extends string>(v: unknown, keys: readonly T[], dflt: T): T => (keys.includes(v as T) ? (v as T) : dflt);
export const MAX_ITEMS = 10;

/** ตรวจ/ซ่อมชุดไฟจากที่เก็บหรือจาก API — ค่าผิดใช้ค่าเริ่ม · ไฟ/ตัวคุมไม่เกิน MAX_ITEMS */
export function cleanSetup(v: unknown): StudioSetup {
  const d = defaultSetup();
  if (!v || typeof v !== "object") return d;
  const o = v as Record<string, unknown>;
  const bag = (o.bag ?? {}) as Record<string, unknown>;
  const items: StudioItem[] = (Array.isArray(o.items) ? o.items : []).slice(0, MAX_ITEMS).flatMap((x): StudioItem[] => {
    if (!x || typeof x !== "object") return [];
    const it = x as Record<string, unknown>;
    const id = typeof it.id === "string" && it.id ? it.id.slice(0, 40) : newId();
    const a = num(it.a, -180, 180, 0), dd = num(it.d, 0.3, 4, 1.5);
    if (it.kind === "light") {
      const type = pick(it.type, Object.keys(LIGHT_TYPES) as LightType[], "cob");
      return [{ id, kind: "light", type, mod: fitMod(type, pick(it.mod, Object.keys(MODIFIERS) as ModifierKey[], "softbox")), a, d: dd, h: num(it.h, -40, 85, 20), power: num(it.power, 5, 100, 80), k: num(it.k, 2700, 7500, 5600), tilt: Math.round(num(it.tilt, -30, 30, 0)), ...(typeof it.color === "string" && HEX.test(it.color) ? { color: it.color.toLowerCase() } : {}), ...(it.aim === "bg" ? { aim: "bg" as const } : {}) }];
    }
    const kind = pick(it.kind, Object.keys(CONTROLS) as ControlKind[], "refl-white");
    return [{ id, kind, a, d: dd }];
  });
  return {
    subject: pick(o.subject, Object.keys(SUBJECTS) as SubjectKind[], d.subject),
    bag: { shape: pick(bag.shape, Object.keys(BAG_SHAPES) as BagShape[], d.bag.shape), material: pick(bag.material, Object.keys(BAG_MATERIALS) as BagMaterial[], d.bag.material), color: typeof bag.color === "string" && /^#[0-9a-f]{6}$/i.test(bag.color) ? bag.color : d.bag.color, model: cleanBagModel(bag.model) },
    skin: pick(o.skin, ["light", "tan", "deep"] as const, d.skin),
    backdrop: pick(o.backdrop, Object.keys(BACKDROPS) as Backdrop[], d.backdrop),   // อิฐ/ไม้/ปูน (เลิกแล้ว) → เทา
    bgColor: typeof o.bgColor === "string" && HEX.test(o.bgColor) ? o.bgColor.toLowerCase() : d.bgColor,
    bgDist: num(o.bgDist, 0.3, 4, d.bgDist), lens: num(o.lens, 24, 200, d.lens), camA: num(o.camA, -90, 90, 0), camH: num(o.camH, -30, 45, d.camH),
    wb: o.wb === "auto" ? "auto" : num(o.wb, 2700, 7500, 5600), ambient: num(o.ambient, 0, 1, d.ambient),
    location: o.location === "outdoor" ? "outdoor" : "studio",
    sun: (() => { const su = (o.sun ?? {}) as Record<string, unknown>; return { time: Math.round(num(su.time, 6, 18, d.sun.time) * 2) / 2, az: Math.round(num(su.az, -180, 180, d.sun.az)), sky: pick(su.sky, Object.keys(SKIES) as SkyKind[], d.sun.sky) }; })(),
    pose: (() => { const p = (o.pose ?? {}) as Record<string, unknown>; return { turn: Math.round(num(p.turn, -180, 180, 0)), head: Math.round(num(p.head, -45, 45, 0)), nod: Math.round(num(p.nod, -20, 20, 0)) }; })(),
    cam: (() => {
      const c = (o.cam ?? {}) as Record<string, unknown>;
      const snap = (v: unknown, list: readonly number[], dflt: number) => { const n = Number(v); return Number.isFinite(n) ? list.reduce((a, b) => (Math.abs(Math.log(b / n)) < Math.abs(Math.log(a / n)) ? b : a)) : dflt; };
      return { mode: c.mode === "manual" ? "manual" as const : "auto" as const, f: snap(c.f, F_LIST, d.cam.f), shutter: snap(c.shutter, SHUTTER_LIST, d.cam.shutter), iso: snap(c.iso, ISO_LIST, d.cam.iso) };
    })(),
    media: o.media === "video" ? "video" : "photo",
    frame: FRAMES.some((f) => f.key === o.frame) ? (o.frame as FrameRatio) : "4:3",
    sensor: pick(o.sensor, ["ff", "aps", "phone"] as const, "ff"),
    focus: o.focus === "bg" ? "bg" : "subject",
    camDist: o.camDist == null ? null : num(o.camDist, 0.3, 20, 3),
    shots: (Array.isArray(o.shots) ? o.shots : []).slice(0, MAX_SHOTS).flatMap((x): StudioShot[] => {
      if (!x || typeof x !== "object") return [];
      const t = x as Record<string, unknown>;
      return [{ id: typeof t.id === "string" && t.id ? t.id.slice(0, 40) : newId(), name: typeof t.name === "string" ? t.name.slice(0, 80) : "", camA: num(t.camA, -90, 90, 0), camH: num(t.camH, -30, 45, 5), lens: num(t.lens, 24, 200, 85),
        camDist: t.camDist == null ? null : num(t.camDist, 0.3, 20, 3), frame: FRAMES.some((f) => f.key === t.frame) ? (t.frame as FrameRatio) : "4:3", focus: t.focus === "bg" ? "bg" : "subject", note: typeof t.note === "string" ? t.note.slice(0, 300) : "" }];
    }),
    extras: (Array.isArray(o.extras) ? o.extras : []).slice(0, MAX_EXTRAS).flatMap((x): StudioExtra[] => {
      if (!x || typeof x !== "object") return [];
      const t = x as Record<string, unknown>;
      const kind = pick(t.kind, Object.keys(EXTRA_KINDS) as ExtraKind[], "person");
      const model = cleanBagModel(t.model);
      if (kind === "model" && !model) return [];
      return [{ id: typeof t.id === "string" && t.id ? t.id.slice(0, 40) : newId(), kind, name: typeof t.name === "string" ? t.name.slice(0, 60) : "", a: num(t.a, -180, 180, 40), d: num(t.d, 0.3, 4, 1), turn: Math.round(num(t.turn, -180, 180, 0)), ...(kind === "model" ? { model } : {}) }];
    }),
    items,
  };
}

// ───────── สี ─────────

const K_STOPS: [number, [number, number, number]][] = [[2700, [255, 172, 98]], [3200, [255, 190, 126]], [4300, [255, 224, 190]], [5600, [255, 248, 242]], [6500, [222, 234, 255]], [7500, [210, 222, 255]]];
/** สีของแสงตามเคลวิน (ประมาณจากตารางสีวัตถุดำ) — 3200K ส้ม · 5600K ขาว · 6500K+ ฟ้า */
export function kelvinRgb(k: number): [number, number, number] {
  for (let i = 1; i < K_STOPS.length; i++) {
    const [k1, c1] = K_STOPS[i];
    if (k <= k1) { const [k0, c0] = K_STOPS[i - 1]; const t = Math.max(0, (k - k0) / (k1 - k0)); return [0, 1, 2].map((j) => Math.round(c0[j] + (c1[j] - c0[j]) * t)) as [number, number, number]; }
  }
  return K_STOPS[K_STOPS.length - 1][1];
}

// ───────── คำนวณแสง ─────────

const rad = (deg: number) => (deg * Math.PI) / 180;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
export type V3 = [number, number, number];   // x = ขวาของภาพ · y = ขึ้น · z = เข้าหากล้อง

/** ตำแหน่งในผังบน (เมตร): x ขวา, z เข้าหากล้อง · ตัวแบบอยู่ (0,0) */
export const planXZ = (a: number, d: number): [number, number] => [d * Math.sin(rad(a)), d * Math.cos(rad(a))];

/** ทิศจากตัวแบบไปหาไฟ ในมุมมองกล้อง (หักมุมกล้องออก) */
export function lightDir(l: { a: number; h: number }, camA: number): V3 {
  const ar = rad(l.a - camA), hr = rad(l.h);
  return [Math.sin(ar) * Math.cos(hr), Math.sin(hr), Math.cos(ar) * Math.cos(hr)];
}

function segCross(p1: [number, number], p2: [number, number], q1: [number, number], q2: [number, number]): boolean {
  const o = (a: [number, number], b: [number, number], c: [number, number]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return o(p1, p2, q1) * o(p1, p2, q2) < 0 && o(q1, q2, p1) * o(q1, q2, p2) < 0;
}
/** แผ่น flag (0.6 ม.) / สกริม (1.2 ม.) ในผังบน = เส้นตั้งฉากกับทิศไปหาตัวแบบ */
function flagSeg(c: StudioControl): [[number, number], [number, number]] {
  const half = c.kind === "scrim" ? 0.6 : 0.3;
  const [x, z] = planXZ(c.a, c.d); const r = rad(c.a); const px = Math.cos(r) * half, pz = -Math.sin(r) * half;
  return [[x - px, z - pz], [x + px, z + pz]];
}

export type LightResult = {
  id: string; dir: V3; e: number;          // แสงถึงตัวแบบ (สัมพัทธ์)
  soft: number;                            // 0 แข็ง → 1 นุ่มมาก (ขนาดที่เห็น ÷ ระยะ)
  apparent: number;                        // ขนาดที่เห็น (เรเดียนโดยประมาณ)
  rgb: [number, number, number]; blocked: boolean; bgE: number; shape: (typeof MODIFIERS)[ModifierKey]["shape"]; front: boolean;
  beam: number;                            // ตัวแบบอยู่ตรงไหนของลำแสง (1 = กลางลำ · น้อยลง = เอียงหัวไฟออก/feathering)
  flash?: boolean;                         // แฟลช (ความสว่างไม่ขึ้นกับชัตเตอร์)
  colored?: boolean;                       // ไฟ RGB (ไม่นับตอนกล้องตั้งไวต์บาลานซ์อัตโนมัติ)
};

export type StudioResult = {
  lights: LightResult[];
  bounce: { dir: V3; e: number; rgb: [number, number, number] }[];
  fillFloor: number;                        // แสงสะท้อนรอบห้อง (ลดลงด้วย V-flat)
  bgE: number; bgRgb: [number, number, number];
  keyId: string | null;
  exposure: number;                         // ตัวคูณให้ไฮไลต์สินค้าพอดี (กล้องวัดแสงให้)
  wbRgb: [number, number, number];
  ratio: number | null;                     // อัตราส่วนด้านสว่าง : ด้านมืด
  fstop: { f: number; label: string } | null;
  softness: number;                         // ความนุ่มรวม (ถ่วงตามความแรง)
  /** กลางแจ้ง: แสงจากฟ้า (นุ่มมาก มาจากด้านบน/ฝั่งฟ้าเปิด) · แดดอยู่ใน lights (id = SUN_ID) */
  sky?: { dir: V3; e: number; rgb: [number, number, number] };
  sun?: { el: number; az: number; scrim: boolean };
  /** วิดีโอ: แฟลชที่ถูกพักไว้ (id) */
  paused: string[];
};

/** ความสว่างที่ผิวหนึ่งจุด (normal n) ได้รับ — ไฟนุ่ม "ห่อ" รอบตัวแบบได้มากกว่า (wrap lighting) */
export function shadeAt(r: StudioResult, n: V3, opts?: { skipBlocked?: boolean }): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  const add = (dir: V3, e: number, c: [number, number, number], wrap: number) => {
    const dot = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
    const w = Math.max(0, (dot + wrap) / (1 + wrap));
    for (let j = 0; j < 3; j++) out[j] += (e * w * c[j]) / 255;
  };
  for (const l of r.lights) if (!(opts?.skipBlocked && l.blocked)) add(l.dir, l.e, l.rgb, l.soft * 0.45);
  for (const b of r.bounce) add(b.dir, b.e, b.rgb, 0.6);
  if (r.sky) add(r.sky.dir, r.sky.e, r.sky.rgb, 0.85);
  for (let j = 0; j < 3; j++) out[j] += r.fillFloor;
  return out;
}

const F_STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22];

export function computeStudio(s: StudioSetup): StudioResult {
  const lights: LightResult[] = [];
  const flags = s.items.filter((i): i is StudioControl => i.kind === "flag");
  const scrims = s.items.filter((i): i is StudioControl => i.kind === "scrim");
  const bgPt: [number, number] = [0, -s.bgDist];
  const outdoor = s.location === "outdoor";
  const paused: string[] = [];
  for (const it of s.items) {
    if (it.kind !== "light") continue;
    if (s.media === "video" && it.type === "flash") { paused.push(it.id); continue; }   // วิดีโอ: แฟลชวาบเดียว ใช้ไม่ได้
    const T = LIGHT_TYPES[it.type], M = modSpec(it);
    const d = Math.max(0.3, it.d);
    const out = T.output * M.eff * (it.power / 100);
    const tilt = it.tilt ?? 0;
    const bgAim = it.aim === "bg" && !outdoor;        // ไฟส่องฉาก: หันหัวไปที่ฉากหลัง
    const pos = planXZ(it.a, d);
    const blocked = flags.some((f) => { const [q1, q2] = flagSeg(f); return segCross(pos, [0, 0], q1, q2); });
    const scrimmed = scrims.some((f) => { const [q1, q2] = flagSeg(f); return segCross(pos, [0, 0], q1, q2); });
    // ฉากหลัง: ระยะไฟ→ฉาก + มุมระหว่างทิศเล็ง (เล็งที่ตัวแบบ) กับทิศไปฉาก เทียบความกว้างลำแสง
    const toS = [-pos[0], -pos[1]], toB = [bgPt[0] - pos[0], bgPt[1] - pos[1]];
    const dB = Math.hypot(toB[0], toB[1]);
    const cosA = (toS[0] * toB[0] + toS[1] * toB[1]) / (Math.hypot(toS[0], toS[1]) * dB || 1);
    const offPlan = (Math.acos(Math.max(-1, Math.min(1, cosA))) * 180) / Math.PI;
    // แนวตั้ง: หัวไฟก้มลงหาตัวแบบ (h − tilt) · ฉากอยู่ระดับเดียวกับตัวแบบแต่ไกลกว่า → ก้มน้อยกว่า
    const lightY = d * Math.sin(rad(it.h));
    const offV = (it.h - tilt) - (Math.atan2(lightY, Math.max(0.05, dB)) * 180) / Math.PI;
    // ตัวแบบได้แสงตามว่าอยู่ตรงไหนของลำ (ไฟส่องฉาก = ตัวแบบอยู่นอกลำ แทบไม่โดน)
    const beam = bgAim ? beamAt(offPlan, M.spread) : beamAt(tilt, M.spread);
    const e0 = (out / (d * d)) * beam;
    const bgBeam = bgAim ? 1 : beamAt(Math.hypot(offPlan, offV), M.spread);
    const bgBlocked = flags.some((f) => { const [q1, q2] = flagSeg(f); return segCross(pos, bgPt, q1, q2); });
    const bgE = (out / Math.max(0.25, dB * dB)) * bgBeam * (bgBlocked ? 0.12 : 1);
    const apparent = M.size / d;
    const dir = lightDir(it, s.camA);
    // ขอบลำของตัวปรับแสงนุ่มกว่ากลางลำ (เทคนิค feathering) → นุ่มขึ้นนิดหน่อย
    lights.push({ id: it.id, dir, e: e0 * (blocked ? 0.06 : 1) * (scrimmed ? 0.45 : 1), soft: scrimmed ? Math.max(0.75, clamp01(apparent / 1.1)) : clamp01(apparent / 1.1 + (1 - beam) * 0.18), apparent: scrimmed ? Math.max(apparent, 1.2) : apparent, rgb: lightRgb(it), blocked, bgE: outdoor ? 0 : bgE, shape: scrimmed ? "rect" : M.shape, front: dir[2] > 0.1, beam, flash: it.type === "flash", colored: !!it.color });
  }
  // ── กลางแจ้ง: แดด (แหล่งแสงไกล ไม่ลดตามระยะ) + แสงฟ้า
  let sky: StudioResult["sky"]; let sunInfo: StudioResult["sun"];
  if (outdoor) {
    const SK = SKIES[s.sun.sky], el = sunElevation(s.sun.time), az = s.sun.az;
    const far = planXZ(az, 40) as [number, number];
    // สกริม: แดดสูง (>50°) = สกริมที่ขึงเหนือหัวใกล้ตัวแบบ (≤1.2 ม.) บังได้ · แดดต่ำ = ต้องอยู่ในทิศแดด
    const scrim = scrims.some((f) => (el > 50 ? f.d <= 1.2 : (() => { const [q1, q2] = flagSeg(f); return segCross(far, [0, 0], q1, q2); })()));
    const flagged = flags.some((f) => { const [q1, q2] = flagSeg(f); return segCross(far, [0, 0], q1, q2); });
    const strength = 0.35 + 0.65 * Math.sin(rad(el));
    if (SK.direct > 0) {
      const dir = lightDir({ a: az, h: el }, s.camA);
      const soft = scrim ? 0.8 : SK.soft;
      lights.push({ id: SUN_ID, dir, e: SK.direct * strength * (flagged ? 0.06 : 1) * (scrim ? 0.35 : 1), soft, apparent: scrim ? 1.2 : SK.soft > 0.3 ? 0.3 : 0.01, rgb: kelvinRgb(scrim ? 5600 : sunKelvin(el)), blocked: flagged, bgE: 0, shape: scrim ? "rect" : SK.soft > 0.3 ? "round" : "dot", front: dir[2] > 0.1, beam: 1 });
    }
    const skyDir = s.sun.sky === "shade" ? lightDir({ a: az, h: 15 }, s.camA) : lightDir({ a: s.camA, h: s.sun.sky === "overcast" ? 65 : 70 }, s.camA);
    sky = { dir: skyDir, e: SK.sky * (0.3 + 0.7 * Math.sin(rad(el))) * (s.sun.sky === "overcast" || s.sun.sky === "shade" ? 1 : 0.6), rgb: kelvinRgb(SK.k) };
    sunInfo = { el, az, scrim };
  }
  const totalE = lights.reduce((a, l) => a + l.e, 0);
  const aOf = (id: string) => (id === SUN_ID ? s.sun.az : (s.items.find((x) => x.id === id) as StudioLight | undefined)?.a ?? 0);
  const avgRgb: [number, number, number] = totalE > 0 ? [0, 1, 2].map((j) => lights.reduce((a, l) => a + l.e * l.rgb[j], 0) / totalE) as [number, number, number] : [255, 255, 255];
  // รีเฟล็ก: รับแสงจากไฟทุกดวงตามมุม แล้วสะท้อนเข้าตัวแบบจากตำแหน่งของมัน
  const bounce: StudioResult["bounce"] = [];
  let vflat = 0;
  for (const it of s.items) {
    if (it.kind === "light" || it.kind === "flag" || it.kind === "scrim") continue;
    const C = CONTROLS[it.kind];
    if (it.kind === "vflat") {
      // ได้ผลเต็มที่เมื่ออยู่ฝั่งตรงข้ามไฟหลัก (ด้านเงา) · อยู่ข้างไฟหลัก = แทบไม่มีผล
      const key = lights.length ? lights.reduce((a, b) => (b.e > a.e ? b : a)) : null;
      const keyA = key ? aOf(key.id) : 0;
      const opp = (1 - Math.cos(((it.a - keyA) * Math.PI) / 180)) / 2;
      vflat += Math.max(0, 1 - Math.abs(it.d - 0.8) / 2) * opp;
      continue;
    }
    const rp = planXZ(it.a, it.d);
    let got = 0;
    for (const l of lights) {
      if (l.id === SUN_ID) {                          // แดด: แสงขนาน รีเฟล็กรับได้เต็มเมื่อหันเข้าหาแดด
        const sp = planXZ(s.sun.az, 1), face = [-rp[0], -rp[1]];
        const cos = (sp[0] * face[0] + sp[1] * face[1]) / (Math.hypot(face[0], face[1]) || 1);
        got += l.e * Math.max(0, cos + 0.25) * 0.4;
        continue;
      }
      const src = s.items.find((x) => x.id === l.id) as StudioLight | undefined;
      if (!src) continue;
      const lp = planXZ(src.a, src.d);
      const toL = [lp[0] - rp[0], lp[1] - rp[1]], face = [-rp[0], -rp[1]];
      const cos = (toL[0] * face[0] + toL[1] * face[1]) / ((Math.hypot(toL[0], toL[1]) * Math.hypot(face[0], face[1])) || 1);
      got += (l.e * src.d * src.d) / Math.max(0.3, (toL[0] ** 2 + toL[1] ** 2)) * Math.max(0, cos) * 0.5;
    }
    const e = (got * C.albedo) / Math.max(0.35, it.d * it.d) * 0.6;
    bounce.push({ dir: lightDir({ a: it.a, h: -5 }, s.camA), e, rgb: C.k ? kelvinRgb(C.k) : avgRgb });
  }
  // ไวต์บาลานซ์อัตโนมัติ: ดูเฉพาะไฟสีขาว (เคลวิน) — ไฟ RGB ตั้งใจให้มีสี ไม่ถูกหักสีทิ้ง
  const wl = lights.filter((l) => !l.colored), wE = wl.reduce((a, l) => a + l.e, 0);
  const wAvg: [number, number, number] = wE > 0 ? [0, 1, 2].map((j) => wl.reduce((a, l) => a + l.e * l.rgb[j], 0) / wE) as [number, number, number] : [255, 255, 255];
  const fillFloor = Math.max(0, ((outdoor ? (sky?.e ?? 0) * 0.05 : s.ambient * 0.06) + totalE * 0.03) * (1 - Math.min(0.85, vflat * 0.7)));
  const wbRgb = s.wb === "auto" ? (outdoor && sky ? ([0, 1, 2].map((j) => (wAvg[j] * wE + sky.rgb[j] * sky.e * 0.6) / (wE + sky.e * 0.6 || 1)) as [number, number, number]) : wAvg) : kelvinRgb(s.wb);
  // กล้องวัดแสง: ให้ด้านที่สว่างที่สุดของตัวแบบ ≈ 0.9
  const probe = (n: V3) => { const c = shadeAt({ lights, bounce, fillFloor, sky } as StudioResult, n); return (c[0] + c[1] + c[2]) / 3; };
  const normals: V3[] = [-60, -30, 0, 30, 60].map((t) => [Math.sin(rad(t)), 0.15, Math.cos(rad(t))]);
  const peak = Math.max(0.0001, ...normals.map(probe));
  const exposure = 0.9 / peak;
  const L = probe([-0.7, 0.1, 0.7]), R = probe([0.7, 0.1, 0.7]);
  const ratio = lights.length ? Math.max(L, R) / Math.max(0.001, Math.min(L, R)) : null;
  let bgE = s.ambient * 0.05;
  const bgC: [number, number, number] = [0, 0, 0];
  for (const l of lights) { bgE += l.bgE; for (let j = 0; j < 3; j++) bgC[j] += l.bgE * l.rgb[j]; }
  if (outdoor) {                                     // ฉากกลางแจ้ง: ต้นไม้/หญ้าโดนแดด + ฟ้า
    const sunE = lights.find((l) => l.id === SUN_ID)?.e ?? 0, skyE = sky?.e ?? 0;
    bgE = sunE * 0.18 + skyE * 0.4;
    for (let j = 0; j < 3; j++) bgC[j] = sunE * 0.18 * 255 + skyE * 0.4 * (sky?.rgb[j] ?? 255);
  }
  const bgRgb: [number, number, number] = bgE > 0 ? bgC.map((v) => (v || 255 * s.ambient * 0.05) / bgE) as [number, number, number] : [255, 255, 255];
  const key = lights.length ? lights.reduce((a, b) => (b.e > a.e ? b : a)) : null;
  // ค่ารูรับแสงแนะนำ (ISO 400 · 1/125 · ไฟต่อเนื่อง) — แฟลชแรงกว่า ~3 สต็อป
  let fstop: StudioResult["fstop"] = null;
  if (peak > 0.0001) {
    const raw = 4 * Math.sqrt(peak / 0.35);
    const f = F_STOPS.reduce((a, b) => (Math.abs(Math.log(b / raw)) < Math.abs(Math.log(a / raw)) ? b : a));
    fstop = { f, label: `f/${f}` };
  }
  const softness = totalE > 0 ? lights.reduce((a, l) => a + l.soft * l.e, 0) / totalE : 0;
  return { lights, bounce, fillFloor, bgE: bgE * exposure, bgRgb, keyId: key?.id ?? null, exposure, wbRgb, ratio, fstop, softness, sky, sun: sunInfo, paused };
}

// ───────── กล้อง: รูรับแสง / ชัตเตอร์ / ISO ─────────

/** โมเดลจากคลังที่เก็บในชุดตั้งค่า — ref ไฟล์ Supabase/R2 เท่านั้น */
function cleanBagModel(v: unknown): { ref: string; name: string; h: number } | null {
  const m = (v ?? null) as Record<string, unknown> | null;
  if (!m || typeof m.ref !== "string" || !/^(sb|r2):[A-Za-z0-9._/-]{3,300}$/.test(m.ref) || m.ref.includes("..")) return null;
  const h = Number(m.h);
  return { ref: m.ref, name: typeof m.name === "string" ? m.name.slice(0, 120) : "", h: Number.isFinite(h) ? Math.min(300, Math.max(3, h)) : 30 };
}
/** ความสูงสินค้า (ม.) — โมเดลจากคลัง = ขนาดจริงที่ตั้งในคลัง · ไม่งั้นตามทรงกระเป๋า */
export function bagHeight(s: Pick<StudioSetup, "bag">): number {
  if (s.bag.model) return Math.min(3, Math.max(0.03, s.bag.model.h / 100));
  return s.bag.shape === "tote" ? 0.3 : s.bag.shape === "cross" ? 0.2 : 0.26;
}
/** กรอบภาพสูงกี่เมตร (เท่ากับจอ 3D) */
export function frameHeight(s: StudioSetup): number {
  if (s.subject === "bag") return bagHeight(s) * 2.3;
  return s.subject === "face" ? 0.42 : s.subject === "half" ? 0.95 : 2.05;
}
/** ระยะกล้อง→ตัวแบบ (ม.) — เลนส์ยาวต้องถอยไกลเพื่อให้ตัวแบบเต็มกรอบเท่าเดิม (เซนเซอร์ฟูลเฟรม สูง 24 มม.) */
export const subjectDistance = (s: StudioSetup) => (s.camDist != null ? s.camDist : (frameHeight(s) * s.lens) / 24);
/** ระยะที่กล้องยืนตอนตัวแบบเต็มกรอบพอดี (ใช้ตอนกดล็อกระยะกล้อง) */
export const fitDistance = (s: StudioSetup) => (frameHeight(s) * s.lens) / 24;
/** ตัวแบบใหญ่แค่ไหนเทียบตอนเต็มกรอบ (1 = พอดี · ล็อกระยะกล้องแล้วเปลี่ยนเลนส์ ค่านี้จะเปลี่ยน) */
export const subjectScale = (s: StudioSetup) => fitDistance(s) / subjectDistance(s);

export type CameraResult = {
  f: number; shutter: number; iso: number;
  ev: number;            // + = สว่างเกิน · − = มืด (สต็อป)
  mult: number;          // ตัวคูณความสว่างของภาพ (2^ev)
  blur: number;          // ฉากหลังเบลอ = สัดส่วนของความสูงภาพ (วงกลมพร่ามัว)
  noise: number;         // เม็ดน้อยส์ 0-1
  /** ตัวแบบเบลอ (ตอนโฟกัสที่ฉากหลัง) = สัดส่วนของความสูงภาพ */
  blurSubj: number;
  /** ระยะชัด: โฟกัสที่ · ชัดตั้งแต่ · ถึง (ม. · Infinity = ไม่สิ้นสุด) · กล้องห่างตัวแบบ */
  dof: { at: number; near: number; far: number; camDist: number };
  notes: string[];
};
/** ระยะชัดลึก (ม.) — f = ทางยาวโฟกัสจริง (มม.) · c = วงพร่ามัวที่ยอมรับได้ (มม.) */
export function dofRange(fmm: number, N: number, distM: number, c: number): { near: number; far: number } {
  const s = distM * 1000, H = (fmm * fmm) / (N * c) + fmm;
  const near = (s * (H - fmm)) / (H + s - 2 * fmm) / 1000;
  const far = s < H ? (s * (H - fmm)) / (H - s) / 1000 : Infinity;
  return { near: Math.max(0, near), far };
}

/** ค่ากล้องที่ใช้จริง + ภาพสว่าง/มืดกี่สต็อป · อ้างอิง: ค่ารูรับแสงแนะนำของ computeStudio = ISO 400 · 1/125 */
export function cameraResult(s: StudioSetup, r: StudioResult): CameraResult {
  const video = s.media === "video";
  const peak = 0.9 / Math.max(1e-6, r.exposure);
  const raw = 4 * Math.sqrt(peak / 0.35);                 // รูรับแสงที่พอดีที่ ISO 400 · 1/125
  const tot = r.lights.reduce((a, l) => a + l.e, 0) + (r.sky?.e ?? 0) + r.fillFloor;
  const cont = tot > 0 ? (tot - r.lights.filter((l) => l.flash).reduce((a, l) => a + l.e, 0)) / tot : 1;   // ส่วนที่เป็นไฟต่อเนื่อง
  const shutTerm = (sh: number) => Math.log2(cont * (125 / sh) + (1 - cont));   // แฟลช: ชัตเตอร์ไม่มีผล (คุมแค่แสงห้อง)
  const nearest = (list: readonly number[], v: number) => list.reduce((a, b) => (Math.abs(Math.log(b / v)) < Math.abs(Math.log(a / v)) ? b : a));
  let f: number, shutter: number, iso: number;
  const phone = s.sensor === "phone";
  if (phone) {
    // มือถือ: รูรับแสงคงที่ — คุมแสงด้วย ISO + ชัตเตอร์
    f = PHONE_F;
    if (s.cam.mode === "auto") {
      const fp = f;
      const evAt = (sh: number, is: number) => Math.log2((raw * raw) / (fp * fp)) + shutTerm(sh) + Math.log2(is / 400);
      let best = { sh: video ? VIDEO_SHUTTER : 125, iso: 100, e: Infinity };
      for (const sh of video ? [VIDEO_SHUTTER] : SHUTTER_LIST.filter((x) => x >= 60)) for (const is of ISO_LIST) {
        const e = Math.abs(evAt(sh, is)) + (is > 800 ? 0.05 : 0);
        if (e < best.e) best = { sh, iso: is, e };
      }
      shutter = best.sh; iso = best.iso;
    } else { shutter = video ? VIDEO_SHUTTER : s.cam.shutter; iso = s.cam.iso; }
  } else if (s.cam.mode === "auto") {
    shutter = video ? VIDEO_SHUTTER : 125;
    const need = raw * Math.pow(2, shutTerm(shutter) / 2);   // รูรับแสงที่พอดีที่ ISO 400 + ชัตเตอร์นี้
    iso = 400;
    if (need < 2.8) iso = nearest(ISO_LIST, Math.min(6400, 400 * (2.8 / need) ** 2));
    else if (need > 11) iso = nearest(ISO_LIST, Math.max(100, 400 * (11 / need) ** 2));
    f = nearest(F_LIST, Math.min(22, Math.max(1.4, need * Math.sqrt(iso / 400))));
  } else {
    f = s.cam.f; shutter = video ? VIDEO_SHUTTER : s.cam.shutter; iso = s.cam.iso;
  }
  const ev = r.lights.length || r.sky ? Math.log2((raw * raw) / (f * f)) + shutTerm(shutter) + Math.log2(iso / 400) : -6;
  const evR = Math.round(ev * 10) / 10;
  // ฉากหลังเบลอ: วงกลมพร่ามัวบนเซนเซอร์ = F² / (N·(u−F)) × ระยะฉาก/(u+ระยะฉาก) → เทียบความสูงเซนเซอร์ 24 มม.
  // เซนเซอร์เล็ก: เลนส์จริงสั้นลง (เลนส์/crop) + เซนเซอร์เตี้ยลง → ความเบลอเทียบภาพลดลงราว 1/crop
  const crop = sensorOf(s).crop;
  const F = s.lens / crop / 1000, u = Math.max(F * 2, subjectDistance(s)), bg = s.location === "outdoor" ? 8 : s.bgDist;
  const sensH = 0.024 / crop;
  const onBg = s.focus === "bg";
  const fd = onBg ? u + bg : u;                                   // ระยะที่โฟกัส
  const discAt = (D: number) => ((F * F) / (f * (fd - F))) * (Math.abs(D - fd) / D) / sensH;
  const blur = discAt(u + bg);
  const blurSubj = onBg ? discAt(u) : 0;
  const dr = dofRange(s.lens / crop, f, fd, 0.03 / crop);
  const dof = { at: fd, near: dr.near, far: dr.far, camDist: u };
  const noise = Math.max(0, Math.min(1, Math.log2(iso / 800) / 3));
  const notes: string[] = [];
  if (evR > 0.4) notes.push(tr(`ภาพสว่างเกิน ${evR.toFixed(1)} สต็อป — หรี่รูรับแสง (เลข f มากขึ้น) เร่งชัตเตอร์ หรือลด ISO`, `Overexposed by ${evR.toFixed(1)} stops — close the aperture (higher f-number), use a faster shutter, or lower the ISO`));
  else if (evR < -0.4) notes.push(tr(`ภาพมืดไป ${Math.abs(evR).toFixed(1)} สต็อป — เปิดรูรับแสงกว้างขึ้น (เลข f น้อยลง) ชัตเตอร์ช้าลง หรือเพิ่ม ISO`, `Underexposed by ${Math.abs(evR).toFixed(1)} stops — open the aperture (lower f-number), use a slower shutter, or raise the ISO`));
  if (blur > 0.03) notes.push(tr("ฉากหลังเบลอมาก (ระยะชัดตื้น) — รูรับแสงกว้าง + เลนส์ยาว + ตัวแบบห่างฉาก", "Background strongly blurred (shallow depth of field) — wide aperture + long lens + subject far from the background"));
  if (iso >= 1600) notes.push(tr(`ISO ${iso} มีเม็ดน้อยส์ — เพิ่มไฟหรือเปิดรูรับแสงแทนจะได้ภาพเนียนกว่า`, `ISO ${iso} adds noise — add light or open the aperture instead for a cleaner image`));
  if (!video && cont > 0.5 && shutter < Math.min(125, s.lens)) notes.push(tr(`ชัตเตอร์ 1/${shutter} ช้ากว่า 1/${Math.round(s.lens)} — ถือกล้องมือเปล่าภาพอาจสั่น ใช้ขาตั้งกล้อง`, `Shutter 1/${shutter} is slower than 1/${Math.round(s.lens)} — handheld shots may blur; use a tripod`));
  if (!video && cont < 0.95 && shutter > 250) notes.push(tr(`แฟลชใช้ชัตเตอร์เร็วสุดราว 1/250 — 1/${shutter} ภาพจะมีแถบดำ (เกิน sync speed)`, `Flash syncs up to about 1/250 — at 1/${shutter} you'll get a black band (beyond sync speed)`));
  if (video) notes.push(tr("วิดีโอ 25fps: ชัตเตอร์ล็อก 1/50 (กฎ 180°) การเคลื่อนไหวดูเป็นธรรมชาติ — คุมความสว่างด้วยรูรับแสง ISO หรือ ND", "Video 25fps: shutter locked at 1/50 (180° rule) for natural motion — control brightness with aperture, ISO or ND"));
  if (phone && !video) notes.push(tr("มือถือรูรับแสงคงที่ f/1.8 — อยากให้หลังเบลอ ให้ตัวแบบห่างฉากมาก ๆ และเข้าใกล้ตัวแบบ", "Phones have a fixed f/1.8 — for a blurred background, move the subject far from the backdrop and get closer"));
  if (onBg && blurSubj > 0.004) notes.push(tr("โฟกัสอยู่ที่ฉากหลัง — ตัวแบบเบลอ (แตะตัวแบบในจอเพื่อโฟกัสกลับ)", "Focus is on the background — the subject is blurred (tap the subject to refocus)"));
  return { f, shutter, iso, ev: evR, mult: Math.pow(2, Math.max(-4, Math.min(4, ev))), blur: Math.max(0, blur), blurSubj: Math.max(0, blurSubj), dof, noise, notes };
}

/** ผลแสงหลังใส่ค่ากล้อง (ภาพสว่าง/มืดตามจริง) — ใช้วาดจอกล้อง */
export function withCamera(r: StudioResult, c: CameraResult): StudioResult {
  return c.mult === 1 ? r : { ...r, exposure: r.exposure * c.mult, bgE: r.bgE * c.mult };
}

/** อ่านอัตราส่วนไฟเป็นภาษาคน · ต่างกันกี่สต็อป */
export function ratioText(ratio: number | null): string {
  if (ratio === null) return tr("ยังไม่มีไฟ", "No lights yet");
  const stops = Math.log2(Math.max(1, ratio));
  const r = ratio < 1.25 ? "1:1" : `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}:1`;
  const mood = ratio < 1.6 ? tr("แบนเรียบ (high-key/บิวตี้)", "flat (high-key/beauty)") : ratio < 3 ? tr("นุ่มนวล ดูเป็นธรรมชาติ", "gentle, natural") : ratio < 6 ? tr("มีมิติ ดูหนักแน่น", "sculpted, solid") : tr("ดราม่า (low-key)", "dramatic (low-key)");
  return tr(`${r} · ต่าง ${stops.toFixed(1)} สต็อป · ${mood}`, `${r} · ${stops.toFixed(1)} stops apart · ${mood}`);
}

// ───────── คำอธิบายผลอัตโนมัติ ─────────

export function explain(s: StudioSetup, r: StudioResult): string[] {
  const out: string[] = [];
  const key = r.lights.find((l) => l.id === r.keyId);
  if (s.location === "outdoor") return explainOutdoor(s, r);
  const keyItem = s.items.find((i) => i.id === r.keyId) as StudioLight | undefined;
  if (!key || !keyItem) return [tr("ยังไม่มีไฟในฉาก — กด “+ ไฟ” หรือเลือกสูตรไฟด้านบน", "No lights in the scene — press “+ Light” or pick a recipe above")];
  const rel = ((keyItem.a - s.camA + 540) % 360) - 180, ar = Math.abs(rel);
  out.push(key.soft > 0.6 ? tr(`ไฟหลักนุ่ม: ${modSpec(keyItem).label} ห่าง ${keyItem.d.toFixed(1)} ม. ดูใหญ่เมื่อเทียบตัวแบบ เงาจึงฟุ้ง ขอบไล่เนียน`, `Soft key light: the ${modSpec(keyItem).label} at ${keyItem.d.toFixed(1)} m looks big next to the subject, so shadows are diffused with smooth edges`)
    : key.soft < 0.25 ? tr(`ไฟหลักแข็ง: แหล่งแสงเล็กเมื่อเทียบระยะ เงาคม เห็นผิวสัมผัสชัด — อยากนุ่มขึ้น ใช้ตัวปรับแสงใหญ่ขึ้น หรือลากไฟเข้าใกล้`, `Hard key light: the source is small for its distance — crisp shadows, visible texture. For softer light use a bigger modifier or move the light closer`)
      : tr("ไฟหลักกึ่งนุ่ม: เงายังเห็นทรงชัด แต่ขอบไม่คม", "Medium-soft key light: shadows keep their shape but edges aren't sharp"));
  out.push(ar < 20 ? tr("ไฟหลักเกือบตรงกล้อง: สว่างทั่วแต่ภาพแบน มิติน้อย", "Key light almost on-axis: evenly bright but flat, little depth") : ar < 70 ? tr("ไฟหลักเฉียง: ด้านหนึ่งสว่าง อีกด้านมีเงา ภาพมีมิติ", "Key light at an angle: one side lit, the other shaded — the image has depth") : ar < 120 ? tr("ไฟหลักด้านข้าง: ครึ่งมืดครึ่งสว่าง เห็นผิวสัมผัสชัด", "Key light from the side: half dark, half lit, texture stands out") : tr("ไฟหลักอยู่หลังตัวแบบ: เหลือแต่ขอบสว่าง (rim) — ต้องมีไฟเสริมด้านหน้าถ้าอยากเห็นรายละเอียด", "Key light behind the subject: only a bright edge (rim) remains — add a front fill to see detail"));
  if (keyItem.h > 50) out.push(tr("ไฟสูงมาก: เงาตกใต้คิ้ว/ใต้จมูกยาว ตาอาจดูลึก", "Very high light: long shadows under brows/nose, eyes may look sunken"));
  else if (keyItem.h < -5) out.push(tr("ไฟต่ำกว่าตัวแบบ: เงาย้อนขึ้นบน ดูน่ากลัวผิดธรรมชาติ (ไฟผี) — ปกติใช้แค่เป็นไฟเสริม", "Light below the subject: shadows go upward and look unnatural (\"horror\" light) — normally only used as fill"));
  if (r.ratio !== null && r.lights.length) out.push(tr(`อัตราส่วนด้านสว่าง:ด้านเงา ${ratioText(r.ratio)}`, `Light-to-shadow ratio ${ratioText(r.ratio)}`));
  if (key.beam < 0.97) out.push(tr(`เอียงหัวไฟหลัก${keyItem.tilt > 0 ? "เงยขึ้น" : "ก้มลง"} ${Math.abs(keyItem.tilt)}° (feathering): ตัวแบบอยู่ขอบลำแสง ได้แสง ${Math.round(key.beam * 100)}% ของกลางลำ แต่นุ่มขึ้น${keyItem.tilt > 0 ? " และแสงไปโดนฉากหลังมากขึ้น" : " และฉากหลังมืดลง"}`, `Key light tilted ${keyItem.tilt > 0 ? "up" : "down"} ${Math.abs(keyItem.tilt)}° (feathering): the subject sits at the beam edge and gets ${Math.round(key.beam * 100)}% of the center, but softer${keyItem.tilt > 0 ? ", and more light hits the background" : ", and the background gets darker"}`));
  if (key.blocked) out.push(tr("Flag บังทางไฟหลักอยู่ ตัวแบบจึงมืด — เลื่อน Flag ออกจากเส้นทางไฟ", "A flag is blocking the key light, so the subject is dark — move the flag out of the light path"));
  const ks = s.items.filter((i): i is StudioLight => i.kind === "light" && !i.color).map((l) => l.k);
  if (ks.length > 1 && Math.max(...ks) - Math.min(...ks) > 1200) out.push(tr("ไฟในฉากคนละสี: ฝั่งหนึ่งอุ่นอีกฝั่งเย็น — ตั้งใจทำได้ (ลุคหนัง) แต่ถ่ายสินค้าควรให้ทุกดวงสีเดียวกัน", "Lights have different colors: one side warm, the other cool — fine on purpose (film look), but for products keep all lights the same color"));
  if (s.wb !== "auto" && r.lights.length) { const avg = ks.reduce((a, b) => a + b, 0) / ks.length; if (Math.abs(avg - s.wb) > 1000) out.push(tr(`ไวต์บาลานซ์กล้อง ${s.wb}K ไม่ตรงสีไฟ (~${Math.round(avg / 100) * 100}K) ภาพจึง${s.wb > avg ? "ออกส้ม" : "ออกฟ้า"}`, `Camera white balance ${s.wb}K doesn't match the lights (~${Math.round(avg / 100) * 100}K), so the image looks ${s.wb > avg ? "orange" : "blue"}`)); }
  const bgRel = r.bgE;
  if (s.backdrop !== "black" && bgRel < 0.15) out.push(tr(`ฉากหลังมืดลงมาก: ตัวแบบห่างฉาก ${s.bgDist.toFixed(1)} ม. แสงไปไม่ถึง (ยิ่งห่างฉากยิ่งมืด) — อยากให้ฉากสว่าง เพิ่มไฟส่องฉาก`, `Background is very dark: the subject is ${s.bgDist.toFixed(1)} m from it and light doesn't reach (further = darker) — add a background light to brighten it`));
  const bgLights = s.items.filter((i): i is StudioLight => i.kind === "light" && i.aim === "bg");
  if (bgLights.length) out.push(tr(`ไฟส่องฉาก ${bgLights.length} ดวง: ทำให้ฉากหลังสว่าง/มีวงแสงหลังตัวแบบ แยกตัวแบบออกจากฉาก โดยไม่โดนตัวแบบ`, `${bgLights.length} background light${bgLights.length > 1 ? "s" : ""}: brightens the backdrop / adds a glow behind the subject to separate it, without hitting the subject`));
  if (s.items.some((i) => i.kind === "light" && i.color)) out.push(tr("ไฟ RGB: สีไฟไม่ถูกหักด้วยไวต์บาลานซ์อัตโนมัติ (ตั้งใจให้มีสี) — ใช้เป็นไฟขอบ/ไฟฉากให้ภาพมีอารมณ์", "RGB light: auto white balance leaves its color alone (it's meant to be colored) — use it as a rim or background light for mood"));
  if (s.subject === "bag" && s.bag.material === "gloss") out.push(tr("หนังเงาสะท้อน “รูปทรงไฟ” ออกมาตรง ๆ — ตัวปรับแสงใหญ่ = แถบไล่แสงสวย · ไฟเปล่า = จุดจ้าเล็ก ๆ", "Glossy leather reflects the light's shape directly — a big modifier gives a nice gradient band, a bare light gives a small hot spot"));
  return out;
}

function explainOutdoor(s: StudioSetup, r: StudioResult): string[] {
  const out: string[] = [];
  const SK = SKIES[s.sun.sky], el = r.sun?.el ?? sunElevation(s.sun.time);
  const rel = ((s.sun.az - s.camA + 540) % 360) - 180, ar = Math.abs(rel);
  const sunR = r.lights.find((l) => l.id === SUN_ID);
  out.push(`${SK.label}: ${SK.note}`);
  if (sunR) {
    if (r.sun?.scrim) out.push(tr("สกริมกรองแดดอยู่: แดดจัดกลายเป็นแสงนุ่ม เงาจาง แต่มืดลง ~1.5 สต็อป (เปิดรูรับแสงกว้างขึ้น)", "A scrim is filtering the sun: harsh sun becomes soft, shadows fade, but it's ~1.5 stops darker (open the aperture)"));
    else if (sunR.blocked) out.push(tr("Flag บังแดดอยู่ ตัวแบบอยู่ในเงา ได้แต่แสงฟ้า (นุ่ม สีออกฟ้า)", "A flag blocks the sun — the subject is in shade, lit only by the sky (soft, a bit blue)"));
    if (el > 60) out.push(tr("แดดเที่ยงส่องจากบนหัว: เงาใต้ตา/ใต้จมูกเข้ม (ตาโบ๋) — ขึงสกริมเหนือหัว หรือพาเข้าร่ม", "Noon sun from overhead: dark shadows under eyes/nose (raccoon eyes) — put a scrim overhead or move into shade"));
    else if (el < 20) out.push(tr(`แดด${s.sun.time < 12 ? "เช้า" : "เย็น"} (golden hour): มุมต่ำ แสงอุ่นส้ม เงายาว ผิวดูสวย — ช่วงเวลาทองของช่างภาพ`, `${s.sun.time < 12 ? "Morning" : "Evening"} sun (golden hour): low angle, warm orange light, long shadows, flattering skin — the photographer's golden time`));
    out.push(ar > 120 ? tr("ย้อนแสง: ขอบผม/ไหล่เรืองแสง หน้าอยู่ในเงา — ใช้รีเฟล็กด้านหน้าเปิดหน้า และระวังแสงแฟลร์เข้าเลนส์", "Backlit: hair/shoulders glow, face in shadow — use a reflector in front to open the face, and watch for lens flare")
      : ar < 45 ? tr("ตามแสง (แดดอยู่ข้างหลังกล้อง): สว่างทั่ว สีสด แต่ภาพแบน และตัวแบบมักหยีตา", "Front sun (sun behind the camera): bright, vivid colors, but flat, and the subject often squints") : tr("แดดเฉียงข้าง: มีมิติ เงาด้านหนึ่งเข้ม — รีเฟล็กฝั่งเงาช่วยเปิดเงา", "Side sun: good depth, one side in dark shadow — a reflector on the shadow side opens it up"));
  } else if (s.sun.sky === "shade") out.push(tr("ไม่มีแดดตรง แสงมาจากฝั่งฟ้าเปิด — หันหน้าตัวแบบเข้าหาฝั่งฟ้าเปิด · ตั้ง WB ~7000K หรือรีเฟล็กทองเติมความอุ่น", "No direct sun; light comes from the open sky — turn the subject toward the open sky · set WB ~7000K or add warmth with a gold reflector"));
  else out.push(tr("แสงมาจากทั้งฟ้าด้านบน: เงาใต้ตาจาง ๆ · ภาพแบน เพิ่มมิติด้วย V-flat ข้างหนึ่ง หรือรีเฟล็กใต้คาง", "Light comes from the whole sky above: faint shadows under the eyes · flat image; add depth with a V-flat on one side or a reflector under the chin"));
  if (r.ratio !== null) out.push(tr(`อัตราส่วนด้านสว่าง:ด้านเงา ${ratioText(r.ratio)}`, `Light-to-shadow ratio ${ratioText(r.ratio)}`));
  if (s.wb !== "auto") { const k = sunR ? sunKelvin(el) : SK.k; if (Math.abs(k - s.wb) > 1000) out.push(tr(`ไวต์บาลานซ์กล้อง ${s.wb}K ไม่ตรงสีแสง (~${k}K) ภาพจึง${s.wb > k ? "ออกส้ม" : "ออกฟ้า"}`, `Camera white balance ${s.wb}K doesn't match the light (~${k}K), so the image looks ${s.wb > k ? "orange" : "blue"}`)); }
  return out;
}

// ───────── รายการอุปกรณ์ (เอาไปจัดของก่อนถ่าย) ─────────

export function gearList(s: StudioSetup): { item: string; qty: number }[] {
  const m = new Map<string, number>();
  const add = (k: string, n = 1) => m.set(k, (m.get(k) ?? 0) + n);
  let stands = 0, booms = 0;
  for (const it of s.items) {
    if (it.kind === "light") {
      add(LIGHT_TYPES[it.type].gear);
      if (it.type !== "window" && it.mod !== "bare") add(modSpec(it).label);
      if (it.type !== "window") { if (it.h > 45 || (it.a === 0 && it.h > 35)) booms++; else stands++; }
      if (it.type === "window" && it.mod === "diff") add(tr("ผ้าม่านขาว/ผ้า Diffuser", "White curtain / diffuser"));
    } else {
      add(CONTROLS[it.kind].gear);
      if (it.kind === "flag") stands++;
      else if (it.kind !== "vflat") stands++;
    }
  }
  if (stands) add(tr("ขาตั้งไฟ", "Light stand"), stands);
  if (booms) add(tr("บูมอาร์ม / C-stand (ไฟเหนือหัว)", "Boom arm / C-stand (overhead light)"), booms);
  if (stands + booms) add(tr("ถุงทราย (กันขาล้ม)", "Sandbags (keep stands from tipping)"), stands + booms);
  if (s.location === "outdoor") add(tr("ร่มกันแดดให้ตัวแบบ (ระหว่างพัก)", "Sun umbrella for the subject (between shots)")); else add(BACKDROPS[s.backdrop].gear);
  if (s.subject === "bag") add(tr("โต๊ะถ่ายสินค้า", "Product shooting table"));
  if (s.items.some((i) => i.kind === "light" && i.type === "flash")) add(tr("ทริกเกอร์แฟลช (ใส่บนกล้อง)", "Flash trigger (on camera)"));
  return [...m.entries()].map(([item, qty]) => ({ item, qty }));
}

// ───────── สูตรไฟ Master Class ─────────

export type StudioRecipe = { key: string; label: string; group: "คน" | "สินค้า" | "อารมณ์ภาพ" | "กลางแจ้ง"; why: string; look: string; setup: Partial<StudioSetup> & { items: StudioItem[] } };

const L = (o: Partial<StudioLight> & Pick<StudioLight, "a" | "d">): StudioLight => ({ id: newId(), kind: "light", type: "cob", mod: "softbox", h: 30, power: 100, k: 5600, tilt: 0, ...o });
const C = (kind: ControlKind, a: number, d = 0.8): StudioControl => ({ id: newId(), kind, a, d });

export const RECIPES: (() => StudioRecipe)[] = [
  () => ({ key: "rembrandt", label: "Rembrandt", group: "คน", why: tr("ไฟหลักเฉียง ~45° และสูงกว่าหัว ~40° เงาจมูกไปบรรจบเงาแก้ม เกิด “สามเหลี่ยมแสง” ใต้ตาด้านมืด — ดูขรึม มีมิติ แบบภาพเขียนของ Rembrandt", "Key light ~45° to the side and ~40° above the head; the nose shadow meets the cheek shadow and leaves a “triangle of light” under the far eye — serious and sculpted, like Rembrandt's paintings"), look: tr("ดูสามเหลี่ยมแสงใต้ตาข้างที่มืด · ตาข้างนั้นต้องยังมีแววตา", "Look for the light triangle under the dark-side eye · that eye must still have a catchlight"), setup: { subject: "face", backdrop: "gray", items: [L({ a: 45, d: 1.2, h: 40 }), C("vflat", -75, 0.8)] } }),
  () => ({ key: "loop", label: "Loop", group: "คน", why: tr("ไฟหลักเฉียงน้อยกว่า Rembrandt (~30°) เงาจมูกเป็นวงเล็ก ๆ ชี้ลงมุมปาก ไม่แตะเงาแก้ม — สวยเป็นธรรมชาติ ใช้ได้กับเกือบทุกหน้า", "Key light less to the side than Rembrandt (~30°); the nose shadow is a small loop pointing to the mouth corner and doesn't touch the cheek shadow — natural and flattering on almost any face"), look: tr("เงาจมูกเป็นติ่งเล็ก ๆ เฉียงลง ไม่เชื่อมเงาแก้ม", "Small nose shadow angled down, not joined to the cheek shadow"), setup: { subject: "face", backdrop: "gray", items: [L({ mod: "octa", a: 30, d: 1.3, h: 30 }), C("refl-white", -55, 0.9)] } }),
  () => ({ key: "butterfly", label: "Butterfly (Paramount)", group: "คน", why: tr("Beauty dish ตรงหน้า สูงเหนือหัว เงาใต้จมูกเป็นรูปผีเสื้อ โหนกแก้มเด่น — งานบิวตี้/แฟชั่นคลาสสิก", "Beauty dish straight in front, above the head; a butterfly-shaped shadow under the nose and prominent cheekbones — classic beauty/fashion"), look: tr("เงาผีเสื้อใต้จมูกตรงกลาง · เงาใต้คางชัด", "Butterfly shadow centered under the nose · clear shadow under the chin"), setup: { subject: "face", backdrop: "gray", items: [L({ mod: "dish", a: 0, d: 1, h: 50 })] } }),
  () => ({ key: "clamshell", label: "Clamshell", group: "คน", why: tr("Butterfly + รีเฟล็ก/ไฟอ่อนใต้คาง ประกบเหมือนเปลือกหอย เปิดเงาใต้ตาและคาง ผิวเนียน แววตาสองจุด — บิวตี้ โฆษณาเครื่องสำอาง", "Butterfly plus a reflector/soft light under the chin like a clamshell; opens shadows under the eyes and chin, smooth skin, two catchlights — beauty and cosmetics ads"), look: tr("เงาใต้คางจางลง · แววตามีทั้งบนและล่าง", "Shadow under the chin fades · catchlights both top and bottom"), setup: { subject: "face", backdrop: "white", items: [L({ mod: "octa", a: 0, d: 1, h: 45 }), C("refl-silver", 0, 0.6)] } }),
  () => ({ key: "split", label: "Split", group: "คน", why: tr("ไฟข้าง 90° พอดี หน้าแบ่งครึ่งสว่าง-มืด — ดราม่า ลึกลับ ใช้กับภาพบุคลิกแข็ง", "Side light at exactly 90° splits the face into lit and dark halves — dramatic, mysterious, for strong characters"), look: tr("เส้นแบ่งแสงผ่านกลางจมูก", "The light/shadow line runs down the middle of the nose"), setup: { subject: "face", backdrop: "black", ambient: 0, items: [L({ mod: "grid", a: 90, d: 1, h: 10 }), C("vflat", -90, 0.7)] } }),
  () => ({ key: "broad", label: "Broad light", group: "คน", why: tr("หันหน้าเฉียง แล้วส่องไฟฝั่งแก้มที่หันเข้ากล้อง (ด้านกว้าง) — หน้าดูกว้าง สว่าง เปิดเผย", "Face turned at an angle, light on the cheek facing the camera (broad side) — the face looks wider, brighter, open"), look: tr("แก้มฝั่งใกล้กล้องสว่าง", "The cheek nearest the camera is lit"), setup: { subject: "face", camA: 25, backdrop: "gray", items: [L({ a: 60, d: 1.3, h: 30 })] } }),
  () => ({ key: "short", label: "Short light", group: "คน", why: tr("หันหน้าเฉียง ส่องไฟฝั่งแก้มที่หันออกจากกล้อง (ด้านแคบ) — หน้าดูเรียว มีมิติ ช่างภาพบุคคลใช้บ่อยที่สุด", "Face turned at an angle, light on the cheek turned away from the camera (short side) — slimmer face with depth; the most used portrait setup"), look: tr("แก้มฝั่งใกล้กล้องอยู่ในเงา", "The cheek nearest the camera is in shadow"), setup: { subject: "face", camA: 25, backdrop: "gray", items: [L({ a: -15, d: 1.3, h: 30 })] } }),
  () => ({ key: "three-point", label: tr("3 จุด (สัมภาษณ์)", "3-point (interview)"), group: "คน", why: tr("ไฟหลัก (key) + ไฟเสริมเบา ๆ ฝั่งตรงข้าม (fill ~1/3) + ไฟหลังส่องขอบ (rim) แยกคนออกจากฉาก — สูตรพื้นฐานงานสัมภาษณ์/วิดีโอ", "Key light + a weak fill on the opposite side (~1/3) + a back light for a rim that separates the person from the background — the basic interview/video setup"), look: tr("ขอบผม/ไหล่มีเส้นสว่าง แยกจากฉากหลัง", "A bright line on the hair/shoulders separates the subject from the background"), setup: { subject: "half", backdrop: "gray", items: [L({ a: 40, d: 1.5, h: 30 }), L({ type: "panel", mod: "umbrella", a: -45, d: 2, h: 10, power: 45 }), L({ type: "tube", mod: "bare", a: 150, d: 1.4, h: 30, power: 80 })] } }),
  () => ({ key: "high-key", label: "High-key", group: "อารมณ์ภาพ", why: tr("ไฟนุ่มหน้าใหญ่ + ไฟยิงฉากขาวให้สว่างกว่าตัวแบบ ~1 สต็อป เงาน้อยมาก — สดใส สะอาด โฆษณา/อีคอมเมิร์ซ", "Large soft front light + lights on the white background ~1 stop brighter than the subject, very few shadows — bright, clean ads and e-commerce"), look: tr("ฉากหลังขาวสนิทไม่เป็นเทา · เงาบนตัวแบบจาง", "Pure white background (not gray) · faint shadows on the subject"), setup: { subject: "half", backdrop: "white", bgDist: 1, ambient: 0.3, items: [L({ mod: "octa", a: 15, d: 1.6, h: 25 }), L({ type: "panel", mod: "umbrella", a: -30, d: 1.8, h: 10, power: 70 }), L({ mod: "bare", a: 160, d: 1.3, h: 10, power: 80 }), L({ mod: "bare", a: -160, d: 1.3, h: 10, power: 80 })] } }),
  () => ({ key: "low-key", label: "Low-key", group: "อารมณ์ภาพ", why: tr("ไฟดวงเดียวลำแคบ (grid) ปิดไฟห้อง ฉากดำ + V-flat ดำด้านเงา — ส่วนใหญ่ของภาพมืด ดึงสายตาไปจุดเดียว หรู ลึกลับ", "One narrow-beam light (grid), room lights off, black background + black V-flat on the shadow side — most of the frame is dark, leading the eye to one spot; luxurious, mysterious"), look: tr("ด้านเงาดำสนิท · ฉากหลังไม่มีแสงหก", "Shadow side pure black · no spill on the background"), setup: { subject: "half", backdrop: "black", bgDist: 2.5, ambient: 0, items: [L({ mod: "grid", a: 70, d: 1, h: 35 }), C("vflat", -70, 0.7)] } }),
  () => ({ key: "rim", label: tr("Rim / ขอบสว่าง", "Rim light"), group: "อารมณ์ภาพ", why: tr("Strip box สองดวงหลังตัวแบบซ้าย-ขวา เกิดเส้นสว่างตามขอบ ตัดจากฉากมืด — ภาพกีฬา/รถ/สินค้าโชว์ทรง", "Two strip lights behind the subject left and right create bright edges against a dark background — sports, cars, product shapes"), look: tr("เส้นขอบสว่างสองข้าง กลางตัวมืด", "Bright edges on both sides, dark middle"), setup: { subject: "half", backdrop: "black", ambient: 0, items: [L({ type: "tube", mod: "bare", a: 140, d: 1.2, h: 20 }), L({ type: "tube", mod: "bare", a: -140, d: 1.2, h: 20 })] } }),
  () => ({ key: "window", label: tr("แสงหน้าต่าง", "Window light"), group: "อารมณ์ภาพ", why: tr("หน้าต่างด้านข้างคือซอฟต์บ็อกซ์ใหญ่ฟรี + รีเฟล็กขาวเปิดเงาฝั่งตรงข้าม — ภาพไลฟ์สไตล์ อบอุ่น เป็นธรรมชาติ", "A side window is a big free softbox + a white reflector to open the opposite shadow — warm, natural lifestyle pictures"), look: tr("แสงไล่จากฝั่งหน้าต่างไปเงานุ่ม · แววตาเป็นกรอบหน้าต่าง", "Light falls off from the window side into soft shadow · the catchlight shows a window frame"), setup: { subject: "half", backdrop: "white", ambient: 0.25, items: [L({ type: "window", mod: "window", a: 75, d: 1.2, h: 15, k: 6000 }), C("refl-white", -70, 0.9)] } }),
  () => ({ key: "bg-light", label: tr("ไฟส่องฉาก", "Background light"), group: "อารมณ์ภาพ", why: tr("ไฟดวงเล็กวางหลังตัวแบบ หันหัวไปที่ฉาก ทำวงแสงหลังศีรษะ — ฉากเทากลายเป็นไล่แสงสวย ตัวแบบแยกจากฉากชัด ไม่โดนตัวแบบ", "A small light behind the subject aimed at the backdrop makes a glow behind the head — a gray backdrop becomes a nice gradient and the subject separates clearly, without the light hitting them"), look: tr("วงแสงบนฉากหลังหลังศีรษะ · ตัวแบบไม่สว่างขึ้น", "A pool of light on the backdrop behind the head · the subject doesn't get brighter"), setup: { subject: "half", backdrop: "gray", bgDist: 1.4, items: [L({ mod: "octa", a: 35, d: 1.3, h: 30 }), C("refl-white", -55, 0.9), L({ mod: "grid", a: 180, d: 0.6, h: -10, power: 70, aim: "bg" })] } }),
  () => ({ key: "teal-orange", label: tr("สองสี (ลุคหนัง)", "Two-color (film look)"), group: "อารมณ์ภาพ", why: tr("ไฟหลักอุ่น 3200K + ไฟขอบเย็น 6500K แล้วตั้งไวต์บาลานซ์ 4300K — ผิวอุ่นตัดกับเงาเย็น แบบภาพยนตร์", "Warm 3200K key + cool 6500K rim with white balance at 4300K — warm skin against cool shadows, the movie look"), look: tr("ฝั่งหน้าอุ่นส้ม · ขอบหลังฟ้า", "Warm orange front · blue edge at the back"), setup: { subject: "half", backdrop: "black", ambient: 0, wb: 4300, items: [L({ a: 40, d: 1.3, h: 25, k: 3200 }), L({ type: "tube", mod: "bare", a: -145, d: 1.3, h: 20, k: 6500, power: 80 })] } }),
  () => ({ key: "gloss-gradient", label: tr("สินค้าเงา · ไล่แสง", "Glossy product · gradient"), group: "สินค้า", why: tr("ผ้า diffuser ใหญ่สองข้าง สินค้าเงาสะท้อนเป็นแถบไล่ระดับ (gradient) บอกทรงโค้ง · ไม่มีไฟด้านหน้า กลางสินค้าจึงดำสะอาด ไม่มีจุดจ้า + Flag ด้านหลังกันแสงหกโดนฉาก — หลักถ่ายหนังเงา/ขวด/โลหะ", "Two big diffusers at the sides: a glossy product reflects them as gradient bands that show its curves · no front light, so the middle stays clean black with no hot spot + a flag behind stops spill on the background — the method for glossy leather/bottles/metal"), look: tr("แถบสะท้อนยาวนุ่มที่ขอบสองข้าง · กลางสินค้าไม่มีจุดจ้า", "Long soft reflections on both edges · no hot spot in the middle"), setup: { subject: "bag", bag: { shape: "tote", material: "gloss", color: "#1c1c1c" }, backdrop: "gray", items: [L({ type: "panel", mod: "diff", a: -75, d: 1, h: 20, power: 90 }), L({ type: "panel", mod: "diff", a: 75, d: 1, h: 20, power: 70 }), C("flag", 150, 0.9)] } }),
  () => ({ key: "white-product", label: tr("สินค้าบนฉากขาว", "Product on white"), group: "สินค้า", why: tr("ไฟนุ่มด้านบนเฉียงส่องสินค้า + ไฟสองดวงยิงฉากขาวให้ขาวสนิท (ตัดพื้นหลังง่าย) — ภาพหน้าร้านออนไลน์", "Soft light from above at an angle on the product + two lights on the white background to make it pure white (easy to cut out) — online store pictures"), look: tr("ฉากขาวไม่มีเทา · เงาใต้สินค้านุ่มบาง ๆ", "White background with no gray · thin soft shadow under the product"), setup: { subject: "bag", bag: { shape: "cross", material: "matte", color: "#7a3b16" }, backdrop: "white", bgDist: 1, items: [L({ mod: "octa", a: 25, d: 1.2, h: 45 }), C("refl-white", -60, 0.7), L({ mod: "bare", a: 165, d: 1, h: 10, power: 70 }), L({ mod: "bare", a: -165, d: 1, h: 10, power: 70 })] } }),
  () => ({ key: "golden-back", label: tr("ย้อนแสงยามเย็น", "Golden-hour backlight"), group: "กลางแจ้ง", why: tr("แดดเย็น (golden hour) อยู่หลังตัวแบบ ขอบผม/ไหล่เรืองแสงสีทอง + รีเฟล็กขาวด้านหน้าเปิดหน้าไม่ให้มืด — ภาพพรีเวดดิ้ง/ไลฟ์สไตล์ยอดนิยม", "Evening sun (golden hour) behind the subject makes hair/shoulders glow gold + a white reflector in front keeps the face from going dark — a favorite for pre-wedding/lifestyle"), look: tr("ขอบผมเป็นเส้นทอง · หน้ายังสว่างพอจากรีเฟล็ก", "Gold line on the hair · face still bright from the reflector"), setup: { subject: "half", location: "outdoor", sun: { time: 17.5, az: 160, sky: "clear" }, items: [C("refl-white", -15, 0.9)] } }),
  () => ({ key: "noon-scrim", label: tr("แดดเที่ยง + สกริม", "Noon sun + scrim"), group: "กลางแจ้ง", why: tr("แดดเที่ยงอยู่บนหัว เงาใต้ตาเข้ม (ตาโบ๋) → ขึงสกริมเหนือหัวกรองแดดให้นุ่ม แล้วใช้รีเฟล็กเติมหน้า — แก้ปัญหาถ่ายกลางแจ้งตอนเที่ยง", "Noon sun overhead gives dark eye shadows (raccoon eyes) → stretch a scrim overhead to soften the sun, then fill the face with a reflector — the fix for shooting outdoors at noon"), look: tr("เงาใต้ตาจางลงมาก ผิวเนียน · ลองเอาสกริมออกเทียบ", "Eye shadows fade a lot, smooth skin · try removing the scrim to compare"), setup: { subject: "face", location: "outdoor", sun: { time: 12, az: 30, sky: "clear" }, items: [C("scrim", 15, 0.7), C("refl-white", -35, 0.8)] } }),
  () => ({ key: "shade-refl", label: tr("ใต้ร่มไม้ + รีเฟล็ก", "Open shade + reflector"), group: "กลางแจ้ง", why: tr("หลบแดดเข้าร่ม แสงนุ่มจากฝั่งฟ้าเปิด + รีเฟล็กเงินดึงแสงแดดข้างนอกเข้ามาทำแววตาและมิติ — วิธีง่ายสุดเวลาแดดแรง", "Step into the shade for soft light from the open sky + a silver reflector bounces the sun in for catchlights and depth — the easiest trick when the sun is strong"), look: tr("แสงนุ่ม มีแววตาจากรีเฟล็ก · สีออกฟ้านิด ๆ", "Soft light with a catchlight from the reflector · slightly blue"), setup: { subject: "half", location: "outdoor", sun: { time: 14, az: 60, sky: "shade" }, items: [C("refl-silver", 40, 0.9)] } }),
  () => ({ key: "overcast", label: tr("ฟ้าครึ้ม", "Overcast"), group: "กลางแจ้ง", why: tr("เมฆหนาทั้งฟ้า = ซอฟต์บ็อกซ์ยักษ์ แสงนุ่มทั่วตัว ไม่มีเงาแข็ง — แต่ภาพแบน จึงวาง V-flat ดำข้างหนึ่งดึงเงากลับมาให้มีมิติ", "Thick cloud over the whole sky = a giant softbox, soft everywhere with no hard shadows — but flat, so a black V-flat on one side brings the shadow back for depth"), look: tr("แสงนุ่มทั่ว · ข้างที่มี V-flat เข้มกว่า", "Soft overall · the V-flat side is darker"), setup: { subject: "face", location: "outdoor", sun: { time: 10, az: 0, sky: "overcast" }, items: [C("vflat", -80, 0.8)] } }),
  () => ({ key: "texture", label: tr("โชว์ผิวสัมผัส", "Show texture"), group: "สินค้า", why: tr("ไฟแข็งเฉียงต่ำเลียผิว (grazing light) เงาเม็ดหนัง/ลายผ้าเด่น — ใช้โชว์วัสดุ งานคราฟต์", "Hard light at a low grazing angle skims the surface so leather grain / fabric weave stands out — for showing materials and craft"), look: tr("เห็นลาย/รอยตะเข็บชัด ด้านหนึ่งมืด", "Texture and stitching clearly visible, one side dark"), setup: { subject: "bag", bag: { shape: "cross", material: "fabric", color: "#2f4a6b" }, backdrop: "black", ambient: 0, items: [L({ mod: "barn", a: 85, d: 1.2, h: 10 }), C("refl-white", -60, 0.7)] } }),
];

/** สร้างชุดไฟจากสูตร (ได้ id ใหม่ทุกครั้ง) */
export function applyRecipe(r: StudioRecipe, base: StudioSetup): StudioSetup {
  const d = defaultSetup();
  return cleanSetup({ ...base, camA: 0, camH: d.camH, wb: "auto", ambient: d.ambient, bgDist: d.bgDist, location: d.location, sun: d.sun, pose: d.pose, ...r.setup, bag: r.setup.bag ?? base.bag, items: r.setup.items.map((i) => ({ ...i, id: newId() })) });
}
