/**
 * 🎞️ ค่าไอคอนขยับ "a:<key>[~ท่า][#สี]" — ส่วนแยก/สร้างค่า (ไฟล์เล็ก)
 *   แยกจาก lib/icon-anim เพื่อให้ระบบไอคอนกลาง (lib/icon-registry) รู้จักค่า a: โดยไม่ต้องโหลดตารางแอนิเมชันทั้งหมด
 *   ตัวเต็ม (แอนิเมชันเต็ม · ท่าอัตโนมัติ) อยู่ lib/icon-anim · ตัววาดโหลดเฉพาะหน้าที่มีไอคอนขยับจริง (components/icon)
 */

/** ท่าขยับทั้งตัว (ระดับ 1) + วาดเส้นเอง (ระดับ 2) */
export const ICON_MOVES = ["shake", "bounce", "spin", "beat", "float", "slide", "pop", "draw"] as const;
export type IconMove = (typeof ICON_MOVES)[number];
export const isIconMove = (v: unknown): v is IconMove => typeof v === "string" && (ICON_MOVES as readonly string[]).includes(v);

const KEY_RE = /^[a-z0-9-]{1,40}$/;
const LOTTIE_RE = /^lt-[a-z0-9-]{1,40}$/;
const UPLOAD_RE = /^u-[a-z0-9]{4,24}$/;   // ไอคอนขยับที่อัปโหลดเอง (lib/anim-icons · ตาราง erp_anim_icons)
/** แยกค่า "a:<key>[~ท่า][#สี]" → ส่วนต่าง ๆ · ไม่ใช่ไอคอนขยับ = null · "lt-" = Lottie ลิขสิทธิ์เปิด · "u-" = อัปโหลดเอง (ทั้งสองแบบไม่มีท่า) */
export function parseAnimValue(v: string | null | undefined): { key: string; move: IconMove | null; color: string | null; lottie: boolean; upload: boolean } | null {
  const s = String(v ?? "").trim();
  const m = s.match(/^a:([a-z0-9-]{1,43})(?:~([a-z]{2,10}))?(?:#([0-9a-f]{6}))?$/i);
  if (!m) return null;
  const key = m[1].toLowerCase();
  const lottie = LOTTIE_RE.test(key);
  const upload = UPLOAD_RE.test(key);
  if (!lottie && !upload && !KEY_RE.test(key)) return null;
  const move = m[2] && isIconMove(m[2].toLowerCase()) ? (m[2].toLowerCase() as IconMove) : null;
  if (m[2] && !move) return null;
  return { key, move: lottie || upload ? null : move, color: m[3] ? `#${m[3].toLowerCase()}` : null, lottie, upload };
}
/** สร้างค่าไอคอนขยับ (ท่า null = อัตโนมัติ) */
export function animValue(key: string, move: IconMove | null = null, color: string | null = null): string {
  return `a:${key}${move ? `~${move}` : ""}${color && /^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : ""}`;
}
