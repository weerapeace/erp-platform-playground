/**
 * 🔒 ล็อกหน้าแพ็คจนกว่างานพิเศษเสร็จ (เจ้าของเลือกแบบ A + ข้อเสนอ 1-4 · 2026-12-25) — docs/packing-station.md
 *
 * ไฟล์ล้วน (ไม่แตะฐานข้อมูล/เบราว์เซอร์) — ใช้ร่วมกัน: หน้าแพ็ค · API /api/packing · โหมดทดลอง · เทสต์ lib/__tests__/packing-special-lock.test.ts
 *
 * เก็บที่ packing_sessions.checks.special = SpecialState (ไม่เพิ่มช่องในฐานข้อมูล)
 *   marks  = ติ๊กของแต่ละงาน (คีย์จาก packSpecialItems) + "ins:<id>" = หน้าแพ็คเป็นคนกดคำสั่งนั้นเป็น "เสร็จ" ให้
 *   unlock = หัวหน้าอนุญาตให้แพ็คก่อน (เหตุผล + งานที่ยอมให้ข้าม · งานที่เพิ่มมาทีหลังไม่นับ)
 * ออเดอร์เดียวเปิดแพ็คได้หลายรอบ/หลายเครื่อง → รวมทุกบันทึกของออเดอร์ โดย "ครั้งล่าสุดของแต่ละงานชนะ" (mergeSpecialStates)
 */
import type { SpecialItem } from "@/lib/packing";

export type SpecialMark = { on: boolean; at: string; by: string | null };
export type SpecialUnlock = { on: boolean; at: string; by: string | null; reason: string | null; keys: string[] };
export type SpecialState = { marks: Record<string, SpecialMark>; unlock: SpecialUnlock | null };

export const emptySpecialState = (): SpecialState => ({ marks: {}, unlock: null });
/** คีย์ "หน้าแพ็คกดคำสั่งนี้เสร็จให้" */
export const insMarkKey = (insId: string): string => `ins:${insId}`;
/** id คำสั่งจากคีย์งาน ("<id>|engrave|…") · การ์ด/ลูกค้าขอการ์ด = null */
export const insIdOfKey = (key: string): string | null => (key.includes("|") ? key.slice(0, key.indexOf("|")) : null);

const s = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** อ่านจากฐานข้อมูล/เครือข่าย → รูปที่ถูกต้องเสมอ */
export function cleanSpecialState(v: unknown): SpecialState {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = emptySpecialState();
  if (o.marks && typeof o.marks === "object") {
    for (const [k, m0] of Object.entries(o.marks as Record<string, unknown>).slice(0, 100)) {
      const m = (m0 && typeof m0 === "object" ? m0 : {}) as Record<string, unknown>;
      if (s(m.at)) out.marks[k] = { on: m.on === true, at: String(m.at), by: s(m.by) };
    }
  }
  const u = (o.unlock && typeof o.unlock === "object" ? o.unlock : null) as Record<string, unknown> | null;
  if (u && s(u.at)) out.unlock = { on: u.on === true, at: String(u.at), by: s(u.by), reason: s(u.reason), keys: Array.isArray(u.keys) ? u.keys.map(String).slice(0, 100) : [] };
  return out;
}

/** รวมหลายบันทึกของออเดอร์เดียว — ครั้งล่าสุด (at) ของแต่ละงานชนะ · ลำดับที่ส่งมาไม่มีผล */
export function mergeSpecialStates(list: SpecialState[]): SpecialState {
  const out = emptySpecialState();
  for (const st of list) {
    for (const [k, m] of Object.entries(st.marks)) if (!out.marks[k] || m.at > out.marks[k].at) out.marks[k] = m;
    if (st.unlock && (!out.unlock || st.unlock.at > out.unlock.at)) out.unlock = st.unlock;
  }
  return out;
}

/** คีย์นี้ติ๊กอยู่ไหม — คำสั่งที่หน้าแพ็คเคยกดเสร็จให้ แต่มีคนไปกดกลับเป็น "ยังไม่ทำ" ที่หน้าคำสั่งพิเศษ = ติ๊กเก่าใช้ไม่ได้แล้ว */
function keyTicked(key: string, st: SpecialState): boolean {
  const m = st.marks[key];
  if (!m?.on) return false;
  const id = insIdOfKey(key);
  const closed = id ? st.marks[insMarkKey(id)] : undefined;
  return !(closed?.on && closed.at >= m.at);
}

/** งานนี้เสร็จแล้วหรือยัง (ไม่ต้องติ๊ก = เสร็จ) */
export const specialDone = (it: SpecialItem, st: SpecialState): boolean => !it.need || it.keys.every((k) => keyTicked(k, st));
/** ติ๊กจากหน้าแพ็ค → เลิกติ๊กได้ (งานที่กดเสร็จมาจากหน้าคำสั่งพิเศษ เลิกติ๊กจากหน้าแพ็คไม่ได้) */
export const specialUntickable = (it: SpecialItem, st: SpecialState): boolean => specialDone(it, st) && it.keys.some((k) => st.marks[k]?.on);
/** หัวหน้าอนุญาตให้ข้ามงานนี้ */
const allowed = (it: SpecialItem, st: SpecialState): boolean => !!st.unlock?.on && it.keys.every((k) => st.unlock!.keys.includes(k));

/** งานที่ยังไม่เสร็จ (ไม่สนการปลดล็อก) */
export const specialTodo = (items: SpecialItem[], st: SpecialState): SpecialItem[] => items.filter((i) => !specialDone(i, st));
/** งานที่ยังขวางการจบออเดอร์อยู่ */
export const specialLeft = (items: SpecialItem[], st: SpecialState): SpecialItem[] => specialTodo(items, st).filter((i) => !allowed(i, st));
/** งานที่ต้องทำทั้งหมดของออเดอร์ (รวมที่เสร็จแล้ว) — ไว้โชว์ "เสร็จ 1/3" */
export const specialJobs = (items: SpecialItem[], st: SpecialState): SpecialItem[] => items.filter((i) => i.need || specialUntickable(i, st));

/** ติ๊ก/เลิกติ๊ก → ชุดคีย์ที่เปลี่ยน */
export const markKeys = (keys: string[], on: boolean, at: string, by: string | null): Record<string, SpecialMark> =>
  Object.fromEntries(keys.map((k) => [k, { on, at, by }]));

/**
 * คำสั่งไหนต้องเปลี่ยนสถานะ หลังติ๊ก/เลิกติ๊ก
 *   close  = ยัง "ยังไม่ทำ" แต่ติ๊กครบทุกงานของคำสั่งนั้นแล้ว
 *   reopen = หน้าแพ็คเคยกดเสร็จให้ แล้วมีคนเลิกติ๊กงานของคำสั่งนั้น (ที่คนกดเสร็จเองจากหน้าคำสั่งพิเศษ ไม่แตะ)
 */
export function instructionMoves(ins: { id: string; status: string }[], items: SpecialItem[], st: SpecialState): { close: string[]; reopen: string[] } {
  const close: string[] = [], reopen: string[] = [];
  for (const i of ins) {
    const mine = items.filter((it) => it.keys.some((k) => insIdOfKey(k) === i.id));
    if (i.status !== "done") {
      const need = mine.filter((it) => it.need);
      if (need.length && need.every((it) => it.keys.filter((k) => insIdOfKey(k) === i.id).every((k) => keyTicked(k, st)))) close.push(i.id);
    } else if (st.marks[insMarkKey(i.id)]?.on && mine.some((it) => it.keys.some((k) => insIdOfKey(k) === i.id && st.marks[k] && !st.marks[k].on))) reopen.push(i.id);
  }
  return { close, reopen };
}

/** ข้อความบอกว่าติดงานไหน (หน้าแพ็ค + API ใช้ข้อความเดียวกัน) */
export function specialBlockText(left: SpecialItem[], lang: "th" | "en" = "th"): string {
  const names = left.map((i) => i.label).join(", ");
  return lang === "en" ? `Can't finish yet — special work not ticked: ${names}` : `ยังแพ็คไม่ได้ ต้องทำงานพิเศษให้เสร็จก่อน: ${names}`;
}
