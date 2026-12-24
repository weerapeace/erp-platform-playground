/**
 * 💌 ข้อความการ์ดพอดีช่อง — กติกากลาง (เจ้าของเลือก 2026-12-24 แบบ A: ย่อให้เอง + ข้อเสนอ 1-3)
 *   • ย่อเฉพาะ "ข้อความจากลูกค้า" (role message) จากขนาดตั้งต้นลงมาทีละ 1 pt ไม่ต่ำกว่า FIT_MIN_PT
 *   • จำขนาดตั้งต้นไว้ใน fitFrom → ข้อความสั้นลง/ช่องใหญ่ขึ้น = ขยายกลับเอง ไม่เกินขนาดตั้งต้น
 *   • คนปรับขนาดเอง = sizeLock → ไม่ย่อให้อีก (เตือนอย่างเดียว) จนกดปุ่ม "ย่อให้พอดีช่อง"
 * ไฟล์นี้ไม่แตะหน้าจอ: ตัววัดจริงส่งเข้ามาทาง fits (components/card-designer/fit.tsx) — เทสต์ได้โดยไม่ต้องมีเบราว์เซอร์
 */
import { allEls, isFolded, type CardDoc, type CardEl } from "@/lib/gift-card-design";

/** เล็กสุดที่ย่อให้เอง (pt) — เล็กกว่านี้พิมพ์แล้วอ่านยาก */
export const FIT_MIN_PT = 10;
/** ชิ้นนี้ที่ขนาด size (pt) อยู่ในช่องไหม */
export type FitsFn = (e: CardEl, size: number) => boolean;

const isMessage = (e: CardEl) => e.kind === "text" && e.role === "message" && !!e.style && !e.hidden;
const mapEls = (doc: CardDoc, fn: (e: CardEl) => CardEl): CardDoc => {
  let changed = false;
  const run = (list: CardEl[]) => list.map((e) => { const n = fn(e); if (n !== e) changed = true; return n; });
  const els = run(doc.els);
  const inside = isFolded(doc) && doc.inside ? { ...doc.inside, els: run(doc.inside.els) } : null;
  return changed ? { ...doc, els, ...(inside ? { inside } : {}) } : doc;   // ไม่มีอะไรเปลี่ยน = ตัวเดิม (หน้าไม่ขึ้นว่ายังไม่บันทึก)
};
const withSize = (e: CardEl, size: number, extra: { fitFrom?: number; sizeLock?: boolean }): CardEl => {
  const { fitFrom: _f, sizeLock: _l, ...rest } = e;
  return { ...rest, style: { ...e.style!, size }, ...extra };
};

/** ย่อชิ้นเดียวให้พอดี (ไม่พอดีแม้เล็กสุด = คืนขนาดเล็กสุด แล้วหน้าจอเตือนให้ตัดข้อความ) */
export function fitEl(e: CardEl, fits: FitsFn): CardEl {
  if (!isMessage(e) || e.sizeLock) return e;
  const from = e.fitFrom ?? e.style!.size;
  let size = from;
  if ((e.text ?? "").trim() && from > FIT_MIN_PT && !fits(e, from)) {
    let lo = FIT_MIN_PT, hi = Math.ceil(from) - 1;   // หาขนาดใหญ่สุดที่ยังพอดี
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (fits(e, mid)) lo = mid; else hi = mid - 1; }
    size = lo;
  }
  const fitFrom = size === from ? undefined : from;
  if (size === e.style!.size && fitFrom === e.fitFrom) return e;
  return withSize(e, size, fitFrom === undefined ? {} : { fitFrom });
}
export const fitDocWith = (doc: CardDoc, fits: FitsFn): CardDoc => mapEls(doc, (e) => fitEl(e, fits));

export type FitState = { state: "ok" | "shrunk" | "over"; size: number; from: number; /** ย่อสุดแล้ว/เล็กกว่าขั้นต่ำอยู่แล้ว */ atMin: boolean };
/** สถานะข้อความลูกค้าบนการ์ด (null = ไม่มีข้อความให้ดู) */
export function fitStateOf(doc: CardDoc, fits: FitsFn): FitState | null {
  const list = allEls(doc).filter((e) => isMessage(e) && (e.text ?? "").trim());
  if (!list.length) return null;
  const over = list.find((e) => !fits(e, e.style!.size));
  const e = over ?? list.find((x) => x.fitFrom) ?? list[0];
  const size = e.style!.size;
  return { state: over ? "over" : e.fitFrom ? "shrunk" : "ok", size, from: e.fitFrom ?? size, atMin: size <= FIT_MIN_PT };
}

/** คนแก้ขนาดข้อความลูกค้าเอง (เทียบก่อน/หลังแก้) → ล็อกขนาดไว้ ไม่ย่อทับ */
export function lockManualSize(prev: CardDoc, next: CardDoc): CardDoc {
  const before = new Map(allEls(prev).map((e) => [e.id, e]));
  return mapEls(next, (e) => {
    const old = before.get(e.id);
    return isMessage(e) && old?.style && old.style.size !== e.style!.size ? withSize(e, e.style!.size, { sizeLock: true }) : e;
  });
}
/** ปลดล็อก (ปุ่ม "ย่อให้พอดีช่อง") — ขนาดตอนนี้เป็นขนาดตั้งต้นใหม่ */
export const unlockSize = (doc: CardDoc): CardDoc => mapEls(doc, (e) => (e.sizeLock ? withSize(e, e.style!.size, {}) : e));

/** ขนาดตั้งต้นของข้อความลูกค้า (ก่อนย่อ) — ไว้คิด % ของปุ่ม A-/A+ */
export function messageBaseSize(doc: CardDoc | null): number | null {
  const e = doc ? allEls(doc).find((x) => x.kind === "text" && x.role === "message" && x.style) : null;
  return e ? e.fitFrom ?? e.style!.size : null;
}
