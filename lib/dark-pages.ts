// ============================================================
// 🌊 โหมดมืดเปิดทีละหน้า + ธีมแพนดอร่า (pure · ทดสอบได้) — docs/dark-pages.md
//   เจ้าของเลือก 2026-12-19: แบบ B (มืดทั้งหน้า) · ทดลองที่หน้าโกดัง QC หน้าเดียวก่อน (ตีความ ก) · ข้อเสนอ 1-7
//
//   เพิ่มหน้าใหม่ = เพิ่มแถวใน DARK_PAGES แล้วเปิดหน้านั้นดูว่าสีอ่านออกครบ (CSS กลางอยู่ app/globals.css "โหมดมืดแพนดอร่า")
//   ค่าของคน = หน้าตาของฉัน ส่วน "pandora" (lib/my-look MY_LOOK_SECTIONS) → ตั้งครั้งเดียว ใช้ทุกหน้าที่รองรับ
//   ตัวทา = components/erp-theme/pandora-layer (วางใน ThemeApplier · ทุกเชลล์)
// ============================================================

export type DarkPageDef = {
  /** หน้าที่รองรับ (ขึ้นต้นด้วย) */
  path: string;
  label: string; label_en: string;
  /** เล่นวิดีโอพื้นหลังได้ (false = ภาพนิ่ง + แสงเรือง) */
  video: boolean;
};

export const DARK_PAGES: readonly DarkPageDef[] = [
  { path: "/master/qc-warehouse", label: "โกดัง QC", label_en: "QC warehouse", video: true },
];

/** id ส่วนในหน้าตาของฉัน */
export const PANDORA_SECTION_ID = "pandora";

/** ไฟล์บน R2 (ส่งผ่านตัวเสิร์ฟรูป erp-img) — วิดีโอ 10 วิ วนไป-กลับ 1080p ~1.5MB · ภาพนิ่ง ~40KB */
export const PANDORA_MEDIA = {
  video: "themes/pandora/plankton-loop-v1.mp4",
  poster: "themes/pandora/plankton-poster-v1.jpg",
} as const;

export const DIM_MIN = 0;
export const DIM_MAX = 80;
export const DIM_STEP = 5;
export const DIM_DEFAULT = 35;

export function darkPageFor(path: string | null | undefined): DarkPageDef | null {
  if (!path) return null;
  return DARK_PAGES.find((p) => path === p.path || path.startsWith(p.path + "/")) ?? null;
}

export type PandoraEnv = { mobile: boolean; motionOff: boolean; saveData: boolean };
export type PandoraState = {
  on: boolean;
  /** video = เล่นวิดีโอ · poster = ภาพนิ่ง (มือถือ / ปิดแอนิเมชัน / ประหยัดเน็ต / หน้าที่ไม่เปิดวิดีโอ) */
  media: "video" | "poster";
  /** ความเข้มม่านทับพื้นหลัง 0–0.8 */
  veil: number;
  /** แสงเรืองตามเมาส์ */
  glow: boolean;
};

/** ค่าที่ใช้จริงบนหน้านี้ (ค่าของคน + เครื่อง) */
export function pandoraState(page: DarkPageDef | null, v: Record<string, unknown>, env: PandoraEnv): PandoraState {
  const on = !!page && v.on === true;
  const dimRaw = Number(v.dim);
  const dim = Number.isFinite(dimRaw) ? Math.min(DIM_MAX, Math.max(DIM_MIN, dimRaw)) : DIM_DEFAULT;
  const lite = env.mobile || env.motionOff || env.saveData;
  return {
    on,
    media: on && page?.video && !lite ? "video" : "poster",
    veil: Math.round(dim) / 100,
    glow: on && v.glow !== false && !env.mobile && !env.motionOff,
  };
}

/** สีแผ่นใต้ชั้นวางในฉาก 3D โทนทะเล: เรืองฟ้ามากขึ้นตามความเต็ม · เต็มเกือบหมด (≥90%) ยังเป็นแดง กันพลาดคำเตือน */
export function oceanFill(count: number, capacity: number | null | undefined): { color: string; opacity: number } {
  if (!capacity || capacity <= 0) return { color: "#22d3ee", opacity: 0.2 };
  const r = Math.max(0, count / capacity);
  if (r >= 0.9) return { color: "#f87171", opacity: 0.75 };
  return { color: "#22d3ee", opacity: Math.round((0.25 + Math.min(r, 1) * 0.6) * 100) / 100 };
}
