/**
 * 🪄 ทำตัวอย่างให้ลูกค้า (/order-ops/customer-preview) — กติกากลาง (pure · ไม่แตะฐานข้อมูล · เทสต์ได้)
 *
 * เจ้าของสั่ง 2026-12-13 (widget แบบ ข แยกแท็บ + ข้อเสนอ 1-5):
 *   ลูกค้ายังไม่สั่ง แต่อยากเห็นก่อน → พนักงานลองทำตัวอย่างสลักชื่อ (รุ่น · สี · ชื่อ · แบบ 1 หรือทั้ง 3) + การ์ด แล้วบันทึก/คัดลอกรูปส่งในแชต
 *   - ข้อ 1 เทียบหลายสีในแผ่นเดียว (สูงสุด PREVIEW_MAX_COLORS สี)
 *   - ข้อ 2 หัวแผ่นมีโลโก้แบรนด์ + วันที่ + "ภาพตัวอย่าง"
 *   - ข้อ 3 เช็กตัวอักษรที่เครื่องสลักทำไม่ได้ (lib/order-ops engraveTextError)
 *   - ข้อ 4 จำตัวอย่างล่าสุด 10 อัน "ในเครื่องนี้" (localStorage ผ่านของกลาง lib/recent-picks) — แก้ต่อ/ลบ/ย้อนกลับได้ · ไม่ลงฐานข้อมูล
 *   - ข้อ 5 ลูกค้าสั่งแล้ว → เปิดฟอร์มคำสั่งพิเศษ (InstructionForm) เติมชื่อ/แบบ/ตำแหน่ง/ฟอนต์/การ์ดให้ — เลือกออเดอร์แล้วกดบันทึกเอง
 *   ยังไม่มีลิงก์ให้ลูกค้าเปิดเอง (เจ้าของบอกยังไม่จำเป็น)
 */
import { ENGRAVE_POSITIONS, ENGRAVE_TYPES, type EngravePosition, type EngraveType } from "@/lib/order-ops";

/** เทียบได้สูงสุดกี่สีในแผ่นเดียว (ข้อ 1) — 4 สี × 3 แบบ = 12 รูป ยังอ่านออกในแชต */
export const PREVIEW_MAX_COLORS = 4;
/** จำตัวอย่างล่าสุดกี่อัน (ข้อ 4) */
export const PREVIEW_DRAFT_LIMIT = 10;

/** แบบสลักที่โชว์: แบบเดียว หรือ "all" = ทั้ง 3 แบบเรียงกัน */
export type PreviewStyle = EngraveType | "all";

export type PreviewModel = { id: string; code: string; name: string; image_key?: string | null };
export type PreviewEngrave = { model: PreviewModel | null; colorIds: string[]; text: string; font: string; style: PreviewStyle; position: EngravePosition };
/** font = ฟอนต์ข้อความลูกค้าที่เลือกเอง ("" = ตามแม่แบบ) · scale = ขนาดเทียบแม่แบบ (1 = เท่าแม่แบบ) */
export type PreviewCard = { templateId: string | null; message: string; to: string; from: string; font?: string; scale?: number };
export type PreviewTab = "engrave" | "card";

/** ตัวอย่าง 1 อัน (เก็บในเครื่อง) */
export type PreviewDraft = {
  id: string;
  /** เวลาแก้ล่าสุด (ms) */
  at: number;
  /** ชื่อลูกค้า/โน้ตไว้จำ (ไม่ขึ้นบนรูป) */
  title: string;
  brandId: string | null;
  tab: PreviewTab;
  engrave: PreviewEngrave;
  card: PreviewCard;
};

export const emptyEngrave = (): PreviewEngrave => ({ model: null, colorIds: [], text: "", font: "", style: "all", position: "มุมขวา" });
export const emptyCard = (): PreviewCard => ({ templateId: null, message: "", to: "", from: "" });
export const newDraftId = (): string => `pv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const emptyDraft = (id = newDraftId()): PreviewDraft => ({ id, at: Date.now(), title: "", brandId: null, tab: "engrave", engrave: emptyEngrave(), card: emptyCard() });

const str = (v: unknown, max = 500): string => (typeof v === "string" ? v.slice(0, max) : "");

/** แบบที่จะวาด: "all" = ทั้ง 3 แบบ */
export const previewStyles = (style: PreviewStyle): EngraveType[] => (style === "all" ? [...ENGRAVE_TYPES] : [style]);

/** เลือก/เลิกเลือกสี (ข้อ 1) — สีสุดท้ายเอาออกไม่ได้ · เกินจำนวน = แทนสีที่เลือกก่อนสุด */
export function toggleColor(ids: string[], id: string, max = PREVIEW_MAX_COLORS): string[] {
  if (ids.includes(id)) return ids.length > 1 ? ids.filter((x) => x !== id) : ids;
  const next = [...ids, id];
  return next.length > max ? next.slice(next.length - max) : next;
}

/** รูปในแผ่น: แถว = สี · คอลัมน์ = แบบ (ไม่มีสีที่เลือก = สีแรกของรุ่น → ส่ง null) */
export function sheetTiles(style: PreviewStyle, colorIds: string[]): { type: EngraveType; colorId: string | null }[] {
  const colors = colorIds.length ? colorIds : [null];
  return colors.flatMap((colorId) => previewStyles(style).map((type) => ({ type, colorId })));
}

/** มีอะไรให้จำไหม (ยังไม่กรอกอะไร = ไม่เก็บ ไม่รกรายการล่าสุด) */
export const draftHasContent = (d: PreviewDraft): boolean => !!(d.engrave.model || d.engrave.text.trim() || d.card.message.trim() || d.title.trim());

/** ชื่อที่โชว์ในรายการล่าสุด */
export function draftLabel(d: PreviewDraft): string {
  const parts = [d.title.trim(), d.engrave.text.trim(), d.engrave.model?.code ?? ""].filter(Boolean);
  if (parts.length) return parts.join(" · ");
  const msg = d.card.message.trim();
  return msg ? msg.slice(0, 40) : "—";
}

/** อ่านค่าจากเครื่อง (เก่า/เสีย/ถูกแก้มือ) ให้ปลอดภัย — ใช้ไม่ได้ = null */
export function normalizeDraft(raw: unknown): PreviewDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id, 80);
  if (!id) return null;
  const e = (r.engrave && typeof r.engrave === "object" ? r.engrave : {}) as Record<string, unknown>;
  const c = (r.card && typeof r.card === "object" ? r.card : {}) as Record<string, unknown>;
  const m = (e.model && typeof e.model === "object" ? e.model : null) as Record<string, unknown> | null;
  const model = m && str(m.id, 80) && str(m.code, 80) ? { id: str(m.id, 80), code: str(m.code, 80), name: str(m.name, 300) || str(m.code, 80), image_key: str(m.image_key, 300) || null } : null;
  const style = (ENGRAVE_TYPES as readonly string[]).includes(String(e.style)) ? (e.style as EngraveType) : "all";
  const position = (ENGRAVE_POSITIONS as readonly string[]).includes(String(e.position)) ? (e.position as EngravePosition) : "มุมขวา";
  const colorIds = Array.isArray(e.colorIds) ? e.colorIds.filter((x): x is string => typeof x === "string" && !!x).slice(0, PREVIEW_MAX_COLORS) : [];
  return {
    id,
    at: typeof r.at === "number" && Number.isFinite(r.at) ? r.at : 0,
    title: str(r.title, 120),
    brandId: str(r.brandId, 80) || null,
    tab: r.tab === "card" ? "card" : "engrave",
    engrave: { model, colorIds, text: str(e.text, 40), font: str(e.font, 120), style, position },
    card: { templateId: str(c.templateId, 120) || null, message: str(c.message, 2000), to: str(c.to, 200), from: str(c.from, 200), font: str(c.font, 120), scale: typeof c.scale === "number" && c.scale >= 0.5 && c.scale <= 2 ? Math.round(c.scale * 100) / 100 : 1 },
  };
}

/** ชื่อไฟล์รูป: ตัวอย่างสลัก WK45 RATCHANON */
export function previewFileName(kind: PreviewTab, d: PreviewDraft, isTh: boolean): string {
  const head = kind === "engrave" ? (isTh ? "ตัวอย่างสลัก" : "Engraving preview") : (isTh ? "ตัวอย่างการ์ด" : "Card preview");
  const bits = kind === "engrave" ? [d.engrave.model?.code, d.engrave.text.trim()] : [d.title.trim()];
  return [head, ...bits.filter(Boolean)].join(" ");
}
