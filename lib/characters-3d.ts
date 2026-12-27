/**
 * 🧍 ตัวละคร 3D (/misc/characters · แอปงานอื่นๆ) — ทะเบียนตัวละครตั้งต้น + กติกาข้อมูล "ลุค"
 *   โค้ดหน้าปั้น = public/char3d/<key>/ (สร้างจาก scripts/char3d-pack.mjs) · โมเดล+ลาย = R2 char3d/<key>/<version>.bin (scripts/char3d-upload.mjs)
 *   ลุค = ค่าที่ปรับ (ทรง สี ชิ้น แถบเลื่อน) เก็บในตาราง character3d_looks · เพิ่มตัวละครใหม่ = แถวใหม่ใน CHARACTERS · คู่มือ docs/characters-3d.md
 */
export const CHARACTERS_3D_VIEW = "characters3d.view" as const;
export const CHARACTERS_3D_EDIT = "characters3d.edit" as const;

/** ขอไฟล์ทีละก้อน (ใต้เพดานขนาดตอบกลับของ Vercel ~4.5 MB) */
export const CHAR3D_PART = 4 * 1024 * 1024;

export type Character3d = { key: string; th: string; en: string; version: string; bytes: number };
export const CHARACTERS: Character3d[] = [
  { key: "pink-girl", th: "สาวผมชมพู", en: "Pink girl", version: "4fec86e41495", bytes: 24975767 },
  { key: "blonde-pink", th: "สาวผมทองปลายชมพู", en: "Blonde with pink tips", version: "878369c435e9", bytes: 31911984 },
  { key: "punk-pink", th: "พังก์ชมพู", en: "Pink punk", version: "b79bdc862873", bytes: 31257329 },
];
export const characterOf = (key: unknown): Character3d | null => CHARACTERS.find((c) => c.key === key) ?? null;
export const characterFileKey = (c: Character3d): string => `char3d/${c.key}/${c.version}.bin`;
export const characterParts = (c: Character3d): number => Math.ceil(c.bytes / CHAR3D_PART);
export const characterCover = (key: string): string => `/char3d/${key}/cover.webp`;
/** รูปท่าวิ่ง 8 ช่อง (หน้าโหลด) */
export const characterRun = (key: string): string => `/char3d/${key}/run.webp`;

export type Look = Record<string, string | number>;
const LOOK_KEY = /^[A-Za-z][A-Za-z0-9_]{0,23}$/, LOOK_TEXT = /^(#[0-9a-fA-F]{6}|[A-Za-z0-9_-]{1,24})$/;
const MAX_KEYS = 400;

/** ทำความสะอาดลุค: รับแค่ตัวเลข / สี / รหัสชิ้น (หน้าปั้นตรวจกับรายการจริงอีกชั้น) · ผิดรูป = null */
export function cleanLook(raw: unknown): Look | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Look = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_KEYS) return null;
  for (const [k, v] of entries) {
    if (!LOOK_KEY.test(k)) continue;
    if (typeof v === "number" && Number.isFinite(v)) { if (v !== 0) out[k] = Math.round(Math.max(-1000, Math.min(1000, v)) * 100) / 100; }
    else if (v === true) out[k] = 1;
    else if (typeof v === "string" && LOOK_TEXT.test(v)) out[k] = v;
  }
  return out;
}
/** ลายเซ็นของลุค (เรียงชื่อช่อง) — ใช้เทียบว่าแก้แล้วยังไม่บันทึก */
export const lookKey = (l: Look | null | undefined): string => JSON.stringify(Object.entries(l ?? {}).filter((e) => e[1]).sort((a, b) => (a[0] < b[0] ? -1 : 1)));
/** กี่ช่องที่ต่างกัน (ลง audit) */
export function lookDiffCount(a: Look, b: Look): number {
  let n = 0;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if ((a[k] || "") !== (b[k] || "")) n++;
  return n;
}

const THUMB = /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/;
const MAX_THUMB = 120_000;
/** รูปย่อ (webp ใน data URL เล็ก ๆ จากหน้าปั้น) — ผิดรูปหรือใหญ่ไป = null */
export const cleanThumb = (v: unknown): string | null => (typeof v === "string" && v.length <= MAX_THUMB && THUMB.test(v) ? v : null);
export const cleanLookName = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "");
