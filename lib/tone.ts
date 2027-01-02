/**
 * 🎨 ป้ายสีตาม "ความหมาย" 5 สี (ของกลาง · pure) — ใช้ร่วมทุกหน้า แทนชุดสีที่แต่ละหน้าเขียนเอง
 * เจ้าของเลือก 2026-12-03 (ปรับ UX แอปช่องทางขาย ข้อ 4 "สีสถานะเหมือนกันทุกหน้า")
 *
 *   danger  = ด่วน / ผิดพลาด / เลยกำหนด          (แดง)
 *   warning = รอ / เตือน / ใกล้หมด                (เหลือง)
 *   success = เสร็จ / ส่งแล้ว / ปกติ               (เขียว)
 *   info    = กำลังทำ / ใหม่ / ข้อมูล              (ฟ้า — ชุดล็อก status-blue ไม่ตามธีม)
 *   neutral = ปิด / เก็บแล้ว / ทั่วไป               (เทา)
 *
 * - ชุดสีตรงกับ lib/status-config (FAM: red/amber/emerald/status-blue/slate) — ป้ายสถานะเอกสาร (รหัสสถานะ) ยังใช้ StatusBadge
 *   ตัวนี้สำหรับ "ป้ายตามความหมาย" ที่ไม่ได้มาจากรหัสสถานะ (การ์ดงาน · ป้ายเตือน · ชิปในตาราง)
 * - หน้าตา = components/tone-chip (ToneChip) · ห้ามประกอบชื่อคลาสเอง (Tailwind ต้องเห็นคลาสเต็มในไฟล์)
 * - หน้าเดิมที่มี TONE/TONE_CLS เอง → ย้ายมาใช้ toneClass(tone, "chip") ทีละหน้า (docs/tone-chip.md)
 */

export type Tone = "danger" | "warning" | "success" | "info" | "neutral";
export const TONES: readonly Tone[] = ["danger", "warning", "success", "info", "neutral"];

export type ToneStyle = {
  /** ชื่อเรียกสั้น ๆ (ป้ายในการ์ดงาน) */
  label: string;
  label_en: string;
  /** ความหมาย (คำอธิบายในคู่มือ/หน้า legend) */
  meaning: string;
  meaning_en: string;
  /** ชิปเล็ก: พื้น + ตัวอักษร + เส้นขอบ */
  chip: string;
  /** การ์ด/แถบ: พื้น + เส้นขอบ + ตัวอักษร (เข้มกว่าชิปเล็กน้อย) */
  card: string;
  /** ตัวเลข/ข้อความเน้นบนพื้นขาว */
  text: string;
  /** จุดสีนำหน้า */
  dot: string;
};

export const TONE_STYLE: Record<Tone, ToneStyle> = {
  danger:  { label: "ด่วน", label_en: "Urgent",   meaning: "ด่วน / ผิดพลาด / เลยกำหนด", meaning_en: "Urgent / error / overdue",  chip: "bg-red-50 text-red-700 border-red-200",                    card: "border-red-200 bg-red-50 text-red-800",                    text: "text-red-600",          dot: "bg-red-500" },
  warning: { label: "เตือน", label_en: "Warning",  meaning: "รอ / เตือน / ใกล้หมด", meaning_en: "Waiting / warning / running low",        chip: "bg-amber-50 text-amber-800 border-amber-200",              card: "border-amber-200 bg-amber-50 text-amber-800",              text: "text-amber-600",        dot: "bg-amber-500" },
  success: { label: "เรียบร้อย", label_en: "Done", meaning: "เสร็จ / ส่งแล้ว / ปกติ", meaning_en: "Done / sent / normal",     chip: "bg-emerald-50 text-emerald-700 border-emerald-200",        card: "border-emerald-200 bg-emerald-50 text-emerald-800",        text: "text-emerald-600",      dot: "bg-emerald-500" },
  info:    { label: "ข้อมูล", label_en: "Info", meaning: "กำลังทำ / ใหม่ / ข้อมูล", meaning_en: "In progress / new / info",     chip: "bg-status-blue-50 text-status-blue-700 border-status-blue-200", card: "border-status-blue-200 bg-status-blue-50 text-status-blue-800", text: "text-status-blue-600", dot: "bg-status-blue-500" },
  neutral: { label: "ทั่วไป", label_en: "General", meaning: "ปิด / เก็บแล้ว / ทั่วไป", meaning_en: "Closed / archived / general",      chip: "bg-slate-100 text-slate-600 border-slate-200",             card: "border-slate-200 bg-slate-50 text-slate-700",              text: "text-slate-700",        dot: "bg-slate-400" },
};

export const isTone = (v: unknown): v is Tone => typeof v === "string" && (TONES as readonly string[]).includes(v);

/** คลาสของโทน (ไม่รู้จัก = neutral) */
export function toneClass(tone: string | null | undefined, part: keyof Omit<ToneStyle, "label" | "meaning"> = "chip"): string {
  return TONE_STYLE[isTone(tone) ? tone : "neutral"][part];
}

/** ลำดับความด่วน (เรียงการ์ด/รายการ: danger ก่อน) */
export const TONE_RANK: Record<Tone, number> = { danger: 0, warning: 1, info: 2, success: 3, neutral: 4 };

/** โทนที่หน้าเก่าเรียกชื่ออื่น (rose/red/amber/emerald/sky/slate/muted/accent) → โทนกลาง · ใช้ตอนย้ายหน้าเก่า */
export function toneFromLegacy(v: string | null | undefined): Tone {
  switch ((v ?? "").toLowerCase()) {
    case "danger": case "error": case "red": case "rose": case "bad": return "danger";
    case "warning": case "warn": case "amber": case "yellow": case "orange": return "warning";
    case "success": case "ok": case "green": case "emerald": case "good": return "success";
    case "info": case "accent": case "blue": case "sky": case "primary": return "info";
    default: return "neutral";
  }
}
