/**
 * 🎬 ค่ากลางสถานีแพ็ค (ใช้ร่วมทุกโต๊ะ · หัวหน้าแก้) — สเปก 6 ธ.ค. ข้อ 4.2 + ข้อเสนอ 4
 *   clipMin = อัดคลิปกี่นาทีต่อออเดอร์ (เจ้าของยืนยัน: ค่าเดียวทุกออเดอร์ · ครบเวลา = หยุดอัด แพ็คต่อได้)
 *   capMin  = เพดานเวลาต่อออเดอร์ในแท็บ "สรุปการทำงาน" — นานกว่านี้ถือว่าเครื่องค้าง/พัก ไม่นับเวลาเกิน
 * เก็บที่ ui_config PACK_CLIP_CONFIG_KEY · API /api/packing/config (อ่าน packing.pack · แก้ packing.manage + audit)
 * ไม่มี UI · มีเทสต์ lib/__tests__/packing-config.test.ts
 */
export const PACK_CLIP_CONFIG_KEY = "packing_clip_config";

/** specialLock = 🔒 งานพิเศษยังไม่ติ๊กเสร็จ → จบออเดอร์ไม่ได้ (ข้อเสนอ 3 · 2026-12-25 · ไม่เคยตั้ง = เปิด · lib/packing-special) */
export type PackClipConfig = { clipMin: number; capMin: number; specialLock: boolean };

/** ค่าเริ่ม = 1 นาที (เท่าของเดิม 60 วิ) · เพดาน 10 นาที */
export const PACK_CLIP_DEFAULT: PackClipConfig = { clipMin: 1, capMin: 10, specialLock: true };
export const CLIP_MIN_CHOICES = [1, 2, 3, 5] as const;
export const CLIP_MIN_RANGE = { min: 0.5, max: 15 } as const;
export const CAP_MIN_RANGE = { min: 2, max: 60 } as const;
/** ตั้งเกินนี้ = เตือนเปลืองที่เก็บ */
export const CLIP_LONG_WARN_MIN = 5;
/** เครื่องอัดที่ ~1 Mbps (use-clip-recorder) ≈ 7.5 MB ต่อนาที */
export const CLIP_MB_PER_MIN = 7.5;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function cleanPackClipConfig(v: unknown): PackClipConfig {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const c = Number(o.clipMin), p = Number(o.capMin);
  return {
    clipMin: Number.isFinite(c) && c > 0 ? clamp(Math.round(c * 2) / 2, CLIP_MIN_RANGE.min, CLIP_MIN_RANGE.max) : PACK_CLIP_DEFAULT.clipMin,
    capMin: Number.isFinite(p) && p > 0 ? clamp(Math.round(p), CAP_MIN_RANGE.min, CAP_MIN_RANGE.max) : PACK_CLIP_DEFAULT.capMin,
    specialLock: o.specialLock !== false,
  };
}

/** ความยาวคลิปเป็นวินาที (ส่งให้ตัวอัด) */
export const clipMaxSec = (cfg: PackClipConfig): number => Math.round(cfg.clipMin * 60);

/** ประมาณขนาดคลิป: ต่อออเดอร์ (MB) และต่อวัน (GB) — คิดแบบอัดเต็มเวลา (ของจริงมักสั้นกว่า) */
export function estimateClipSize(clipMin: number, ordersPerDay: number): { perOrderMb: number; perDayGb: number } {
  const perOrderMb = Math.round(clipMin * CLIP_MB_PER_MIN * 10) / 10;
  return { perOrderMb, perDayGb: Math.round((perOrderMb * Math.max(0, ordersPerDay)) / 1024 * 10) / 10 };
}

/** ข้อความนาที/วินาทีสั้น ๆ เช่น 90 → "1:30" · 45 → "0:45" */
export const mmss = (sec: number): string => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** ป้ายความยาวคลิป เช่น 1 → "1 นาที" · 1.5 → "1 นาที 30 วิ" · 0.5 → "30 วิ" */
export function clipMinLabel(min: number, lang: "th" | "en" = "th"): string {
  const s = Math.round(min * 60);
  const m = Math.floor(s / 60), r = s % 60;
  if (lang === "en") return m && r ? `${m} min ${r} s` : m ? `${m} min` : `${r} s`;
  return m && r ? `${m} นาที ${r} วิ` : m ? `${m} นาที` : `${r} วิ`;
}
