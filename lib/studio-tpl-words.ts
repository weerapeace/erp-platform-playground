// ============================================================
// 💬 คลังคำโปรโมชัน (คลังเทมเพลต Photoshop) — เจ้าของสั่ง 2027-01-01
//   หมวดประจำเดือน: Payday · Mid Month · Double Digit (1.1–12.12) · Flash Sale · Clearance · New Arrival + คำที่ทีมเพิ่มเอง
//   1 สำนวน = ชิ้นคำ (หัวเรื่องบน/ล่าง · คำกลาง · ตัวใหญ่ 3 ช่อง · บรรทัดเล็ก) → applyWords วางลงช่องของเทมเพลตให้เอง ตามชื่อช่อง
//   ชุดที่แก้แล้วเก็บ ui_config key studio_tpl_words (ไม่มี = ชุดตั้งต้นในไฟล์นี้) · คำบนภาพเป็นอังกฤษเพราะฟอนต์ของแบบไม่มีตัวไทย
// ============================================================
import type { TplText } from "@/lib/studio-psd-templates";

export const TPL_WORDS_KEY = "studio_tpl_words";
export type WordGroup = "payday" | "midmonth" | "double" | "flash" | "clearance" | "new" | "other";
export const WORD_GROUPS: { key: WordGroup; th: string; en: string }[] = [
  { key: "payday", th: "Payday (เงินเดือนออก)", en: "Payday" },
  { key: "midmonth", th: "Mid Month (กลางเดือน)", en: "Mid Month" },
  { key: "double", th: "Double Digit (1.1–12.12)", en: "Double Digit (1.1–12.12)" },
  { key: "flash", th: "Flash Sale", en: "Flash Sale" },
  { key: "clearance", th: "Clearance (ล้างสต็อก)", en: "Clearance" },
  { key: "new", th: "New Arrival (ของใหม่)", en: "New Arrival" },
  { key: "other", th: "อื่น ๆ", en: "Other" },
];
/** {d} = เลขวันเดือน (ใช้ในหมวด double) · big = ตัวใหญ่ 3 ช่องของแบบสติกเกอร์ */
export type WordSet = { id: string; group: WordGroup; top: string; mid: string; bottom: string; big: [string, string, string]; line: string };

const W = (group: WordGroup, rows: [string, string, string, string, string][]): WordSet[] =>
  rows.map(([top, mid, bottom, big, line], i) => ({ id: `${group}-${i + 1}`, group, top, mid, bottom, big: big.split(" ") as [string, string, string], line }));
export const DEFAULT_WORDS: WordSet[] = [
  ...W("payday", [
    ["PAYDAY", "your", "TREAT", "P a y", "TREAT YOURSELF, IT'S PAYDAY"], ["PAYDAY", "big", "SALE", "P a y", "PAYDAY SALE IS ON"], ["HELLO", "it's", "PAYDAY", "Y a y", "YOU EARNED IT"],
    ["JUST", "got", "PAID", "P a y", "JUST GOT PAID, GET THE BAG"], ["SECURE", "the", "BAG", "B a g", "SECURE THE BAG THIS PAYDAY"], ["PAYDAY", "pick", "ME UP", "Y e s", "A LITTLE PAYDAY PICK ME UP"]]),
  ...W("midmonth", [
    ["MID", "month", "SALE", "M i d", "MID MONTH SALE"], ["MIDWAY", "little", "TREAT", "M i d", "HALFWAY THERE, TREAT YOURSELF"], ["MIDDLE", "of the", "MONTH", "M i d", "GOOD THINGS, MIDDLE OF THE MONTH"],
    ["MONTHLY", "your", "REFRESH", "M i d", "YOUR MID MONTH REFRESH"], ["HALF", "way", "HAPPY", "Y a y", "HALFWAY TO PAYDAY"]]),
  ...W("double", [
    ["{d}.{d}", "mega", "SALE", "{d} / {d}", "{d}.{d} MEGA SALE"], ["{d}.{d}", "the", "DROP", "{d} / {d}", "THE {d}.{d} DROP"], ["DOUBLE", "{d}.{d}", "DEALS", "{d} / {d}", "DOUBLE DAY, DOUBLE DEALS {d}.{d}"],
    ["SEE YOU", "on", "{d}.{d}", "{d} / {d}", "SAVE THE DATE {d}.{d}"], ["ONE DAY", "only", "{d}.{d}", "{d} / {d}", "{d}.{d} ONE DAY ONLY"]]),
  ...W("flash", [
    ["FLASH", "the", "SALE", "N o w", "FLASH SALE, BE QUICK"], ["BLINK", "and it's", "GONE", "G o !", "BLINK AND IT'S GONE"], ["HURRY", "be", "QUICK", "G o !", "FLASH SALE, WHILE IT LASTS"],
    ["RIGHT", "here", "NOW", "N o w", "LIMITED TIME ONLY"], ["TICK", "it's", "TOCK", "N o w", "THE CLOCK IS TICKING"]]),
  ...W("clearance", [
    ["LAST", "the", "CALL", "B y e", "CLEARANCE, LAST CALL"], ["FINAL", "our", "SALE", "B y e", "FINAL CLEARANCE SALE"], ["GOING", "almost", "GONE", "B y e", "GOING, GOING, GONE"],
    ["LAST", "one", "CHANCE", "E n d", "LAST CHANCE TO TAKE IT HOME"], ["CLEAR", "it all", "OUT", "O u t", "WAREHOUSE CLEARANCE"]]),
  ...W("new", [
    ["NEW", "just", "IN", "N e w", "NEW IN THIS WEEK"], ["JUST", "has", "LANDED", "N e w", "JUST LANDED"], ["FRESH", "the", "DROP", "N e w", "A FRESH DROP FOR YOU"],
    ["HELLO", "it's", "NEWNESS", "H e y", "SAY HELLO TO SOMETHING NEW"], ["FIRST", "a", "LOOK", "1 s t", "FIRST LOOK, NEW ARRIVALS"], ["MEET", "your new", "CRUSH", "N e w", "MEET YOUR NEW EVERYDAY BAG"], ["NEW", "season", "MOOD", "N e w", "NEW SEASON, NEW MOOD"]]),
];

const s = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
const isGroup = (v: unknown): v is WordGroup => WORD_GROUPS.some((g) => g.key === v);
export function cleanWords(raw: unknown): { ok: true; words: WordSet[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "รูปแบบคลังคำไม่ถูกต้อง" };
  if (raw.length > 200) return { ok: false, error: "คลังคำเก็บได้ไม่เกิน 200 สำนวน" };
  const out: WordSet[] = [], seen = new Set<string>();
  for (const it of raw) {
    const r = (it ?? {}) as Record<string, unknown>, big = Array.isArray(r.big) ? r.big : [];
    const w: WordSet = { id: s(r.id, 40), group: isGroup(r.group) ? r.group : "other", top: s(r.top, 14), mid: s(r.mid, 16), bottom: s(r.bottom, 14), big: [s(big[0], 3), s(big[1], 3), s(big[2], 3)], line: s(r.line, 60) };
    if (!w.top && !w.bottom) return { ok: false, error: "ทุกสำนวนต้องมีหัวเรื่องอย่างน้อย 1 บรรทัด" };
    if (!w.id || seen.has(w.id)) w.id = `w${out.length + 1}-${seen.size}`;
    seen.add(w.id); out.push(w);
  }
  return { ok: true, words: out };
}
export const wordsFromConfig = (value: unknown): WordSet[] => { const r = cleanWords((value as { words?: unknown } | null)?.words); return r.ok ? r.words : DEFAULT_WORDS; };

const fillDay = (x: string, d: number) => x.replace(/\{d\}/g, String(d));
export const wordTitle = (w: WordSet, d: number): string => fillDay([w.top, w.mid, w.bottom].filter(Boolean).join(" "), d);
/** รอบ Double Digit ถัดไป (วันที่ d เดือน d ที่ยังมาไม่ถึง) — วันนี้ตรงรอบ = รอบนี้ */
export function nextDouble(now: Date): number { const m = now.getMonth() + 1; return now.getDate() <= m ? m : (m % 12) + 1; }

/** ช่องของเทมเพลต → ชิ้นคำที่ใส่ · ช่องที่ไม่เกี่ยว (เมนู ลายเซ็น วันที่) ไม่แตะ */
function partOf(label: string, w: WordSet): string | null {
  if (/หัวเรื่องบน|คอลเลกชัน 1/.test(label)) return w.top;
  if (/หัวเรื่องล่าง|คอลเลกชัน 2/.test(label)) return w.bottom;
  if (/คำกลาง/.test(label)) return w.mid;
  if (/หัวเรื่องปก/.test(label)) return [w.top, w.bottom].filter(Boolean).join(" ");
  const big = /ตัวอักษรสติกเกอร์ ([123])/.exec(label);
  if (big) return w.big[Number(big[1]) - 1];
  return /ตัวพิมพ์แนวตั้ง/.test(label) ? w.line : null;
}
export function applyWords(texts: TplText[], w: WordSet, d: number): Record<string, string> {
  const out: Record<string, string> = {};
  for (const t of texts) { const v = partOf(t.label, w); if (v) out[t.id] = fillDay(v, d); }
  return out;
}
