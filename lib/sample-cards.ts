/**
 * การ์ดในลิงก์ลูกค้า SAMPLE: สถานะตัวอย่าง · ชื่อ/รหัสของลูกค้า · คุยงาน (กติกาล้วน ใช้ได้ทั้งหน้าเว็บและหลังบ้าน)
 *   สถานะมาจากใบงานออกแบบ (Sample Dashboard) ที่ผูกกับอัลบั้ม · คำที่ลูกค้าเห็นใช้ sampleStage ชุดเดียวกับพอร์ทัล
 * หลังบ้าน: lib/sample-cards-server.ts · จับคู่ใบงาน lib/sample-sheet-match-server.ts · คู่มือ docs/sample-customer-gallery.md
 */
import { COMMENT_MAX_LEN, WAITING_YOU_STATUS, sampleStage, type PortalCommentKind, type SampleTone } from "@/lib/customer-portal/samples-shared";

export const CARD_REF_RE = /^(album|sku):[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const CARD_NAME_MAX = 120, CARD_CODE_MAX = 60, CARD_MESSAGE_MAX = COMMENT_MAX_LEN;
/** ลูกค้าลบข้อความที่เพิ่งส่งได้ภายในกี่นาที */
export const MESSAGE_UNDO_MIN = 15;

/** step 1-4 = ออกแบบ → ทำตัวอย่าง → ส่งให้ดู → อนุมัติ · group ไว้กรองบนหน้า */
export type CardStage = { label: string; label_en: string; tone: SampleTone; step: number; group: "waiting" | "making" | "approved" };
/** ข้อความที่ลูกค้าเห็น: ตั้งแต่ส่งลิงก์เป็นต้นไป (โน้ตเก่าในใบงานเป็นเรื่องภายใน · เจ้าของเลือก 2026-12-24) */
export const messagesSince = <T extends { at: string }>(list: readonly T[], since: string): T[] => list.filter((m) => Date.parse(m.at) >= Date.parse(since));
export type CardInfo = { name: string | null; code: string | null };
export type CardMessage = {
  id: string; at: string; who: "customer" | "team"; author: string | null; kind: PortalCommentKind | null; body: string; images: string[];
  /** ลูกค้าส่งเองและยังไม่เกินเวลา (หน้าเว็บโชว์ปุ่มเฉพาะเครื่องที่ส่ง) */
  deletable: boolean;
};

const DONE: ReadonlySet<string> = new Set(["sku_created", "state_8", "state_9"]);
/** สถานะใบงาน → ที่ลูกค้าเห็น · ยกเลิก/ไม่มีใบงาน = null · approved = ลูกค้ากดอนุมัติแล้วแต่ทีมยังไม่เปลี่ยนสถานะ */
export function cardStage(status: string | null | undefined, approved = false): CardStage | null {
  if (!status || status === "cancelled") return null;
  if (DONE.has(status)) return { label: "เสร็จแล้ว", label_en: "Completed", tone: "success", step: 4, group: "approved" };
  if (status === WAITING_YOU_STATUS && approved) return { label: "คุณอนุมัติแล้ว", label_en: "You approved this", tone: "success", step: 4, group: "approved" };
  const s = sampleStage(status);
  return { label: s.label, label_en: s.label_en, tone: s.tone, step: s.step, group: s.waiting_you ? "waiting" : s.step >= 4 ? "approved" : "making" };
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) || null : null);
export const cleanCardInfo = (raw: Record<string, unknown>): CardInfo => ({ name: clean(raw.name, CARD_NAME_MAX), code: clean(raw.code, CARD_CODE_MAX) });

export const canUndoMessage = (at: string, now = Date.now()) => now - new Date(at).getTime() < MESSAGE_UNDO_MIN * 60_000;

/** ค้นหาจากชื่อที่โชว์ + รหัสของลูกค้า (ทุกคำต้องเจอ) */
export function matchCard(query: string, fields: readonly (string | null | undefined)[]): boolean {
  const hay = fields.filter(Boolean).join(" ").toLowerCase();
  return query.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

// ── หน้าทีมงาน: จับคู่อัลบั้ม ↔ ใบงาน ──
export type SheetOption = { id: string; code: string; name: string; status: string; status_label: string };
export type SheetMatchRow = {
  ref: string; album_id: string; label: string; keys: string[]; total: number; sheet_ids: string[];
  /** ใบที่ระบบเสนอ: photo = มีรูปเดียวกันในใบงาน · product = เชื่อมรุ่นเดียวกัน */
  suggest: { sheet_id: string; why: "photo" | "product" } | null;
  customer: CardInfo | null; messages: CardMessage[];
};
export type SheetMatchBoard = { ready: boolean; rows: SheetMatchRow[]; sheets: SheetOption[] };
export type SheetMatchItem = { album_id: string; sheet_ids: string[] };

/** เสนอใบงานให้แต่ละอัลบั้ม — เสนอเฉพาะเมื่อชี้ไปใบเดียวชัด ๆ · รูปเดียวกันมาก่อนรุ่นเดียวกัน */
export function suggestSheet(photoHits: ReadonlyMap<string, number>, productHits: readonly string[]): SheetMatchRow["suggest"] {
  const top = [...photoHits].sort((a, b) => b[1] - a[1]);
  if (top.length && (top.length === 1 || top[0][1] > top[1][1])) return { sheet_id: top[0][0], why: "photo" };
  const uniq = [...new Set(productHits)];
  return !top.length && uniq.length === 1 ? { sheet_id: uniq[0], why: "product" } : null;
}

export function cleanSheetItems(raw: unknown, isId: (v: unknown) => v is string): SheetMatchItem[] | { error: string } {
  const out = new Map<string, SheetMatchItem>();
  for (const x of Array.isArray(raw) ? raw.slice(0, 1000) : []) {
    const r = (x ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(r.sheet_ids) ? r.sheet_ids : null;
    if (!isId(r.album_id) || !ids || ids.some((i) => !isId(i))) return { error: "ข้อมูลไม่ถูกต้อง ลองโหลดใหม่" };
    out.set(r.album_id, { album_id: r.album_id, sheet_ids: [...new Set(ids as string[])] });
  }
  return out.size ? [...out.values()] : { error: "ยังไม่มีคู่ที่แก้" };
}

/** การ์ดใบใหญ่คั่นจังหวะ (กว้าง 2 ช่อง) ตามจำนวนต่อแถว — วางให้ทุกแถวเต็มพอดี · จอเล็ก 2 ต่อแถว = เต็มแถวทุก 9 ใบ */
export function isWideCard(index: number, cols: number): boolean {
  if (cols < 2) return false;
  if (cols === 2) return index % 9 === 4;
  const k = index % (4 * cols - 2);
  return k === cols || k === 4 * cols - 3;
}
