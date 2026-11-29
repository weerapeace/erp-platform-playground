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
 */

export type LightType = "cob" | "panel" | "tube" | "flash" | "window";
export type ModifierKey = "bare" | "softbox" | "strip" | "octa" | "umbrella" | "dish" | "grid" | "snoot" | "barn" | "diff" | "window";
export type ControlKind = "refl-white" | "refl-silver" | "refl-gold" | "vflat" | "flag" | "scrim";
export type SkyKind = "clear" | "thin" | "overcast" | "shade";
export type SubjectKind = "bag" | "face" | "half" | "full";
export type BagShape = "tote" | "cross" | "round";
export type BagMaterial = "gloss" | "matte" | "fabric";
export type Backdrop = "white" | "gray" | "black" | "blue" | "grad" | "brick" | "wood" | "concrete";

/** ไฟหนึ่งดวง · a = มุมรอบตัวแบบ (0 = ข้างกล้อง · + = ขวาของภาพ · ±180 = หลังตัวแบบ) · d = ระยะ (ม.) · h = มุมสูง (องศา, + = สูงกว่าตัวแบบ)
 *  tilt = เอียงหัวไฟขึ้น/ลงจากจุดเล็งตัวแบบ (องศา · + = เงยขึ้น) → ตัวแบบไปอยู่ขอบลำแสง (feathering) แสงอ่อนลง/นุ่มขึ้น ฉากหลังได้แสงต่างไป */
export type StudioLight = { id: string; kind: "light"; type: LightType; mod: ModifierKey; a: number; d: number; h: number; power: number; k: number; tilt: number };
/** ตัวคุมแสง (รีเฟล็ก / V-flat / Flag) · วางด้วย a, d แบบเดียวกับไฟ */
export type StudioControl = { id: string; kind: ControlKind; a: number; d: number };
export type StudioItem = StudioLight | StudioControl;

export type StudioSetup = {
  subject: SubjectKind;
  bag: { shape: BagShape; material: BagMaterial; color: string };
  skin: "light" | "tan" | "deep";
  backdrop: Backdrop;
  bgDist: number;        // ระยะตัวแบบ → ฉากหลัง (ม.)
  lens: number;          // ทางยาวโฟกัส (มม.)
  camA: number;          // ตำแหน่งกล้องรอบตัวแบบ (องศา) · 0 = ตรงหน้า
  camH: number;          // มุมกล้องสูง/ต่ำ (องศา)
  wb: "auto" | number;   // ไวต์บาลานซ์กล้อง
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
  items: StudioItem[];
};

export const F_LIST = [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22] as const;
export const SHUTTER_LIST = [15, 30, 60, 125, 250, 500, 1000, 2000] as const;   // ตัวหาร (1/x วินาที)
export const ISO_LIST = [100, 200, 400, 800, 1600, 3200, 6400] as const;
export const VIDEO_SHUTTER = 50;
/** ท่าสำเร็จ (เทียบกับทิศกล้อง) */
export const POSES: { key: string; label: string; turn: number; head: number; nod: number; note: string }[] = [
  { key: "front", label: "ตรง", turn: 0, head: 0, nod: 0, note: "หันตรงกล้อง" },
  { key: "q34", label: "เฉียง 3/4", turn: 35, head: -12, nod: 0, note: "หันตัวเฉียง หน้ากลับมาหากล้องนิดหน่อย — ท่าถ่ายบุคคลยอดนิยม" },
  { key: "profile", label: "ด้านข้าง", turn: 90, head: 0, nod: 0, note: "เห็นหน้าครึ่งเดียว (profile)" },
  { key: "chin", label: "เชิดคาง", turn: 15, head: 0, nod: 10, note: "เงยหน้านิด ๆ ไฟสูงเข้าตาง่ายขึ้น" },
];

// ───────── ตารางอุปกรณ์ ─────────

/** output = ความแรงเทียบ COB 100% ไฟเปล่า ที่ 1 ม. */
export const LIGHT_TYPES: Record<LightType, { label: string; output: number; k: number; note: string; gear: string }> = {
  cob: { label: "ไฟ COB", output: 1, k: 5600, note: "ไฟ LED ดวงเดียวแรง ๆ ใส่ตัวปรับแสงได้ทุกแบบ — ไฟหลักยอดนิยม", gear: "ไฟ COB (หัว Bowens)" },
  panel: { label: "LED panel", output: 0.45, k: 5600, note: "แผงไฟแบน แสงกึ่งนุ่มในตัว ไม่ค่อยแรง เหมาะเป็นไฟเสริม", gear: "ไฟ LED panel" },
  tube: { label: "ไฟแท่ง (Tube)", output: 0.25, k: 5600, note: "ไฟแท่งยาว ใช้ทำแสงขอบ/แถบสะท้อนยาวบนสินค้าเงา หรือเป็นไฟในเฟรม", gear: "ไฟแท่ง LED tube" },
  flash: { label: "แฟลชสตูดิโอ", output: 2.5, k: 5500, note: "แรงมากแต่วาบเดียว หยุดการเคลื่อนไหวได้ — ดูผลจริงต้องกดถ่าย (ไฟนำทางช่วยเล็ง)", gear: "แฟลชสตูดิโอ + ทริกเกอร์" },
  window: { label: "แสงหน้าต่าง", output: 1.3, k: 5600, note: "แสงธรรมชาติจากหน้าต่าง ใหญ่และนุ่ม แต่ความแรง/สีเปลี่ยนตามเวลาและอากาศ", gear: "หน้าต่าง (+ ผ้าม่านขาวถ้าแดดแรง)" },
};

/** size = ขนาดหน้าแสง (ม.) · eff = แสงที่เหลือหลังผ่านตัวปรับแสง · spread = ครึ่งมุมลำแสง (องศา) · shape = ทรงจุดสะท้อน/แววตา */
export const MODIFIERS: Record<ModifierKey, { label: string; size: number; eff: number; spread: number; shape: "dot" | "rect" | "strip" | "round" | "ring" | "window"; note: string }> = {
  bare: { label: "ไฟเปล่า", size: 0.1, eff: 1, spread: 60, shape: "dot", note: "แสงแข็งสุด เงาคม จุดสะท้อนเล็กจ้า" },
  softbox: { label: "Softbox 60×90", size: 0.8, eff: 0.5, spread: 50, shape: "rect", note: "กล่องผ้า แสงนุ่ม คุมทิศได้ดี แววตาเป็นสี่เหลี่ยม" },
  strip: { label: "Strip box 30×120", size: 0.6, eff: 0.45, spread: 45, shape: "strip", note: "ซอฟต์บ็อกซ์ยาวแคบ — ทำแสงขอบ (rim) และแถบสะท้อนยาวบนของเงา" },
  octa: { label: "Octa 120", size: 1.2, eff: 0.45, spread: 55, shape: "round", note: "ซอฟต์บ็อกซ์แปดเหลี่ยมใหญ่ นุ่มมาก แววตากลมเป็นธรรมชาติ — ถ่ายคนยอดนิยม" },
  umbrella: { label: "ร่มทะลุ", size: 1, eff: 0.55, spread: 75, shape: "round", note: "ราคาถูก นุ่ม แต่แสงกระจายทั่วห้อง คุมยาก" },
  dish: { label: "Beauty dish", size: 0.55, eff: 0.7, spread: 40, shape: "ring", note: "จานสะท้อน แสงกึ่งแข็ง คมชัดแต่ไม่กระด้าง — งานบิวตี้/แฟชั่น" },
  grid: { label: "Softbox + Grid", size: 0.7, eff: 0.4, spread: 22, shape: "rect", note: "ตาข่ายหน้าซอฟต์บ็อกซ์ แสงยังนุ่มแต่ลำแคบ ไม่หกโดนฉากหลัง" },
  snoot: { label: "Snoot", size: 0.05, eff: 0.3, spread: 8, shape: "dot", note: "กรวยบีบลำแสงเป็นวงเล็ก ส่องเฉพาะจุด" },
  barn: { label: "Barn doors", size: 0.15, eff: 0.9, spread: 30, shape: "dot", note: "บานพับ 4 ด้าน ตัดขอบลำแสงไม่ให้โดนที่ไม่ต้องการ" },
  diff: { label: "ผ้า Diffuser 1.5 ม.", size: 1.5, eff: 0.4, spread: 70, shape: "rect", note: "ผ้าขาวขึงหน้าไฟ ทำแหล่งแสงใหญ่มาก — ไล่แสงเนียนบนสินค้าเงา" },
  window: { label: "บานหน้าต่าง", size: 1.6, eff: 1, spread: 80, shape: "window", note: "หน้าต่างคือซอฟต์บ็อกซ์ธรรมชาติ แววตาเห็นเป็นกรอบหน้าต่าง" },
};

export const CONTROLS: Record<ControlKind, { label: string; albedo: number; k: number | null; note: string; gear: string }> = {
  "refl-white": { label: "รีเฟล็กขาว", albedo: 0.28, k: null, note: "สะท้อนแสงนุ่ม ๆ กลับเข้าด้านเงา เปิดเงาให้อ่อนลงแบบธรรมชาติ", gear: "รีเฟล็กขาว (หรือโฟมบอร์ดขาว)" },
  "refl-silver": { label: "รีเฟล็กเงิน", albedo: 0.45, k: null, note: "สะท้อนแรงและคมกว่าขาว เพิ่มประกาย", gear: "รีเฟล็กเงิน" },
  "refl-gold": { label: "รีเฟล็กทอง", albedo: 0.4, k: 3000, note: "สะท้อนแสงอุ่นออกทอง ผิวดูสุขภาพดี — ใช้น้อย ๆ", gear: "รีเฟล็กทอง" },
  vflat: { label: "V-flat ดำ", albedo: -0.1, k: null, note: "แผ่นดำ (negative fill) ดูดแสงสะท้อนในห้อง ด้านเงาเข้มขึ้น ภาพมีมิติ", gear: "V-flat ดำ (โฟมบอร์ดดำพับ)" },
  flag: { label: "Flag", albedo: 0, k: null, note: "แผ่นทึบบังแสงเฉพาะทาง — กันแสงหกโดนฉากหลัง/เลนส์", gear: "Flag ผ้าดำ + ขาตั้ง C-stand" },
  scrim: { label: "สกริม (ผ้ากรองแสง)", albedo: 0, k: null, note: "ผ้าขาวบางขึงระหว่างแสงกับตัวแบบ — แดดจัดกลายเป็นแสงนุ่ม เงาจาง (มืดลง ~1.5 สต็อป)", gear: "สกริม/ผ้ากรองแสง 1.8×1.8 ม. + ขาตั้ง" },
};

/** สภาพฟ้า: direct = แดดตรง (เทียบ COB) · soft = ความนุ่มของแดด · sky = แสงจากฟ้า (นุ่มมาก) · k = สีแสงฟ้า */
export const SKIES: Record<SkyKind, { label: string; direct: number; soft: number; sky: number; k: number; note: string }> = {
  clear: { label: "แดดจัด", direct: 4, soft: 0.03, sky: 0.45, k: 7500, note: "ดวงอาทิตย์ = แหล่งแสงเล็กมาก (อยู่ไกล) เงาคมเข้ม" },
  thin: { label: "เมฆบาง", direct: 2, soft: 0.45, sky: 0.6, k: 7000, note: "เมฆเป็นผ้ากรองธรรมชาติ แดดนุ่มลง เงายังเห็นทิศ" },
  overcast: { label: "ครึ้มฟ้า", direct: 0, soft: 1, sky: 1.3, k: 6500, note: "ทั้งฟ้าเป็นซอฟต์บ็อกซ์ยักษ์ แสงนุ่มทั่ว ภาพแบน สีออกฟ้า" },
  shade: { label: "ใต้ร่มไม้", direct: 0, soft: 1, sky: 0.7, k: 7000, note: "แสงมาจากฝั่งฟ้าเปิด นุ่ม สีออกฟ้า" },
};
export const SUN_ID = "__sun";
/** มุมสูงดวงอาทิตย์ตามเวลา (ประเทศไทย เที่ยงสูง ~78°) */
export const sunElevation = (time: number) => Math.max(2, 78 * Math.sin((Math.PI * (time - 6)) / 12));
/** สีแดดตามมุมสูง: ใกล้ขอบฟ้า = ส้ม (golden hour) */
export const sunKelvin = (el: number) => (el < 8 ? 3000 : el < 18 ? 3800 : el < 30 ? 4800 : 5600);

/** rgb = สีเฉลี่ยของฉาก (ใช้คำนวณความสว่าง) · pattern = ลายที่วาด (ไม่มี = สีพื้น) · cyc = ฉากโค้งไร้รอยต่อพื้น-ผนัง (กระดาษ/ผ้า) */
export const BACKDROPS: Record<Backdrop, { label: string; rgb: [number, number, number]; pattern?: "grad" | "brick" | "wood" | "concrete"; cyc: boolean; gear: string }> = {
  white: { label: "ฉากขาว", rgb: [242, 242, 240], cyc: true, gear: "ฉากกระดาษขาว + ขาฉาก" },
  gray: { label: "ฉากเทา", rgb: [128, 128, 126], cyc: true, gear: "ฉากกระดาษเทา + ขาฉาก" },
  black: { label: "ฉากดำ", rgb: [22, 22, 22], cyc: true, gear: "ฉากกระดาษ/ผ้าดำ + ขาฉาก" },
  blue: { label: "ฉากน้ำเงิน", rgb: [52, 88, 140], cyc: true, gear: "ฉากกระดาษน้ำเงิน + ขาฉาก" },
  grad: { label: "ไล่เทา", rgb: [112, 112, 112], pattern: "grad", cyc: true, gear: "ฉากผ้าไล่เฉด (หรือฉากเทา + ไฟส่องฉากเฉพาะกลาง)" },
  brick: { label: "ผนังอิฐ", rgb: [150, 80, 60], pattern: "brick", cyc: false, gear: "ฉากพิมพ์ลายอิฐ / ผนังอิฐจริง" },
  wood: { label: "ไม้", rgb: [136, 92, 58], pattern: "wood", cyc: false, gear: "ฉากพิมพ์ลายไม้ / แผ่นไม้" },
  concrete: { label: "ปูนเปลือย", rgb: [152, 148, 142], pattern: "concrete", cyc: false, gear: "ฉากพิมพ์ลายปูน / ผนังปูน" },
};

export const SUBJECTS: Record<SubjectKind, { label: string; person: boolean }> = {
  bag: { label: "สินค้า (กระเป๋า)", person: false },
  face: { label: "คน · ใกล้ (หน้า)", person: true },
  half: { label: "คน · ครึ่งตัว", person: true },
  full: { label: "คน · เต็มตัว", person: true },
};
export const BAG_SHAPES: Record<BagShape, string> = { tote: "ทรงโท้ท (หูหิ้ว)", cross: "สะพายข้าง (ฝาพับ)", round: "ทรงกลม" };
export const BAG_MATERIALS: Record<BagMaterial, { label: string; gloss: number }> = {
  gloss: { label: "หนังเงา", gloss: 1 }, matte: { label: "หนังด้าน", gloss: 0.25 }, fabric: { label: "ผ้า", gloss: 0 },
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
  cob: "ไฟ COB ไม่มีบานหน้าต่าง",
  flash: "แฟลชไม่มีบานหน้าต่าง",
  panel: "แผงไฟ LED ไม่มีเมาท์ Bowens — ใส่ได้แค่โดมผ้า ตาข่าย บานพับ หรือผ้ากรองข้างหน้า",
  tube: "ไฟแท่งไม่มีเมาท์ Bowens — ใส่ได้แค่ตาข่าย (grid) หรือผ้ากรองข้างหน้า",
  window: "หน้าต่างใส่ตัวปรับแสงไม่ได้ — ปรับได้แค่ผ้าม่าน/ผ้ากรองแสง",
};
export const canUseMod = (type: LightType, mod: ModifierKey) => ALLOWED_MODS[type].includes(mod);
export const fitMod = (type: LightType, mod: ModifierKey): ModifierKey => (canUseMod(type, mod) ? mod : ALLOWED_MODS[type][0]);

type ModSpec = (typeof MODIFIERS)[ModifierKey];
/** สเปกตัวปรับแสงที่ใช้จริง (บางชนิดไฟ "ไฟเปล่า" หน้าตาไม่เหมือนกัน เช่น ไฟแท่ง = แถบยาว · แผงไฟ = แผ่นสี่เหลี่ยม) */
export function modSpec(l: { type: LightType; mod: ModifierKey }): ModSpec {
  const mod = fitMod(l.type, l.mod);
  if (l.type === "window") return mod === "diff" ? { ...MODIFIERS.diff, label: "ผ้าม่านขาว/ผ้ากรอง", size: 1.6 } : MODIFIERS.window;
  if (l.type === "tube") {
    if (mod === "bare") return { ...MODIFIERS.bare, label: "ไฟแท่งเปล่า", size: 0.45, spread: 65, shape: "strip", note: "แท่งยาว 1.2 ม. — แสงยาวแคบ จุดสะท้อนเป็นเส้น" };
    if (mod === "grid") return { ...MODIFIERS.grid, label: "ไฟแท่ง + Grid", size: 0.4, spread: 25, shape: "strip" };
  }
  if (l.type === "panel") {
    if (mod === "bare") return { ...MODIFIERS.bare, label: "แผงไฟเปล่า", size: 0.3, spread: 55, shape: "rect", note: "หน้าแผงกว้าง ~30 ซม. แสงกึ่งนุ่มในตัว" };
    if (mod === "softbox") return { ...MODIFIERS.softbox, label: "โดมผ้า (Softbox แผง)", size: 0.6 };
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
    backdrop: "gray", bgDist: 1.2, lens: 85, camA: 0, camH: 5, wb: "auto", ambient: 0.1,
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
      return [{ id, kind: "light", type, mod: fitMod(type, pick(it.mod, Object.keys(MODIFIERS) as ModifierKey[], "softbox")), a, d: dd, h: num(it.h, -40, 85, 20), power: num(it.power, 5, 100, 80), k: num(it.k, 2700, 7500, 5600), tilt: Math.round(num(it.tilt, -30, 30, 0)) }];
    }
    const kind = pick(it.kind, Object.keys(CONTROLS) as ControlKind[], "refl-white");
    return [{ id, kind, a, d: dd }];
  });
  return {
    subject: pick(o.subject, Object.keys(SUBJECTS) as SubjectKind[], d.subject),
    bag: { shape: pick(bag.shape, Object.keys(BAG_SHAPES) as BagShape[], d.bag.shape), material: pick(bag.material, Object.keys(BAG_MATERIALS) as BagMaterial[], d.bag.material), color: typeof bag.color === "string" && /^#[0-9a-f]{6}$/i.test(bag.color) ? bag.color : d.bag.color },
    skin: pick(o.skin, ["light", "tan", "deep"] as const, d.skin),
    backdrop: pick(o.backdrop, Object.keys(BACKDROPS) as Backdrop[], d.backdrop),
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
    const beam = beamAt(tilt, M.spread);              // เอียงหัวไฟ → ตัวแบบไปอยู่ขอบลำ
    const e0 = (out / (d * d)) * beam;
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
    const bgBeam = beamAt(Math.hypot(offPlan, offV), M.spread);
    const bgBlocked = flags.some((f) => { const [q1, q2] = flagSeg(f); return segCross(pos, bgPt, q1, q2); });
    const bgE = (out / Math.max(0.25, dB * dB)) * bgBeam * (bgBlocked ? 0.12 : 1);
    const apparent = M.size / d;
    const dir = lightDir(it, s.camA);
    // ขอบลำของตัวปรับแสงนุ่มกว่ากลางลำ (เทคนิค feathering) → นุ่มขึ้นนิดหน่อย
    lights.push({ id: it.id, dir, e: e0 * (blocked ? 0.06 : 1) * (scrimmed ? 0.45 : 1), soft: scrimmed ? Math.max(0.75, clamp01(apparent / 1.1)) : clamp01(apparent / 1.1 + (1 - beam) * 0.18), apparent: scrimmed ? Math.max(apparent, 1.2) : apparent, rgb: kelvinRgb(it.k), blocked, bgE: outdoor ? 0 : bgE, shape: scrimmed ? "rect" : M.shape, front: dir[2] > 0.1, beam, flash: it.type === "flash" });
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
  const fillFloor = Math.max(0, ((outdoor ? (sky?.e ?? 0) * 0.05 : s.ambient * 0.06) + totalE * 0.03) * (1 - Math.min(0.85, vflat * 0.7)));
  const wbRgb = s.wb === "auto" ? (outdoor && sky ? ([0, 1, 2].map((j) => (avgRgb[j] * totalE + sky.rgb[j] * sky.e * 0.6) / (totalE + sky.e * 0.6 || 1)) as [number, number, number]) : avgRgb) : kelvinRgb(s.wb);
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

/** กรอบภาพสูงกี่เมตร (เท่ากับจอ 3D) */
export function frameHeight(s: StudioSetup): number {
  if (s.subject === "bag") return (s.bag.shape === "tote" ? 0.3 : s.bag.shape === "cross" ? 0.2 : 0.26) * 2.3;
  return s.subject === "face" ? 0.42 : s.subject === "half" ? 0.95 : 2.05;
}
/** ระยะกล้อง→ตัวแบบ (ม.) — เลนส์ยาวต้องถอยไกลเพื่อให้ตัวแบบเต็มกรอบเท่าเดิม (เซนเซอร์ฟูลเฟรม สูง 24 มม.) */
export const subjectDistance = (s: StudioSetup) => (frameHeight(s) * s.lens) / 24;

export type CameraResult = {
  f: number; shutter: number; iso: number;
  ev: number;            // + = สว่างเกิน · − = มืด (สต็อป)
  mult: number;          // ตัวคูณความสว่างของภาพ (2^ev)
  blur: number;          // ฉากหลังเบลอ = สัดส่วนของความสูงภาพ (วงกลมพร่ามัว)
  noise: number;         // เม็ดน้อยส์ 0-1
  notes: string[];
};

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
  if (s.cam.mode === "auto") {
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
  const F = s.lens / 1000, u = Math.max(F * 2, subjectDistance(s)), bg = s.location === "outdoor" ? 8 : s.bgDist;
  const blur = ((F * F) / (f * (u - F))) * (bg / (u + bg)) / 0.024;
  const noise = Math.max(0, Math.min(1, Math.log2(iso / 800) / 3));
  const notes: string[] = [];
  if (evR > 0.4) notes.push(`ภาพสว่างเกิน ${evR.toFixed(1)} สต็อป — หรี่รูรับแสง (เลข f มากขึ้น) เร่งชัตเตอร์ หรือลด ISO`);
  else if (evR < -0.4) notes.push(`ภาพมืดไป ${Math.abs(evR).toFixed(1)} สต็อป — เปิดรูรับแสงกว้างขึ้น (เลข f น้อยลง) ชัตเตอร์ช้าลง หรือเพิ่ม ISO`);
  if (blur > 0.03) notes.push("ฉากหลังเบลอมาก (ระยะชัดตื้น) — รูรับแสงกว้าง + เลนส์ยาว + ตัวแบบห่างฉาก");
  if (iso >= 1600) notes.push(`ISO ${iso} มีเม็ดน้อยส์ — เพิ่มไฟหรือเปิดรูรับแสงแทนจะได้ภาพเนียนกว่า`);
  if (!video && cont > 0.5 && shutter < Math.min(125, s.lens)) notes.push(`ชัตเตอร์ 1/${shutter} ช้ากว่า 1/${Math.round(s.lens)} — ถือกล้องมือเปล่าภาพอาจสั่น ใช้ขาตั้งกล้อง`);
  if (!video && cont < 0.95 && shutter > 250) notes.push(`แฟลชใช้ชัตเตอร์เร็วสุดราว 1/250 — 1/${shutter} ภาพจะมีแถบดำ (เกิน sync speed)`);
  if (video) notes.push("วิดีโอ 25fps: ชัตเตอร์ล็อก 1/50 (กฎ 180°) การเคลื่อนไหวดูเป็นธรรมชาติ — คุมความสว่างด้วยรูรับแสง ISO หรือ ND");
  return { f, shutter, iso, ev: evR, mult: Math.pow(2, Math.max(-4, Math.min(4, ev))), blur: Math.max(0, blur), noise, notes };
}

/** ผลแสงหลังใส่ค่ากล้อง (ภาพสว่าง/มืดตามจริง) — ใช้วาดจอกล้อง */
export function withCamera(r: StudioResult, c: CameraResult): StudioResult {
  return c.mult === 1 ? r : { ...r, exposure: r.exposure * c.mult, bgE: r.bgE * c.mult };
}

/** อ่านอัตราส่วนไฟเป็นภาษาคน · ต่างกันกี่สต็อป */
export function ratioText(ratio: number | null): string {
  if (ratio === null) return "ยังไม่มีไฟ";
  const stops = Math.log2(Math.max(1, ratio));
  const r = ratio < 1.25 ? "1:1" : `${ratio >= 10 ? Math.round(ratio) : ratio.toFixed(1)}:1`;
  const mood = ratio < 1.6 ? "แบนเรียบ (high-key/บิวตี้)" : ratio < 3 ? "นุ่มนวล ดูเป็นธรรมชาติ" : ratio < 6 ? "มีมิติ ดูหนักแน่น" : "ดราม่า (low-key)";
  return `${r} · ต่าง ${stops.toFixed(1)} สต็อป · ${mood}`;
}

// ───────── คำอธิบายผลอัตโนมัติ ─────────

export function explain(s: StudioSetup, r: StudioResult): string[] {
  const out: string[] = [];
  const key = r.lights.find((l) => l.id === r.keyId);
  if (s.location === "outdoor") return explainOutdoor(s, r);
  const keyItem = s.items.find((i) => i.id === r.keyId) as StudioLight | undefined;
  if (!key || !keyItem) return ["ยังไม่มีไฟในฉาก — กด “+ ไฟ” หรือเลือกสูตรไฟด้านบน"];
  const rel = ((keyItem.a - s.camA + 540) % 360) - 180, ar = Math.abs(rel);
  out.push(key.soft > 0.6 ? `ไฟหลักนุ่ม: ${modSpec(keyItem).label} ห่าง ${keyItem.d.toFixed(1)} ม. ดูใหญ่เมื่อเทียบตัวแบบ เงาจึงฟุ้ง ขอบไล่เนียน`
    : key.soft < 0.25 ? `ไฟหลักแข็ง: แหล่งแสงเล็กเมื่อเทียบระยะ เงาคม เห็นผิวสัมผัสชัด — อยากนุ่มขึ้น ใช้ตัวปรับแสงใหญ่ขึ้น หรือลากไฟเข้าใกล้`
      : "ไฟหลักกึ่งนุ่ม: เงายังเห็นทรงชัด แต่ขอบไม่คม");
  out.push(ar < 20 ? "ไฟหลักเกือบตรงกล้อง: สว่างทั่วแต่ภาพแบน มิติน้อย" : ar < 70 ? "ไฟหลักเฉียง: ด้านหนึ่งสว่าง อีกด้านมีเงา ภาพมีมิติ" : ar < 120 ? "ไฟหลักด้านข้าง: ครึ่งมืดครึ่งสว่าง เห็นผิวสัมผัสชัด" : "ไฟหลักอยู่หลังตัวแบบ: เหลือแต่ขอบสว่าง (rim) — ต้องมีไฟเสริมด้านหน้าถ้าอยากเห็นรายละเอียด");
  if (keyItem.h > 50) out.push("ไฟสูงมาก: เงาตกใต้คิ้ว/ใต้จมูกยาว ตาอาจดูลึก");
  else if (keyItem.h < -5) out.push("ไฟต่ำกว่าตัวแบบ: เงาย้อนขึ้นบน ดูน่ากลัวผิดธรรมชาติ (ไฟผี) — ปกติใช้แค่เป็นไฟเสริม");
  if (r.ratio !== null && r.lights.length) out.push(`อัตราส่วนด้านสว่าง:ด้านเงา ${ratioText(r.ratio)}`);
  if (key.beam < 0.97) out.push(`เอียงหัวไฟหลัก${keyItem.tilt > 0 ? "เงยขึ้น" : "ก้มลง"} ${Math.abs(keyItem.tilt)}° (feathering): ตัวแบบอยู่ขอบลำแสง ได้แสง ${Math.round(key.beam * 100)}% ของกลางลำ แต่นุ่มขึ้น${keyItem.tilt > 0 ? " และแสงไปโดนฉากหลังมากขึ้น" : " และฉากหลังมืดลง"}`);
  if (key.blocked) out.push("Flag บังทางไฟหลักอยู่ ตัวแบบจึงมืด — เลื่อน Flag ออกจากเส้นทางไฟ");
  const ks = s.items.filter((i): i is StudioLight => i.kind === "light").map((l) => l.k);
  if (ks.length > 1 && Math.max(...ks) - Math.min(...ks) > 1200) out.push("ไฟในฉากคนละสี: ฝั่งหนึ่งอุ่นอีกฝั่งเย็น — ตั้งใจทำได้ (ลุคหนัง) แต่ถ่ายสินค้าควรให้ทุกดวงสีเดียวกัน");
  if (s.wb !== "auto" && r.lights.length) { const avg = ks.reduce((a, b) => a + b, 0) / ks.length; if (Math.abs(avg - s.wb) > 1000) out.push(`ไวต์บาลานซ์กล้อง ${s.wb}K ไม่ตรงสีไฟ (~${Math.round(avg / 100) * 100}K) ภาพจึง${s.wb > avg ? "ออกส้ม" : "ออกฟ้า"}`); }
  const bgRel = r.bgE;
  if (s.backdrop !== "black" && bgRel < 0.15) out.push(`ฉากหลังมืดลงมาก: ตัวแบบห่างฉาก ${s.bgDist.toFixed(1)} ม. แสงไปไม่ถึง (ยิ่งห่างฉากยิ่งมืด) — อยากให้ฉากสว่าง เพิ่มไฟส่องฉาก`);
  if (s.subject === "bag" && s.bag.material === "gloss") out.push("หนังเงาสะท้อน “รูปทรงไฟ” ออกมาตรง ๆ — ตัวปรับแสงใหญ่ = แถบไล่แสงสวย · ไฟเปล่า = จุดจ้าเล็ก ๆ");
  return out;
}

function explainOutdoor(s: StudioSetup, r: StudioResult): string[] {
  const out: string[] = [];
  const SK = SKIES[s.sun.sky], el = r.sun?.el ?? sunElevation(s.sun.time);
  const rel = ((s.sun.az - s.camA + 540) % 360) - 180, ar = Math.abs(rel);
  const sunR = r.lights.find((l) => l.id === SUN_ID);
  out.push(`${SK.label}: ${SK.note}`);
  if (sunR) {
    if (r.sun?.scrim) out.push("สกริมกรองแดดอยู่: แดดจัดกลายเป็นแสงนุ่ม เงาจาง แต่มืดลง ~1.5 สต็อป (เปิดรูรับแสงกว้างขึ้น)");
    else if (sunR.blocked) out.push("Flag บังแดดอยู่ ตัวแบบอยู่ในเงา ได้แต่แสงฟ้า (นุ่ม สีออกฟ้า)");
    if (el > 60) out.push("แดดเที่ยงส่องจากบนหัว: เงาใต้ตา/ใต้จมูกเข้ม (ตาโบ๋) — ขึงสกริมเหนือหัว หรือพาเข้าร่ม");
    else if (el < 20) out.push(`แดด${s.sun.time < 12 ? "เช้า" : "เย็น"} (golden hour): มุมต่ำ แสงอุ่นส้ม เงายาว ผิวดูสวย — ช่วงเวลาทองของช่างภาพ`);
    out.push(ar > 120 ? "ย้อนแสง: ขอบผม/ไหล่เรืองแสง หน้าอยู่ในเงา — ใช้รีเฟล็กด้านหน้าเปิดหน้า และระวังแสงแฟลร์เข้าเลนส์"
      : ar < 45 ? "ตามแสง (แดดอยู่ข้างหลังกล้อง): สว่างทั่ว สีสด แต่ภาพแบน และตัวแบบมักหยีตา" : "แดดเฉียงข้าง: มีมิติ เงาด้านหนึ่งเข้ม — รีเฟล็กฝั่งเงาช่วยเปิดเงา");
  } else if (s.sun.sky === "shade") out.push("ไม่มีแดดตรง แสงมาจากฝั่งฟ้าเปิด — หันหน้าตัวแบบเข้าหาฝั่งฟ้าเปิด · ตั้ง WB ~7000K หรือรีเฟล็กทองเติมความอุ่น");
  else out.push("แสงมาจากทั้งฟ้าด้านบน: เงาใต้ตาจาง ๆ · ภาพแบน เพิ่มมิติด้วย V-flat ข้างหนึ่ง หรือรีเฟล็กใต้คาง");
  if (r.ratio !== null) out.push(`อัตราส่วนด้านสว่าง:ด้านเงา ${ratioText(r.ratio)}`);
  if (s.wb !== "auto") { const k = sunR ? sunKelvin(el) : SK.k; if (Math.abs(k - s.wb) > 1000) out.push(`ไวต์บาลานซ์กล้อง ${s.wb}K ไม่ตรงสีแสง (~${k}K) ภาพจึง${s.wb > k ? "ออกส้ม" : "ออกฟ้า"}`); }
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
      if (it.type === "window" && it.mod === "diff") add("ผ้าม่านขาว/ผ้า Diffuser");
    } else {
      add(CONTROLS[it.kind].gear);
      if (it.kind === "flag") stands++;
      else if (it.kind !== "vflat") stands++;
    }
  }
  if (stands) add("ขาตั้งไฟ", stands);
  if (booms) add("บูมอาร์ม / C-stand (ไฟเหนือหัว)", booms);
  if (stands + booms) add("ถุงทราย (กันขาล้ม)", stands + booms);
  if (s.location === "outdoor") add("ร่มกันแดดให้ตัวแบบ (ระหว่างพัก)"); else add(BACKDROPS[s.backdrop].gear);
  if (s.subject === "bag") add("โต๊ะถ่ายสินค้า");
  if (s.items.some((i) => i.kind === "light" && i.type === "flash")) add("ทริกเกอร์แฟลช (ใส่บนกล้อง)");
  return [...m.entries()].map(([item, qty]) => ({ item, qty }));
}

// ───────── สูตรไฟ Master Class ─────────

export type StudioRecipe = { key: string; label: string; group: "คน" | "สินค้า" | "อารมณ์ภาพ" | "กลางแจ้ง"; why: string; look: string; setup: Partial<StudioSetup> & { items: StudioItem[] } };

const L = (o: Partial<StudioLight> & Pick<StudioLight, "a" | "d">): StudioLight => ({ id: newId(), kind: "light", type: "cob", mod: "softbox", h: 30, power: 100, k: 5600, tilt: 0, ...o });
const C = (kind: ControlKind, a: number, d = 0.8): StudioControl => ({ id: newId(), kind, a, d });

export const RECIPES: (() => StudioRecipe)[] = [
  () => ({ key: "rembrandt", label: "Rembrandt", group: "คน", why: "ไฟหลักเฉียง ~45° และสูงกว่าหัว ~40° เงาจมูกไปบรรจบเงาแก้ม เกิด “สามเหลี่ยมแสง” ใต้ตาด้านมืด — ดูขรึม มีมิติ แบบภาพเขียนของ Rembrandt", look: "ดูสามเหลี่ยมแสงใต้ตาข้างที่มืด · ตาข้างนั้นต้องยังมีแววตา", setup: { subject: "face", backdrop: "gray", items: [L({ a: 45, d: 1.2, h: 40 }), C("vflat", -75, 0.8)] } }),
  () => ({ key: "loop", label: "Loop", group: "คน", why: "ไฟหลักเฉียงน้อยกว่า Rembrandt (~30°) เงาจมูกเป็นวงเล็ก ๆ ชี้ลงมุมปาก ไม่แตะเงาแก้ม — สวยเป็นธรรมชาติ ใช้ได้กับเกือบทุกหน้า", look: "เงาจมูกเป็นติ่งเล็ก ๆ เฉียงลง ไม่เชื่อมเงาแก้ม", setup: { subject: "face", backdrop: "gray", items: [L({ mod: "octa", a: 30, d: 1.3, h: 30 }), C("refl-white", -55, 0.9)] } }),
  () => ({ key: "butterfly", label: "Butterfly (Paramount)", group: "คน", why: "Beauty dish ตรงหน้า สูงเหนือหัว เงาใต้จมูกเป็นรูปผีเสื้อ โหนกแก้มเด่น — งานบิวตี้/แฟชั่นคลาสสิก", look: "เงาผีเสื้อใต้จมูกตรงกลาง · เงาใต้คางชัด", setup: { subject: "face", backdrop: "gray", items: [L({ mod: "dish", a: 0, d: 1, h: 50 })] } }),
  () => ({ key: "clamshell", label: "Clamshell", group: "คน", why: "Butterfly + รีเฟล็ก/ไฟอ่อนใต้คาง ประกบเหมือนเปลือกหอย เปิดเงาใต้ตาและคาง ผิวเนียน แววตาสองจุด — บิวตี้ โฆษณาเครื่องสำอาง", look: "เงาใต้คางจางลง · แววตามีทั้งบนและล่าง", setup: { subject: "face", backdrop: "white", items: [L({ mod: "octa", a: 0, d: 1, h: 45 }), C("refl-silver", 0, 0.6)] } }),
  () => ({ key: "split", label: "Split", group: "คน", why: "ไฟข้าง 90° พอดี หน้าแบ่งครึ่งสว่าง-มืด — ดราม่า ลึกลับ ใช้กับภาพบุคลิกแข็ง", look: "เส้นแบ่งแสงผ่านกลางจมูก", setup: { subject: "face", backdrop: "black", ambient: 0, items: [L({ mod: "grid", a: 90, d: 1, h: 10 }), C("vflat", -90, 0.7)] } }),
  () => ({ key: "broad", label: "Broad light", group: "คน", why: "หันหน้าเฉียง แล้วส่องไฟฝั่งแก้มที่หันเข้ากล้อง (ด้านกว้าง) — หน้าดูกว้าง สว่าง เปิดเผย", look: "แก้มฝั่งใกล้กล้องสว่าง", setup: { subject: "face", camA: 25, backdrop: "gray", items: [L({ a: 60, d: 1.3, h: 30 })] } }),
  () => ({ key: "short", label: "Short light", group: "คน", why: "หันหน้าเฉียง ส่องไฟฝั่งแก้มที่หันออกจากกล้อง (ด้านแคบ) — หน้าดูเรียว มีมิติ ช่างภาพบุคคลใช้บ่อยที่สุด", look: "แก้มฝั่งใกล้กล้องอยู่ในเงา", setup: { subject: "face", camA: 25, backdrop: "gray", items: [L({ a: -15, d: 1.3, h: 30 })] } }),
  () => ({ key: "three-point", label: "3 จุด (สัมภาษณ์)", group: "คน", why: "ไฟหลัก (key) + ไฟเสริมเบา ๆ ฝั่งตรงข้าม (fill ~1/3) + ไฟหลังส่องขอบ (rim) แยกคนออกจากฉาก — สูตรพื้นฐานงานสัมภาษณ์/วิดีโอ", look: "ขอบผม/ไหล่มีเส้นสว่าง แยกจากฉากหลัง", setup: { subject: "half", backdrop: "gray", items: [L({ a: 40, d: 1.5, h: 30 }), L({ type: "panel", mod: "umbrella", a: -45, d: 2, h: 10, power: 45 }), L({ type: "tube", mod: "bare", a: 150, d: 1.4, h: 30, power: 80 })] } }),
  () => ({ key: "high-key", label: "High-key", group: "อารมณ์ภาพ", why: "ไฟนุ่มหน้าใหญ่ + ไฟยิงฉากขาวให้สว่างกว่าตัวแบบ ~1 สต็อป เงาน้อยมาก — สดใส สะอาด โฆษณา/อีคอมเมิร์ซ", look: "ฉากหลังขาวสนิทไม่เป็นเทา · เงาบนตัวแบบจาง", setup: { subject: "half", backdrop: "white", bgDist: 1, ambient: 0.3, items: [L({ mod: "octa", a: 15, d: 1.6, h: 25 }), L({ type: "panel", mod: "umbrella", a: -30, d: 1.8, h: 10, power: 70 }), L({ mod: "bare", a: 160, d: 1.3, h: 10, power: 80 }), L({ mod: "bare", a: -160, d: 1.3, h: 10, power: 80 })] } }),
  () => ({ key: "low-key", label: "Low-key", group: "อารมณ์ภาพ", why: "ไฟดวงเดียวลำแคบ (grid) ปิดไฟห้อง ฉากดำ + V-flat ดำด้านเงา — ส่วนใหญ่ของภาพมืด ดึงสายตาไปจุดเดียว หรู ลึกลับ", look: "ด้านเงาดำสนิท · ฉากหลังไม่มีแสงหก", setup: { subject: "half", backdrop: "black", bgDist: 2.5, ambient: 0, items: [L({ mod: "grid", a: 70, d: 1, h: 35 }), C("vflat", -70, 0.7)] } }),
  () => ({ key: "rim", label: "Rim / ขอบสว่าง", group: "อารมณ์ภาพ", why: "Strip box สองดวงหลังตัวแบบซ้าย-ขวา เกิดเส้นสว่างตามขอบ ตัดจากฉากมืด — ภาพกีฬา/รถ/สินค้าโชว์ทรง", look: "เส้นขอบสว่างสองข้าง กลางตัวมืด", setup: { subject: "half", backdrop: "black", ambient: 0, items: [L({ type: "tube", mod: "bare", a: 140, d: 1.2, h: 20 }), L({ type: "tube", mod: "bare", a: -140, d: 1.2, h: 20 })] } }),
  () => ({ key: "window", label: "แสงหน้าต่าง", group: "อารมณ์ภาพ", why: "หน้าต่างด้านข้างคือซอฟต์บ็อกซ์ใหญ่ฟรี + รีเฟล็กขาวเปิดเงาฝั่งตรงข้าม — ภาพไลฟ์สไตล์ อบอุ่น เป็นธรรมชาติ", look: "แสงไล่จากฝั่งหน้าต่างไปเงานุ่ม · แววตาเป็นกรอบหน้าต่าง", setup: { subject: "half", backdrop: "white", ambient: 0.25, items: [L({ type: "window", mod: "window", a: 75, d: 1.2, h: 15, k: 6000 }), C("refl-white", -70, 0.9)] } }),
  () => ({ key: "teal-orange", label: "สองสี (ลุคหนัง)", group: "อารมณ์ภาพ", why: "ไฟหลักอุ่น 3200K + ไฟขอบเย็น 6500K แล้วตั้งไวต์บาลานซ์ 4300K — ผิวอุ่นตัดกับเงาเย็น แบบภาพยนตร์", look: "ฝั่งหน้าอุ่นส้ม · ขอบหลังฟ้า", setup: { subject: "half", backdrop: "black", ambient: 0, wb: 4300, items: [L({ a: 40, d: 1.3, h: 25, k: 3200 }), L({ type: "tube", mod: "bare", a: -145, d: 1.3, h: 20, k: 6500, power: 80 })] } }),
  () => ({ key: "gloss-gradient", label: "สินค้าเงา · ไล่แสง", group: "สินค้า", why: "ผ้า diffuser ใหญ่สองข้าง สินค้าเงาสะท้อนเป็นแถบไล่ระดับ (gradient) บอกทรงโค้ง · ไม่มีไฟด้านหน้า กลางสินค้าจึงดำสะอาด ไม่มีจุดจ้า + Flag ด้านหลังกันแสงหกโดนฉาก — หลักถ่ายหนังเงา/ขวด/โลหะ", look: "แถบสะท้อนยาวนุ่มที่ขอบสองข้าง · กลางสินค้าไม่มีจุดจ้า", setup: { subject: "bag", bag: { shape: "tote", material: "gloss", color: "#1c1c1c" }, backdrop: "gray", items: [L({ type: "panel", mod: "diff", a: -75, d: 1, h: 20, power: 90 }), L({ type: "panel", mod: "diff", a: 75, d: 1, h: 20, power: 70 }), C("flag", 150, 0.9)] } }),
  () => ({ key: "white-product", label: "สินค้าบนฉากขาว", group: "สินค้า", why: "ไฟนุ่มด้านบนเฉียงส่องสินค้า + ไฟสองดวงยิงฉากขาวให้ขาวสนิท (ตัดพื้นหลังง่าย) — ภาพหน้าร้านออนไลน์", look: "ฉากขาวไม่มีเทา · เงาใต้สินค้านุ่มบาง ๆ", setup: { subject: "bag", bag: { shape: "cross", material: "matte", color: "#7a3b16" }, backdrop: "white", bgDist: 1, items: [L({ mod: "octa", a: 25, d: 1.2, h: 45 }), C("refl-white", -60, 0.7), L({ mod: "bare", a: 165, d: 1, h: 10, power: 70 }), L({ mod: "bare", a: -165, d: 1, h: 10, power: 70 })] } }),
  () => ({ key: "golden-back", label: "ย้อนแสงยามเย็น", group: "กลางแจ้ง", why: "แดดเย็น (golden hour) อยู่หลังตัวแบบ ขอบผม/ไหล่เรืองแสงสีทอง + รีเฟล็กขาวด้านหน้าเปิดหน้าไม่ให้มืด — ภาพพรีเวดดิ้ง/ไลฟ์สไตล์ยอดนิยม", look: "ขอบผมเป็นเส้นทอง · หน้ายังสว่างพอจากรีเฟล็ก", setup: { subject: "half", location: "outdoor", sun: { time: 17.5, az: 160, sky: "clear" }, items: [C("refl-white", -15, 0.9)] } }),
  () => ({ key: "noon-scrim", label: "แดดเที่ยง + สกริม", group: "กลางแจ้ง", why: "แดดเที่ยงอยู่บนหัว เงาใต้ตาเข้ม (ตาโบ๋) → ขึงสกริมเหนือหัวกรองแดดให้นุ่ม แล้วใช้รีเฟล็กเติมหน้า — แก้ปัญหาถ่ายกลางแจ้งตอนเที่ยง", look: "เงาใต้ตาจางลงมาก ผิวเนียน · ลองเอาสกริมออกเทียบ", setup: { subject: "face", location: "outdoor", sun: { time: 12, az: 30, sky: "clear" }, items: [C("scrim", 15, 0.7), C("refl-white", -35, 0.8)] } }),
  () => ({ key: "shade-refl", label: "ใต้ร่มไม้ + รีเฟล็ก", group: "กลางแจ้ง", why: "หลบแดดเข้าร่ม แสงนุ่มจากฝั่งฟ้าเปิด + รีเฟล็กเงินดึงแสงแดดข้างนอกเข้ามาทำแววตาและมิติ — วิธีง่ายสุดเวลาแดดแรง", look: "แสงนุ่ม มีแววตาจากรีเฟล็ก · สีออกฟ้านิด ๆ", setup: { subject: "half", location: "outdoor", sun: { time: 14, az: 60, sky: "shade" }, items: [C("refl-silver", 40, 0.9)] } }),
  () => ({ key: "overcast", label: "ฟ้าครึ้ม", group: "กลางแจ้ง", why: "เมฆหนาทั้งฟ้า = ซอฟต์บ็อกซ์ยักษ์ แสงนุ่มทั่วตัว ไม่มีเงาแข็ง — แต่ภาพแบน จึงวาง V-flat ดำข้างหนึ่งดึงเงากลับมาให้มีมิติ", look: "แสงนุ่มทั่ว · ข้างที่มี V-flat เข้มกว่า", setup: { subject: "face", location: "outdoor", sun: { time: 10, az: 0, sky: "overcast" }, items: [C("vflat", -80, 0.8)] } }),
  () => ({ key: "texture", label: "โชว์ผิวสัมผัส", group: "สินค้า", why: "ไฟแข็งเฉียงต่ำเลียผิว (grazing light) เงาเม็ดหนัง/ลายผ้าเด่น — ใช้โชว์วัสดุ งานคราฟต์", look: "เห็นลาย/รอยตะเข็บชัด ด้านหนึ่งมืด", setup: { subject: "bag", bag: { shape: "cross", material: "fabric", color: "#2f4a6b" }, backdrop: "black", ambient: 0, items: [L({ mod: "barn", a: 85, d: 1.2, h: 10 }), C("refl-white", -60, 0.7)] } }),
];

/** สร้างชุดไฟจากสูตร (ได้ id ใหม่ทุกครั้ง) */
export function applyRecipe(r: StudioRecipe, base: StudioSetup): StudioSetup {
  const d = defaultSetup();
  return cleanSetup({ ...base, camA: 0, camH: d.camH, wb: "auto", ambient: d.ambient, bgDist: d.bgDist, location: d.location, sun: d.sun, pose: d.pose, ...r.setup, bag: r.setup.bag ?? base.bag, items: r.setup.items.map((i) => ({ ...i, id: newId() })) });
}
