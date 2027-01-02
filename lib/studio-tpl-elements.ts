// ============================================================
// 🧩 ชิ้นส่วนที่วางเพิ่มบนเทมเพลต Photoshop (Creative Studio) — กติกาบริสุทธิ์ ใช้ทั้งหน้าเว็บ · API · มีเทสต์
//   ชิ้น = รูปประกอบ 18 แบบ (ไฟล์ใน public/studio/decors) หรือรูปจากคลัง · ตำแหน่งเป็นสัดส่วนของแผ่น ใช้เลขเดียวกันทั้งตัวอย่างและ Photoshop
//   ร่างจำตำแหน่งแยกแต่ละขนาด (at) · ตอนส่งได้ JobElement ของขนาดนั้น
// ============================================================
import { DECORS, isDecor } from "@/lib/studio-lettering-styles";
import { r2ImageUrl } from "@/lib/r2-image";
import { isTypeKey, typeOf, typeTag, typeUrl } from "@/lib/studio-type-art";
import { cleanFxPart, shrinkBox, type BakedFrom, type PhotoLook } from "@/lib/studio-tpl-fx";
import { tr } from "@/lib/lang";

export const ELEMENT_MAX = 20;
/** จุดกลาง x/y และความกว้าง w เป็นสัดส่วนของแผ่น · rot = องศา ตามเข็ม · back = อยู่หลังรูปในช่อง */
export type ElementPos = { x: number; y: number; w: number; rot: number };
type ElementBase = { id: string; /** "decor:<ชุด>" หรือที่อยู่รูปในคลัง */ key: string; label: string; /** กว้าง ÷ สูง */ ratio: number; opacity: number; flip: boolean; back: boolean; /** ตัวหนังสือที่พิมพ์เอง: คำและสไตล์ไว้แก้ซ้ำ (key เป็นไฟล์จริงแล้ว) */ type?: string; /** ค่าแต่งรูป (ร่าง: แต่งสดบน key · งานที่ส่ง: อบลง key แล้ว) */ look?: PhotoLook };
export type JobElement = ElementBase & ElementPos & { /** รูปเดิมก่อนอบค่าแต่ง */ fx?: BakedFrom };
export type DraftElement = ElementBase & { at: Record<string, ElementPos> };

const DECOR = "decor:";
export const decorKey = (k: string) => DECOR + k;
export const decorOf = (key: string): string | null => (key.startsWith(DECOR) && isDecor(key.slice(DECOR.length)) ? key.slice(DECOR.length) : null);
export const elementName = (e: Pick<ElementBase, "key" | "label">, en = false): string => { const d = DECORS.find((x) => x.key === decorOf(e.key)); return d ? (en ? d.en : d.th) : e.label || (en ? "Picture" : "รูป"); };
/** คำและสไตล์ของชิ้นที่เป็นตัวหนังสือ · ชิ้นอื่น = null */
export const elementType = (e: Pick<ElementBase, "key" | "type">) => typeOf(e.key) ?? typeOf(e.type);
export const elementUrl = (key: string, w: number): string => { if (isTypeKey(key)) return typeUrl(key); const d = decorOf(key); return d ? `/studio/decors/${d}.png` : r2ImageUrl(key, w) ?? ""; };

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;
/** องศา −180 ถึง 180 */
export const normRot = (v: number) => { const a = ((((v + 180) % 360) + 360) % 360) - 180; return Math.round((a === -180 ? 180 : a) * 10) / 10; };
/** จุดกลางอยู่นอกแผ่นได้นิดเดียว จะได้ไม่มีชิ้นที่หลุดหายจนลบไม่ได้ */
export const cleanPos = (v: Partial<Record<keyof ElementPos, unknown>>): ElementPos => ({ x: r5(num(v.x, -0.2, 1.2, 0.5)), y: r5(num(v.y, -0.2, 1.2, 0.5)), w: r5(num(v.w, 0.02, 3, 0.25)), rot: normRot(num(v.rot, -3600, 3600, 0)) });

/** ชิ้นส่วนที่มากับงาน · ข้อมูลผิด = ข้อความให้ผู้ใช้ */
export function cleanElements(raw: unknown, safeKey: (k: string) => boolean): { ok: true; elements: JobElement[] } | { ok: false; error: string } {
  if (raw == null) return { ok: true, elements: [] };
  if (!Array.isArray(raw)) return { ok: false, error: tr("ข้อมูลชิ้นส่วนไม่ถูกต้อง", "The element data is not valid") };
  if (raw.length > ELEMENT_MAX) return { ok: false, error: tr(`วางชิ้นส่วนได้ไม่เกิน ${ELEMENT_MAX} ชิ้น`, `Up to ${ELEMENT_MAX} elements can be placed`) };
  const out: JobElement[] = [];
  for (const it of raw) {
    const o = (it ?? {}) as Record<string, unknown>, id = String(o.id ?? ""), key = typeof o.key === "string" ? o.key : "";
    if (!/^[a-z0-9]{1,16}$/.test(id) || out.some((x) => x.id === id)) return { ok: false, error: tr("รหัสชิ้นส่วนไม่ถูกต้อง โหลดหน้าใหม่แล้วลองอีกครั้ง", "An element code is not valid. Reload the page and try again") };
    if (!decorOf(key) && (key.startsWith("drive:") || key.startsWith(DECOR) || !safeKey(key))) return { ok: false, error: tr("ชิ้นส่วนบางชิ้นใช้ไม่ได้ ลบแล้วเลือกใหม่จากคลัง", "Some elements cannot be used. Delete them and pick again from the library") };
    out.push({ id, key, label: String(o.label ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80), ratio: r5(num(o.ratio, 0.05, 20, 1)), opacity: Math.round(num(o.opacity, 5, 100, 100)), flip: o.flip === true, back: o.back === true, ...typeTag(o.type), ...cleanFxPart(o, (k) => !!decorOf(k) || (!k.startsWith(DECOR) && safeKey(k))), ...cleanPos(o) });
  }
  return { ok: true, elements: out };
}
/** อ่านจากฐานข้อมูล (ตรวจตอนเขียนแล้ว) */
export const elementsFrom = (v: unknown): JobElement[] => { const r = cleanElements(v, (k) => !!k); return r.ok ? r.elements : []; };

// ─── ร่างบนหน้าเว็บ ───
/** กว้าง ÷ สูงของขนาดจากรหัส เช่น "16x9" · อ่านไม่ได้ = 1 */
const aspect = (size: string): number => { const m = /^(\d+)x(\d+)$/.exec(size); return m && +m[1] && +m[2] ? +m[1] / +m[2] : 1; };
/** ตำแหน่งในขนาดนี้ · ยังไม่เคยขยับในขนาดนี้ = ใช้ของขนาดแรกที่วางไว้ ย่อ/ขยายให้กินพื้นที่เท่ากัน (แผ่นแนวนอนกว้างกว่ามาก) */
export const posIn = (e: DraftElement, size: string): ElementPos => {
  if (e.at[size]) return e.at[size];
  const first = Object.entries(e.at)[0];
  return first ? cleanPos({ ...first[1], w: first[1].w * Math.sqrt(aspect(first[0]) / aspect(size)) }) : cleanPos({});
};
export const inSize = (list: readonly DraftElement[], size: string): JobElement[] => list.map(({ at, ...e }) => ({ ...e, ...posIn({ at, ...e }, size) }));
export const toDraft = (list: readonly JobElement[], size: string): DraftElement[] => list.map(({ fx, ...j }) => { const { x, y, w, rot, ...e } = fx ? { ...shrinkBox(j, fx.pad), key: fx.src } : j; return { ...e, at: { [size]: cleanPos({ x, y, w, rot }) } }; });
const fresh = (list: readonly { id: string }[]) => { let n = list.length + 1; while (list.some((x) => x.id === `e${n}`)) n++; return `e${n}`; };
/** ชิ้นใหม่: กลางแผ่น กว้างราว 1 ใน 4 · วางเยื้องกันทีละนิด จะได้เห็นว่ามีหลายชิ้น */
export function addElement(list: readonly DraftElement[], size: string, src: { key: string; label: string; ratio: number }): { list: DraftElement[]; id: string } {
  const id = fresh(list), off = (list.length % 6) * 0.03;
  return { id, list: [...list, { id, key: src.key, label: src.label.slice(0, 80), ratio: src.ratio > 0 ? src.ratio : 1, opacity: 100, flip: false, back: false, at: { [size]: cleanPos({ x: 0.5 + off, y: 0.5 + off, w: 0.25 / Math.sqrt(aspect(size)) }) } }] };
}
export const moveElement = (list: readonly DraftElement[], id: string, size: string, p: Partial<ElementPos>): DraftElement[] => list.map((e) => (e.id === id ? { ...e, at: { ...e.at, [size]: cleanPos({ ...posIn(e, size), ...p }) } } : e));
export const patchElement = (list: readonly DraftElement[], id: string, p: Partial<Pick<ElementBase, "opacity" | "flip" | "back" | "look" | "key" | "ratio" | "type" | "label">>): DraftElement[] => list.map((e) => (e.id === id ? { ...e, ...p } : e));
export function copyElement(list: readonly DraftElement[], id: string): { list: DraftElement[]; id: string } | null {
  const i = list.findIndex((e) => e.id === id), e = list[i];
  if (!e || list.length >= ELEMENT_MAX) return null;
  const nid = fresh(list), at = Object.fromEntries(Object.entries(e.at).map(([k, p]) => [k, cleanPos({ ...p, x: p.x + 0.04, y: p.y + 0.04 })]));
  return { id: nid, list: [...list.slice(0, i + 1), { ...e, id: nid, at }, ...list.slice(i + 1)] };
}
/** ลำดับซ้อน: d = 1 ขึ้นหน้า · −1 ลงหลัง (ท้ายรายการ = หน้าสุด) */
export function orderElement(list: readonly DraftElement[], id: string, d: 1 | -1): DraftElement[] {
  const i = list.findIndex((e) => e.id === id), j = i + d, out = [...list];
  if (i < 0 || j < 0 || j >= list.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// ─── ลากบนภาพ (หน่วยพิกเซลของภาพ) ───
export type Pt = { x: number; y: number };
/** ลากมุม: ยึดจุดกลาง ขยายตามระยะจากจุดกลาง */
export const scaleBy = (c: Pt, from: Pt, to: Pt): number => Math.hypot(to.x - c.x, to.y - c.y) / Math.max(1, Math.hypot(from.x - c.x, from.y - c.y));
/** หมุนตามเมาส์ · ใกล้มุมฉาก/45° ภายใน 4° = ดูดเข้า */
export function rotateTo(c: Pt, p: Pt): number {
  const a = (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI + 90, near = Math.round(a / 45) * 45;
  return normRot(Math.abs(a - near) <= 4 ? near : a);
}
