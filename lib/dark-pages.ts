// ============================================================
// 🌊 โหมดมืดเปิดทีละหน้า + ธีมแพนดอร่า (pure · ทดสอบได้) — docs/dark-pages.md
//   เจ้าของเลือก 2026-12-19: แบบ B (มืดทั้งหน้า) · ทดลองที่หน้าโกดัง QC หน้าเดียวก่อน (ตีความ ก) · ข้อเสนอ 1-7
//
//   เพิ่มหน้าใหม่ = เพิ่มแถวใน DARK_PAGES แล้วเปิดหน้านั้นดูว่าสีอ่านออกครบ (CSS กลางอยู่ app/globals.css "โหมดมืดแพนดอร่า")
//   ค่าของคน = หน้าตาของฉัน ส่วน "pandora" (lib/my-look MY_LOOK_SECTIONS) → ตั้งครั้งเดียว ใช้ทุกหน้าที่รองรับ
//   ตัวทา = components/erp-theme/pandora-layer (วางใน ThemeApplier · ทุกเชลล์)
// ============================================================

export type DarkLook = "pandora" | "graphite";
export type DarkPageDef = {
  /** หน้าที่รองรับ (ขึ้นต้นด้วย) */
  path: string;
  label: string; label_en: string;
  /** pandora = ทะเลมืด (ปุ่มลอยมุมขวาล่าง) · graphite = เทาเข้มเรียบ ไม่มีวิดีโอ/แสง (หน้าที่ต้องดูสีรูป · ปุ่มอยู่บนแถบของหน้าเอง = DarkToggle) */
  look: DarkLook;
  /** เล่นวิดีโอพื้นหลังได้ (false = ภาพนิ่ง + แสงเรือง) */
  video: boolean;
};

export const DARK_PAGES: readonly DarkPageDef[] = [
  { path: "/master/qc-warehouse", label: "โกดัง QC", label_en: "QC warehouse", look: "pandora", video: true },
  { path: "/tasks/studio", label: "Creative Studio", label_en: "Creative Studio", look: "graphite", video: false },
];

/** id ส่วนในหน้าตาของฉัน */
export const PANDORA_SECTION_ID = "pandora";
export const GRAPHITE_SECTION_ID = "graphite";
export const darkPaths = (look: DarkLook): string[] => DARK_PAGES.filter((p) => p.look === look).map((p) => p.path);

/** ไฟล์บน R2 (ส่งผ่านตัวเสิร์ฟรูป erp-img) — วิดีโอ 10 วิ วนไป-กลับ 1080p ~1.5MB · ภาพนิ่ง ~40KB */
export const PANDORA_MEDIA = {
  video: "themes/pandora/plankton-loop-v1.mp4",
  poster: "themes/pandora/plankton-poster-v1.jpg",
  /** ภาพป่าเรืองแสง (ภาพอ้างอิงที่เจ้าของส่งมา 2026-12-19 · แนวตั้ง 816×1456 ~165KB) */
  jungle: "themes/pandora/jungle-v1.webp",
} as const;

/** ฉากพื้นหลัง · auto = PC วิดีโอทะเล / มือถือภาพป่า (เจ้าของเลือก รอบ 3) */
export const PANDORA_SCENES = ["auto", "ocean", "jungle"] as const;
export type PandoraScene = (typeof PANDORA_SCENES)[number];

export const DIM_MIN = 0;
export const DIM_MAX = 80;
export const DIM_STEP = 5;
export const DIM_DEFAULT = 35;

export function darkPageFor(path: string | null | undefined): DarkPageDef | null {
  if (!path) return null;
  return DARK_PAGES.find((p) => path === p.path || path.startsWith(p.path + "/")) ?? null;
}

/** โหมดเทาเข้มของหน้านี้ · gray = พื้นรอบภาพเป็นเทากลาง 50% (ตาไม่หลอกสีรูป) */
export function graphiteState(page: DarkPageDef | null, v: Record<string, unknown>): { on: boolean; gray: boolean } {
  const on = page?.look === "graphite" && v.on === true;
  return { on, gray: on && v.gray !== false };
}

export type PandoraEnv = { mobile: boolean; motionOff: boolean; saveData: boolean };
export type PandoraState = {
  on: boolean;
  /** video = วิดีโอทะเล · poster = ภาพนิ่งทะเล · jungle = ภาพป่าเรืองแสง */
  media: "video" | "poster" | "jungle";
  /** ความเข้มม่านทับพื้นหลัง 0–0.8 */
  veil: number;
  /** แสงเรืองตามเมาส์ */
  glow: boolean;
  /** หิ่งห้อยสีเหลืองลอยช้า ๆ (ปิดเองบนมือถือ / ปิดแอนิเมชัน) */
  fireflies: boolean;
  /** กรอบเรืองตอนชี้ของที่กดได้ */
  hover: boolean;
};

/** ค่าที่ใช้จริงบนหน้านี้ (ค่าของคน + เครื่อง) */
export function pandoraState(page: DarkPageDef | null, v: Record<string, unknown>, env: PandoraEnv): PandoraState {
  const on = page?.look === "pandora" && v.on === true;
  const dimRaw = Number(v.dim);
  const dim = Number.isFinite(dimRaw) ? Math.min(DIM_MAX, Math.max(DIM_MIN, dimRaw)) : DIM_DEFAULT;
  const lite = env.mobile || env.motionOff || env.saveData;
  const scene: PandoraScene = PANDORA_SCENES.includes(v.scene as PandoraScene) ? (v.scene as PandoraScene) : "auto";
  const ocean = page?.video && !lite ? "video" : "poster";
  const media = scene === "jungle" || (scene === "auto" && env.mobile) ? "jungle" : ocean;
  return {
    on,
    media: on ? media : "poster",
    veil: Math.round(dim) / 100,
    glow: on && v.glow !== false && !env.mobile && !env.motionOff,
    fireflies: on && v.fireflies !== false && !env.mobile && !env.motionOff,
    hover: on && v.hover !== false,
  };
}

/** สีแผ่นใต้ชั้นวางในฉาก 3D โทนทะเล: เรืองฟ้ามากขึ้นตามความเต็ม · เต็มเกือบหมด (≥90%) ยังเป็นแดง กันพลาดคำเตือน */
export function oceanFill(count: number, capacity: number | null | undefined): { color: string; opacity: number } {
  if (!capacity || capacity <= 0) return { color: "#22d3ee", opacity: 0.2 };
  const r = Math.max(0, count / capacity);
  if (r >= 0.9) return { color: "#f87171", opacity: 0.75 };
  return { color: "#22d3ee", opacity: Math.round((0.25 + Math.min(r, 1) * 0.6) * 100) / 100 };
}
