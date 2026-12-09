/**
 * 🔒 พิมพ์แล้วล็อก (ของกลาง · ใช้ได้ทั้งเซิร์ฟเวอร์และหน้าเว็บ) — สเปกใบเสนอราคา→ใบสั่งขาย ข้อ 2
 *
 *   ใบที่พิมพ์แล้ว (มีแถวใน print_logs) = ล็อก แก้เนื้อหาไม่ได้ · ยังเปลี่ยนสถานะ / แนบไฟล์ / ส่ง ได้ (ไม่ใช่การแก้ใบ)
 *   ปลดล็อก = แถว unlock ใน doc_print_unlocks (ต้องมีสิทธิ์ sales.unlock_printed + เหตุผล)
 *   ล็อกกลับ = แถว relock (ย้อนการปลดล็อกได้ทันที ไม่ต้องพิมพ์ใหม่)
 *   ปลดแล้วพิมพ์ใหม่ = ล็อกเองอีกรอบ (การพิมพ์ใหม่กว่าการปลด)
 *
 *   ฝั่งเซิร์ฟเวอร์: lib/doc-print-lock-server.ts (docLockStatesOf / docLockError) · API /api/doc-locks
 *   หน้าจอ: components/doc-print-lock (DocLockBanner · DocPrintChip)
 *   ตาราง: doc_print_unlocks (supabase/migrations/202701240100_doc_print_locks.sql)
 */

/** เอกสารที่ "พิมพ์แล้วล็อก" — doc_type ตรงกับ print_logs (lib/print-log PRINT_DOC_TYPES) */
export const LOCK_DOC_TYPES = ["quotation", "so_doc", "so_round"] as const;
export type LockDocType = (typeof LOCK_DOC_TYPES)[number];
export const isLockDocType = (t: unknown): t is LockDocType => typeof t === "string" && (LOCK_DOC_TYPES as readonly string[]).includes(t);

export const LOCK_DOC_LABEL: Record<LockDocType, string> = { quotation: "ใบเสนอราคา", so_doc: "ใบสั่งขาย", so_round: "ใบส่งของ (รอบส่ง)" };
/** สิทธิ์ดูสถานะล็อกต่อชนิด (คนเปิดเอกสารนั้นได้) */
export const LOCK_DOC_VIEW_PERM: Record<LockDocType, string> = { quotation: "qt.view", so_doc: "so.view", so_round: "so.view" };
/** สิทธิ์ปลดล็อก/ล็อกกลับ — ตำแหน่ง admin มีตั้งแต่ต้น · หัวหน้าฝ่ายขายเพิ่มรายคนที่หน้าสิทธิ์ */
export const UNLOCK_PERM = "sales.unlock_printed";

export type LockEvent = { action: "unlock" | "relock"; at: string; by: string | null; reason: string | null };
export type PrintInfo = { n: number; last: string; lastBy: string | null };

export type DocLockState = {
  printed: boolean;
  /** จำนวนครั้งที่พิมพ์ · ล่าสุดเมื่อไหร่ · โดยใคร */
  printCount: number;
  printedAt: string | null;
  printedBy: string | null;
  locked: boolean;
  /** ปลดล็อกอยู่ (พิมพ์แล้ว แต่มีคนปลด หลังพิมพ์ครั้งล่าสุด) */
  unlocked: LockEvent | null;
};

export const NOT_PRINTED: DocLockState = { printed: false, printCount: 0, printedAt: null, printedBy: null, locked: false, unlocked: null };

/** สถานะล็อกจากการพิมพ์ครั้งล่าสุด + เหตุการณ์ปลด/ล็อกกลับครั้งล่าสุด */
export function lockStateOf(print: PrintInfo | null | undefined, lastEvent: LockEvent | null | undefined): DocLockState {
  if (!print || print.n <= 0) return NOT_PRINTED;
  const base = { printed: true, printCount: print.n, printedAt: print.last, printedBy: print.lastBy };
  const t = (s: string) => new Date(s).getTime();
  const openNow = !!lastEvent && lastEvent.action === "unlock" && t(lastEvent.at) >= t(print.last);
  return { ...base, locked: !openNow, unlocked: openNow ? lastEvent! : null };
}

/** ข้อความภาษาคนเมื่อพยายามแก้ใบที่ล็อก */
export function lockedMessage(docType: LockDocType, s: Pick<DocLockState, "printedAt" | "printedBy">): string {
  const when = s.printedAt ? new Date(s.printedAt).toLocaleString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" }) : "";
  return `${LOCK_DOC_LABEL[docType]}นี้พิมพ์แล้ว${when ? ` (${when}${s.printedBy ? ` · ${s.printedBy}` : ""})` : ""} จึงล็อกไม่ให้แก้ — ให้คนที่มีสิทธิ์ปลดล็อกก่อน หรือกด "ทำเป็นใบใหม่"`;
}

export const UNLOCK_REASON_MAX = 300;
