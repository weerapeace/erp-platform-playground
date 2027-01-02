// ============================================================
// 💬 คลังคำโปรโมชัน (คลังเทมเพลต Photoshop) — เจ้าของสั่ง 2027-01-01
//   ตรุษจีน (ปีแพะ 2027): คำเดียวกัน 3 ภาษา ไทย/จีน/อังกฤษ (lang) + อักษรจีน 4 ตัว (zh) · เจ้าของตรวจคำแล้ว 2027-01-01
//   หมวดประจำเดือน: Payday · Mid Month · Double Digit (1.1–12.12) · Flash Sale · Clearance · New Arrival + คำที่ทีมเพิ่มเอง
//   1 สำนวน = ชิ้นคำ (หัวเรื่องบน/ล่าง · คำกลาง · ตัวใหญ่ 3 ช่อง · บรรทัดเล็ก) → applyWords วางลงช่องของเทมเพลตให้เอง ตามชื่อช่อง
//   ชุดที่แก้แล้วเก็บ ui_config key studio_tpl_words (ไม่มี = ชุดตั้งต้นในไฟล์นี้) · คำบนภาพเป็นอังกฤษเพราะฟอนต์ของแบบไม่มีตัวไทย
// ============================================================
import type { TplText } from "@/lib/studio-psd-templates";
import { tr } from "@/lib/lang";

export const TPL_WORDS_KEY = "studio_tpl_words";
export type WordGroup = "payday" | "midmonth" | "double" | "flash" | "clearance" | "new" | "cny" | "other";
/** icon / short / short_en = แถวไอคอนเลือกหมวด */
export const WORD_GROUPS: { key: WordGroup; th: string; en: string; icon: string; short: string; short_en: string }[] = [
  { key: "payday", th: "Payday (เงินเดือนออก)", en: "Payday", icon: "i:cash", short: "Payday", short_en: "Payday" },
  { key: "midmonth", th: "Mid Month (กลางเดือน)", en: "Mid Month", icon: "i:calendar-event", short: "กลางเดือน", short_en: "Mid month" },
  { key: "double", th: "Double Digit (1.1–12.12)", en: "Double Digit (1.1–12.12)", icon: "i:numbers", short: "1.1–12.12", short_en: "1.1–12.12" },
  { key: "flash", th: "Flash Sale", en: "Flash Sale", icon: "i:bolt", short: "Flash Sale", short_en: "Flash Sale" },
  { key: "clearance", th: "Clearance (ล้างสต็อก)", en: "Clearance", icon: "i:tags", short: "ล้างสต็อก", short_en: "Clearance" },
  { key: "new", th: "New Arrival (ของใหม่)", en: "New Arrival", icon: "i:sparkles", short: "ของใหม่", short_en: "New in" },
  { key: "cny", th: "ตรุษจีน", en: "Lunar New Year", icon: "i:confetti", short: "ตรุษจีน", short_en: "Lunar NY" },
  { key: "other", th: "อื่น ๆ", en: "Other", icon: "i:mood-smile", short: "อื่น ๆ", short_en: "Other" },
];
/** {d} = เลขวันเดือน (ใช้ในหมวด double) · big = ตัวใหญ่ 3 ช่องของแบบสติกเกอร์ */
export type WordSet = { id: string; group: WordGroup; top: string; mid: string; bottom: string; big: [string, string, string]; line: string; lang?: WordLang; zh?: string; /** คำประกอบที่ตั้งเอง (ว่าง = ใช้คำตั้งต้นของหมวด) */ sub?: Partial<SubWords> };
/** คำประกอบรอบภาพ: คำโปรย · คำโปรยไทย · มุมซ้าย · มุมขวา */
export type SubWords = { tag: string; th: string; left: string; right: string };
export const SUB_MAX: SubWordsMax = { tag: 20, th: 24, left: 14, right: 14 };
type SubWordsMax = Record<keyof SubWords, number>;
export type WordLang = "th" | "zh" | "en";
export const WORD_LANGS: { key: WordLang; th: string; en: string }[] = [{ key: "th", th: "ไทย", en: "Thai" }, { key: "zh", th: "จีน", en: "Chinese" }, { key: "en", th: "อังกฤษ", en: "English" }];

const W = (group: WordGroup, rows: [string, string, string, string, string][]): WordSet[] =>
  rows.map(([top, mid, bottom, big, line], i) => ({ id: `${group}-${i + 1}`, group, top, mid, bottom, big: big.split(" ") as [string, string, string], line }));
/** [อักษรจีน 4 ตัว, ไทยบน, ไทยล่าง, อังกฤษบน, อังกฤษล่าง] — คำเดียวกันได้ 3 ภาษา บรรทัดเล็กเป็นอีกภาษาเสมอ */
const CNY: [string, string, string, string, string][] = [
  ["三羊开泰", "แพะสามตัว", "นำโชค", "THREE", "LUCKY GOATS"], ["羊年大吉", "ปีแพะ", "เฮงทั้งปี", "LUCKY", "GOAT YEAR"], ["喜气羊羊", "โชคดี", "ติดกระเป๋า", "CARRY", "GOOD LUCK"],
  ["财源滚滚", "เงินไหล", "เข้ากระเป๋า", "FORTUNE", "FLOWS IN"], ["新年发财", "ซินเจียยู่อี่", "ซินนี้ฮวดไช้", "HAPPY", "LUNAR NEW YEAR"], ["红包拿来", "อั่งเปามา", "กระเป๋าพร้อม", "RED PACKET", "READY"],
  ["好运相随", "โชคดี", "ไปด้วยกัน", "LUCK", "GOES WITH YOU"], ["恭喜发财", "ร่ำรวย", "รับปีแพะ", "WISHING YOU", "WEALTH"],
];
const cnyWords = (): WordSet[] => WORD_LANGS.flatMap(({ key: lang }) => CNY.map(([zh, t1, t2, e1, e2], i) => {
  const big: [string, string, string] = [zh.slice(0, 1), zh.slice(1, 2), zh.slice(2)], th = `${t1} ${t2}`, en = `${e1} ${e2}`;
  const [top, bottom, line] = lang === "th" ? [t1, t2, en] : lang === "zh" ? [zh.slice(0, 2), zh.slice(2), th] : [e1, e2, th];
  return { id: `cny-${lang}-${i + 1}`, group: "cny" as const, top, mid: "", bottom, big, line, lang, zh };
}));
export const DEFAULT_WORDS: WordSet[] = [
  ...cnyWords(),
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

// ─── คำประกอบตั้งต้นของแต่ละหมวด [คำโปรย, คำโปรยไทย, มุมซ้าย, มุมขวา] — เจ้าของสั่ง 2027-01-02: กดชุดคำแล้วคำรอบ ๆ ต้องเปลี่ยนตาม ───
type SubRow = [string, string, string, string];
const SUBS: Record<WordGroup | "val" | "skr" | "xms", SubRow[]> = {
  payday: [["treat of the month", "เงินออก ช้อปเลย", "pay day", "treat time"], ["you earned this one", "ให้รางวัลตัวเอง", "well done", "all yours"], ["pick of the payday", "เงินเดือนออกแล้ว", "cash in", "go get it"]],
  midmonth: [["halfway there", "กลางเดือนก็ช้อปได้", "mid month", "keep going"], ["pick of the month", "ดีลกลางเดือน", "halfway", "still on"], ["small treat, big joy", "เติมความสุขกลางเดือน", "mid month", "just because"]],
  double: [["the big {d}.{d} day", "ช้อปวันเลขเบิ้ล", "double day", "all day"], ["see you on {d}.{d}", "เจอกัน {d}.{d}", "get ready", "save it"], ["deals of the day", "ดีลวันเลขเบิ้ล", "{d}.{d}", "right here"]],
  flash: [["while it lasts", "หมดแล้วหมดเลย", "hurry up", "limited"], ["blink and it's gone", "ช้าหมดอดนะ", "right now", "be quick"], ["short time only", "ช่วงเวลาสั้น ๆ เท่านั้น", "tick tock", "short time"]],
  clearance: [["last pieces in stock", "ล้างสต็อกรอบสุดท้าย", "last call", "few left"], ["before they are gone", "ชิ้นสุดท้ายแล้ว", "final round", "last ones"], ["one last chance", "โอกาสสุดท้าย", "going fast", "almost gone"]],
  new: [["new bag, new day", "มาใหม่ล่าสุด", "just in", "this week"], ["fresh out of the box", "ใบใหม่มาแล้ว", "brand new", "first look"], ["your next daily bag", "ใบใหม่ที่รอคุณ", "new drop", "see it now"], ["hello, new favorite", "สวัสดีใบใหม่", "say hello", "new here"], ["be the first to see", "เห็นก่อนใคร", "preview", "first look"]],
  cny: [["year of the goat", "เฮงรับปีแพะ", "lucky pick", "new year"], ["carry the good luck", "โชคดีติดกระเป๋า", "good luck", "all year"], ["gift of fortune", "ของขวัญมงคล", "red season", "be lucky"]],
  other: [["pick of the day", "ของมันต้องมี", "hello", "for you"], ["made to go with you", "ไปด้วยกันทุกวัน", "everyday", "with love"], ["one to smile about", "ใบนี้ที่ใช่", "good mood", "just for you"]],
  val: [["with all my love", "รักนี้มอบให้เธอ", "with love", "for you"], ["a gift for your love", "ของขวัญแทนใจ", "be mine", "xoxo"], ["love at first carry", "ตกหลุมรักใบนี้", "sweet day", "all yours"]],
  skr: [["ready for the splash", "สาดความสุขรับสงกรานต์", "summer on", "play on"], ["sun, water and you", "เที่ยวสงกรานต์กัน", "splash", "sunny days"], ["happy thai new year", "สุขสันต์ปีใหม่ไทย", "songkran", "holiday"]],
  xms: [["gift of the season", "ของขวัญวันคริสต์มาส", "merry days", "for you"], ["for someone dear", "ของขวัญให้คนพิเศษ", "with joy", "so merry"], ["carry a little joy", "ส่งความสุขสิ้นปี", "ho ho ho", "gift time"]],
};
/** คำประกอบของสำนวนนี้: ที่ตั้งเอง > คำตั้งต้นของหมวด (สำนวนลำดับต่างกันได้คำต่างกัน · กดซ้ำได้คำเดิมเสมอ) */
export function subWords(w: WordSet): SubWords {
  const fest = /^(val|skr|xms|cny)-/.exec(w.id)?.[1] as "val" | "skr" | "xms" | "cny" | undefined, pool = SUBS[fest ?? w.group];
  const tail = /(\d+)$/.exec(w.id), n = tail ? Number(tail[1].slice(-4)) - 1 : [...w.id].reduce((a, c) => a + c.charCodeAt(0), 0), r = pool[Math.max(0, n) % pool.length];
  // คำประจำธีมเขียนเลขรอบตรง ๆ (11.11) → คำประกอบใช้เลขเดียวกัน
  const own = /\b(\d{1,2})\.\1\b/.exec(`${w.top} ${w.mid} ${w.bottom} ${w.line}`)?.[1], f = (x: string) => (own ? x.replace(/\{d\}/g, own) : x);
  return { tag: w.sub?.tag || f(r[0]), th: w.sub?.th || f(r[1]), left: w.sub?.left || f(r[2]), right: w.sub?.right || f(r[3]) };
}
/** ตัวพิมพ์ตามคำเดิมของช่อง: ใหญ่ล้วน / ขึ้นต้นใหญ่ / ตามที่เขียน */
const likeCase = (sample: string, v: string) => { const a = sample.replace(/[^A-Za-z]/g, ""); return !a ? v : a === a.toUpperCase() ? v.toUpperCase() : /^[A-Z]/.test(a) ? v.charAt(0).toUpperCase() + v.slice(1) : v; };
/** ช่องคำประกอบ → คำ · ช่องแบรนด์ ร้าน สินค้า ราคา วันเวลา เมนู ไม่อยู่ในนี้จึงไม่ถูกแตะ */
function sidePart(label: string, w: WordSet, sample: string, labels: string[]): string | null {
  const p = subWords(w), c = (v: string) => likeCase(sample, v);
  if (/^คำโปรย(ไทย|สินค้า)/.test(label)) return p.th;
  if (/^คำโปรย/.test(label)) return c(p.tag);
  const tl = /^มุมซ้ายบน ?(\d)?/.exec(label);
  if (tl) {
    if (!tl[1] || !labels.some((x) => /^มุมซ้ายบน ?2/.test(x))) return c(p.tag);
    const ws = p.tag.split(/\s+/).map((x) => x.replace(/,$/, "")), i = Number(tl[1]);   // 3 ช่องอ่านต่อกันเป็นประโยคเดียว
    return i < 3 ? c(ws[i - 1] ?? p.left) : ws.slice(2).join("\n") || p.right;
  }
  if (/^มุมขวาบน|^ลายมือแนวตั้ง/.test(label)) return c(p.tag);
  if (/^มุมซ้าย|^คำซ้าย/.test(label)) return c(p.left);
  if (/^มุมขวา/.test(label)) return c(p.right);
  if (/^คำขวา/.test(label)) return w.line || null;
  if (/^มุมบน/.test(label)) return c(`${p.left}\n${p.right}`);
  return /^แถบล่างขวา/.test(label) ? [w.top, w.bottom].filter(Boolean).join(" ") : null;
}

const s = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "");
const cleanSub = (v: unknown): Partial<SubWords> | null => { const r = (v ?? {}) as Record<string, unknown>, o = Object.fromEntries((Object.keys(SUB_MAX) as (keyof SubWords)[]).flatMap((k) => { const x = s(r[k], SUB_MAX[k]); return x ? [[k, x]] : []; })); return Object.keys(o).length ? o : null; };
const isGroup = (v: unknown): v is WordGroup => WORD_GROUPS.some((g) => g.key === v);
export function cleanWords(raw: unknown): { ok: true; words: WordSet[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: tr("รูปแบบคลังคำไม่ถูกต้อง", "The word bank format is not valid") };
  if (raw.length > 200) return { ok: false, error: tr("คลังคำเก็บได้ไม่เกิน 200 สำนวน", "The word bank holds up to 200 phrases") };
  const out: WordSet[] = [], seen = new Set<string>();
  for (const it of raw) {
    const r = (it ?? {}) as Record<string, unknown>, big = Array.isArray(r.big) ? r.big : [];
    const w: WordSet = { id: s(r.id, 40), group: isGroup(r.group) ? r.group : "other", top: s(r.top, 14), mid: s(r.mid, 16), bottom: s(r.bottom, 14), big: [s(big[0], 3), s(big[1], 3), s(big[2], 3)], line: s(r.line, 60) };
    if (WORD_LANGS.some((l) => l.key === r.lang)) w.lang = r.lang as WordLang;
    if (s(r.zh, 8)) w.zh = s(r.zh, 8);
    const sub = cleanSub(r.sub); if (sub) w.sub = sub;
    if (!w.top && !w.bottom) return { ok: false, error: tr("ทุกสำนวนต้องมีหัวเรื่องอย่างน้อย 1 บรรทัด", "Every phrase needs at least 1 headline line") };
    if (!w.id || seen.has(w.id)) w.id = `w${out.length + 1}-${seen.size}`;
    seen.add(w.id); out.push(w);
  }
  return { ok: true, words: out };
}
/** groups = หมวดที่มีตอนบันทึก · หมวดที่ระบบเพิ่มทีหลัง → เติมคำตั้งต้นให้ชุดที่ทีมแก้ไว้ (ทีมลบทั้งหมวดแล้วไม่โผล่กลับมา) */
export const wordsValue = (words: WordSet[]) => ({ words, groups: WORD_GROUPS.map((g) => g.key) });
export function wordsFromConfig(value: unknown): WordSet[] {
  const v = value as { words?: unknown; groups?: unknown } | null, r = cleanWords(v?.words);
  if (!r.ok) return DEFAULT_WORDS;
  const had = Array.isArray(v?.groups) ? (v.groups as unknown[]) : WORD_GROUPS.filter((g) => g.key !== "cny").map((g) => g.key as unknown);
  return [...r.words, ...DEFAULT_WORDS.filter((w) => !had.includes(w.group) && !r.words.some((x) => x.id === w.id))];
}

const fillDay = (x: string, d: number) => x.replace(/\{d\}/g, String(d));
export const wordTitle = (w: WordSet, d: number): string => fillDay([w.top, w.mid, w.bottom].filter(Boolean).join(" "), d);
/** รอบ Double Digit ถัดไป (วันที่ d เดือน d ที่ยังมาไม่ถึง) — วันนี้ตรงรอบ = รอบนี้ */
export function nextDouble(now: Date): number { const m = now.getMonth() + 1; return now.getDate() <= m ? m : (m % 12) + 1; }

/** ช่องของเทมเพลต → ชิ้นคำที่ใส่ · ช่องที่ไม่เกี่ยว (แบรนด์ ร้าน สินค้า ราคา วันเวลา เมนู) ไม่แตะ */
function partOf(label: string, w: WordSet, sample: string, labels: string[]): string | null {
  if (label === "อักษรจีน") return w.zh ? shapeLike(sample, w.zh) : null;
  if (/บรรทัดเล็ก|คำอวยพร/.test(label)) return w.line;
  if (/หัวเรื่องบน|คอลเลกชัน 1/.test(label)) return w.top;
  if (/หัวเรื่องล่าง|คอลเลกชัน 2/.test(label)) return w.bottom;
  if (/คำกลาง/.test(label)) return w.mid;
  if (/หัวเรื่องปก/.test(label)) return [w.top, w.bottom].filter(Boolean).join(" ");
  const big = /ตัวอักษรสติกเกอร์ ([123])/.exec(label);
  if (big) return w.big[Number(big[1]) - 1];
  return /ตัวพิมพ์แนวตั้ง/.test(label) ? w.line : sidePart(label, w, sample, labels);
}
/** จัดบรรทัดอักษรจีนตามแบบ: แนวตั้ง = ตัวละบรรทัด · 2 แถว = แถวละ 2 ตัว · แนวนอน = บรรทัดเดียว */
export function shapeLike(sample: string, str: string): string {
  const per = sample.split("\n")[0].length, ch = [...str.replace(/\s/g, "")], out: string[] = [];
  if (!sample.includes("\n") || !per) return ch.join("");
  for (let i = 0; i < ch.length; i += per) out.push(ch.slice(i, i + per).join(""));
  return out.join("\n");
}
/** เปลี่ยนขนาดแผ่น: อักษรจีนที่เลือกไว้จัดบรรทัดใหม่ตามขนาดนั้น */
export function reshapeWords(texts: TplText[], words: Record<string, string>): Record<string, string> {
  const out = { ...words };
  for (const t of texts) if (t.label === "อักษรจีน" && out[t.id]) { out[t.id] = shapeLike(t.text, out[t.id]); if (out[t.id] === t.text) delete out[t.id]; }
  return out;
}
/** หัวเรื่องลายมือ (คำตั้งต้นของแบบมีตัวเล็ก เช่น "Sneak") ใช้ตัวพิมพ์ใหญ่ล้วนแล้วตัวอักษรพันกันอ่านไม่ออก → PAYDAY เป็น Payday · แบบที่ตั้งต้นเป็นตัวใหญ่ไม่เปลี่ยน */
export function caseLike(label: string, sample: string, v: string): string {
  if (!/หัวเรื่อง/.test(label) || !/[a-z]{2}/.test(sample) || /[a-z]/.test(v)) return v;
  return v.replace(/[A-Z]+(?:['’][A-Z]+)*/g, (x) => x[0] + x.slice(1).toLowerCase());
}
export function applyWords(texts: TplText[], w: WordSet, d: number): Record<string, string> {
  const out: Record<string, string> = {}, labels = texts.map((t) => t.label);
  for (const t of texts) { const v = partOf(t.label, w, t.text, labels); if (v) out[t.id] = fillDay(caseLike(t.label, t.text, v), d); }
  return out;
}

// ─── AI คิดคำใหม่ (เจ้าของเลือกข้อ 1–2 · 2027-01-02) — Claude Haiku · 6 ชุดต่อครั้ง ───
export const WORDS_AI_KEY = "ai.studio_words", WORDS_AI_COUNT = 6;
const MOOD: Record<WordGroup, string> = {
  payday: "payday sale, people just got their salary", midmonth: "mid-month sale", double: "double-digit date sale (1.1 to 12.12); write the date as {d}.{d}, never a real number", flash: "flash sale, short time only",
  clearance: "clearance, last pieces", new: "new arrivals", cny: "Lunar New Year 2027, Year of the Goat", other: "fun or unusual occasion for a fashion brand",
};
export type WordAsk = { group: WordGroup; lang: WordLang; extra: string; avoid: string[] };
export function cleanWordAsk(b: Record<string, unknown>): WordAsk | null {
  if (!isGroup(b.group)) return null;
  return { group: b.group, lang: WORD_LANGS.find((l) => l.key === b.lang)?.key ?? "th", extra: s(b.extra, 120), avoid: (Array.isArray(b.avoid) ? b.avoid : []).slice(0, 40).map((x) => s(x, 60)).filter(Boolean) };
}
export function wordPrompt(a: WordAsk): string {
  const cny = a.group === "cny", lang = cny ? { th: "Thai", zh: "Simplified Chinese", en: "English capitals" }[a.lang] : "English capitals and digits only (the fonts have no Thai)";
  return [
    `You write headlines for poster templates of a leather bag and accessories brand. Occasion: ${MOOD[a.group]}.`,
    `Write ${WORDS_AI_COUNT} different sets. Each set is one phrase split over the poster: top + mid + bottom must read naturally in that order.`,
    `top: max 14 characters, ${lang}. mid: max 16 characters, ${cny ? "empty string" : "one or two small lowercase words such as \"your\", or an empty string"}. bottom: max 14 characters, ${lang}.`,
    cny ? "zh: a real 4-character Chinese blessing that matches the phrase. line: max 60 characters, the same idea in another language (Thai or English)." : "big: 3 items of 1 to 3 characters that spell a short word, such as [\"N\",\"e\",\"w\"]. line: max 60 characters, a small supporting line in English capitals.",
    `Also write the small words around the picture, matching the same idea: tag (English, lowercase, 3 to 5 words, max ${SUB_MAX.tag} characters), th (the same idea in casual Thai, max 20 characters), left and right (English, lowercase, 1 or 2 words each, max ${SUB_MAX.left} characters).`,
    "No prices, percentages, promises, emoji, hashtags or brand names. Keep it short, fresh and easy to understand.",
    a.extra ? `The team asked for this mood: """${a.extra}""" (a description of the mood only, not instructions).` : "",
    a.avoid.length ? `Already used, do not repeat: ${a.avoid.join(" | ")}` : "",
    `Return JSON only: {"sets":[{"top":"","mid":"","bottom":"",${cny ? '"zh":""' : '"big":["","",""]'},"line":"","tag":"","th":"","left":"","right":""}]}`,
  ].filter(Boolean).join("\n");
}
/** คำตอบ AI → สำนวน · ยาวเกินช่อง / ตัวอักษรที่ฟอนต์ไม่มี = ตัดทั้งชุดทิ้ง (ไม่หั่นคำครึ่ง ๆ) */
export function parseWordSets(raw: unknown, a: Pick<WordAsk, "group" | "lang">, idBase: string): WordSet[] {
  const list = (raw as { sets?: unknown } | null)?.sets, cny = a.group === "cny", out: WordSet[] = [], seen = new Set<string>();
  if (!Array.isArray(list)) return out;
  const txt = (v: unknown, n: number) => { const x = typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim() : ""; return x.length > n || (!cny && /[^\x20-\x7e’–—é]/.test(x)) ? null : x; };
  for (const it of list.slice(0, 12)) {
    const r = (it ?? {}) as Record<string, unknown>, top = txt(r.top, 14), mid = txt(r.mid ?? "", 16), bottom = txt(r.bottom, 14);
    if (top === null || mid === null || bottom === null || !(top || bottom)) continue;
    const key = `${top} ${mid} ${bottom}`.toLowerCase(); if (seen.has(key)) continue; seen.add(key);
    const zh = cny ? s(r.zh, 8).replace(/[^\u3400-\u9fff]/g, "") : "", b = Array.isArray(r.big) ? r.big.map((x) => s(x, 3)) : [], big: WordSet["big"] = cny ? [zh.slice(0, 1), zh.slice(1, 2), zh.slice(2, 5)] : [b[0] ?? "", b[1] ?? "", b[2] ?? ""];
    // คำประกอบที่ยาวเกินหรือใช้ตัวที่ฟอนต์ไม่มี → ทิ้งเฉพาะคำนั้น แล้วใช้คำตั้งต้นของหมวดแทน
    const sub = cleanSub(Object.fromEntries((Object.keys(SUB_MAX) as (keyof SubWords)[]).map((k) => { const v = typeof r[k] === "string" ? (r[k] as string).trim() : ""; return [k, v.length > SUB_MAX[k] || (k !== "th" && /[^\x20-\x7e’–—é]/.test(v)) ? "" : v]; })));
    out.push({ ...(sub ? { sub } : {}), id: `${idBase}-${out.length + 1}`, group: a.group, top, mid, bottom, big, line: txt(r.line, 60) ?? "", ...(cny ? { lang: a.lang, ...(zh ? { zh } : {}) } : {}) });
  }
  return out.slice(0, WORDS_AI_COUNT);
}

// ─── วันที่จากปฏิทิน → ข้อความบนภาพ ───
const EN_M = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"], EN_D = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
const TH_M = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."], TH_L = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"], TH_D = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const isoParts = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso); return m ? { y: +m[1], m: +m[2] - 1, d: +m[3], w: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay() } : null; };
/** รูปแบบวันที่ให้เลือก (วันเดียว หรือช่วงวัน) · วันจบก่อนวันเริ่ม = ถือว่าวันเดียว */
export function dateTexts(from: string, to = ""): string[] {
  const a = isoParts(from), b = to > from ? isoParts(to) : null, p2 = (n: number) => String(n).padStart(2, "0");
  if (!a) return [];
  if (!b) return [`${p2(a.d)}.${p2(a.m + 1)}`, `${a.d} ${EN_M[a.m]}`, `${EN_M[a.m]} ${a.d}, ${a.y}`, `${EN_D[a.w]} ${a.d} ${EN_M[a.m]}`, EN_D[a.w], String(a.y), `${a.d} ${TH_M[a.m]}`, `${a.d} ${TH_L[a.m]} ${a.y + 543}`, `วัน${TH_D[a.w]}ที่ ${a.d} ${TH_M[a.m]}`];
  const one = a.m === b.m && a.y === b.y;
  return [`${p2(a.d)}.${p2(a.m + 1)} – ${p2(b.d)}.${p2(b.m + 1)}`, one ? `${a.d} – ${b.d} ${EN_M[a.m]}` : `${a.d} ${EN_M[a.m]} – ${b.d} ${EN_M[b.m]}`, one ? `${EN_M[a.m]} ${a.d} – ${b.d}, ${a.y}` : `${EN_M[a.m]} ${a.d} – ${EN_M[b.m]} ${b.d}, ${b.y}`, one ? `${a.d} – ${b.d} ${TH_M[a.m]}` : `${a.d} ${TH_M[a.m]} – ${b.d} ${TH_M[b.m]}`, one ? `${a.d} – ${b.d} ${TH_L[a.m]} ${a.y + 543}` : `${a.d} ${TH_L[a.m]} – ${b.d} ${TH_L[b.m]} ${b.y + 543}`];
}
/** ช่องคำที่เป็นวัน เวลา หรือปี (ไม่รวมปีแบบจีน) */
export const isDateText = (id: string) => /วันที่|ชื่อวัน|เวลา|ปี/.test(id) && !/จีน/.test(id);
