/**
 * วางแผนคอนเทนต์แบบ Mass — ตัวคิดกลาง (ใช้ทั้งป๊อปในปฏิทินและ API)
 *   1) buildMassPlanPrompt — prompt สำเร็จรูปให้ก๊อปไปถาม AI ภายนอก (AI ในระบบใช้บริบทชุดเดียวกัน: buildMassPlanContext)
 *   2) parseMassPlanText   — อ่านคำตอบที่วางกลับมา (ตาราง | ของ ChatGPT / Tab จาก Excel / CSV) → แถวดิบ
 *   3) groupMassPlan       — รวมแถว "วัน + เวลา + หัวข้อ เดียวกัน" เป็นโพสต์เดียว (แคปชั่นแยกการ์ดตามแพลตฟอร์ม) + ตรวจ
 * กติกา: ไม่ทับของเดิมเด็ดขาด — ชนกับของเดิมแค่เตือน · หัวข้อ+วันเดียวกับของเดิม = ไม่ติ๊กให้ (กันลงชุดเดิมซ้ำ)
 * วันที่ทั้งหมดเป็น "YYYY-MM-DD" ตามปฏิทิน (ไม่แปลงเขตเวลา) · เวลาเป็น "HH:MM" เวลาไทยตามนาฬิกา
 */
import { parseTableText, parseDateCell } from "@/lib/paste-table";
import { captionLimitCheck } from "@/lib/caption-template";
import { tr } from "@/lib/lang";
import { PROMO_ROLE_META, type PromoRole } from "@/lib/marketing/promo-picks";
import { activeLinks, pieceUnits } from "@/lib/marketing/mass-links";
import { findPiece, matchPiece, minPhotos, pieceName, ratioFits, type PieceAsk, type PieceType } from "@/lib/marketing/mass-pieces";

export type MassPlatform = { code: string; label: string; useCaption: boolean; useHashtags: boolean; note?: string | null };
export type MassPillar = { id: string; name: string };
export type SpecialDay = { date: string; label: string };

/** วิธีเขียนต่อแพลตฟอร์ม (ค่าในโค้ด) — ต่อท้ายด้วยโน้ตจาก ⚙️ ตั้งค่าแพลตฟอร์ม (สัดส่วนรูป ฯลฯ) */
export const PLATFORM_WRITING_RULES: Record<string, string> = {
  facebook: "2–5 บรรทัด เล่าเรื่อง/ชวนคุย · แฮชแท็ก 2–3 · ปิดท้ายชวนทักแชทหรือกดลิงก์",
  instagram: "ประโยคแรกต้องหยุดนิ้ว · 3–6 บรรทัด · แฮชแท็ก 8–15 · บอกในไอเดียว่าเป็นรูปเดี่ยว/Carousel/Reels",
  tiktok: "Hook 1 ประโยคที่ดึงคนดูใน 3 วินาทีแรก · ไอเดียคลิป 3 ฉาก · แคปชั่นไม่เกิน 150 ตัวอักษร · แฮชแท็ก 3–5",
  youtube: "เน้นคลิปสั้น (Shorts) · หัวข้อชวนกด · คำอธิบาย 2–3 บรรทัด · แฮชแท็ก 3",
  pinterest: "คำอธิบายพินไม่เกิน 500 ตัวอักษร ใส่คำที่คนค้นหาจริง · แฮชแท็ก 2–5",
  x: "ไม่เกิน 280 ตัวอักษรรวมแฮชแท็ก · กระชับ ชวนกดลิงก์ · แฮชแท็ก 1–2",
  line_oa: "ข้อความบรอดแคสต์ไม่เกิน 3 บรรทัด · ไม่เกิน 2 ครั้ง/สัปดาห์ (ข้อความมีโควตา) · ต้องมีเหตุผลให้กด เช่น โปร/ของใหม่ · ไม่ต้องมีแฮชแท็ก",
  line_shopping: "ไม่ต้องเขียนแคปชั่นยาว · ขอไอเดียรูป/แบนเนอร์หน้าร้าน + ข้อความบนรูปสั้น ๆ",
  shopee: "ไม่ต้องเขียนแคปชั่น · ขอไอเดียแบนเนอร์/รูปแต่งหน้าร้าน + ข้อความบนรูปสั้น ๆ",
  lazada: "ไม่ต้องเขียนแคปชั่น · ขอไอเดียแบนเนอร์/รูปแต่งหน้าร้าน + ข้อความบนรูปสั้น ๆ",
  website: "หัวข้อแบนเนอร์หรือบทความ · ไม่ต้องมีแฮชแท็ก",
};

export function platformRule(p: MassPlatform): string {
  const base = PLATFORM_WRITING_RULES[p.code] ?? "เขียนให้เหมาะกับแพลตฟอร์มนี้";
  const off = !p.useCaption && !base.includes("ไม่ต้องเขียนแคปชั่น") ? " · แพลตฟอร์มนี้ลงแค่รูป ช่องแคปชั่นเว้นว่างได้" : "";
  const note = p.note?.trim() ? ` · รูปแบบรูป/คลิป: ${p.note.trim().replace(/\s*\n\s*/g, " / ")}` : "";
  return base + off + note;
}

// ── วันที่แบบปฏิทินล้วน (ไม่ขึ้นกับเขตเวลาของเครื่อง) ──
const pad = (n: number) => String(n).padStart(2, "0");
const keyOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (key: string) => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, (m || 1) - 1, d || 1)); };
export const addDaysKey = (key: string, n: number) => { const d = utc(key); d.setUTCDate(d.getUTCDate() + n); return keyOf(d); };
export const daysInRange = (start: string, end: string) => Math.max(0, Math.round((utc(end).getTime() - utc(start).getTime()) / 86400000) + 1);
/** วันในสัปดาห์ของ "YYYY-MM-DD" (0 = อาทิตย์ ตาม Date.getDay — ตรงกับคีย์เวลาแนะนำ) */
export const weekdayOf = (key: string) => utc(key).getUTCDay();
/** วันที่มีจริงในปฏิทินไหม (กัน 31 ก.พ. ที่ตัวอ่านวันที่ยอมผ่าน) */
export const isRealDate = (key: string) => /^\d{4}-\d{2}-\d{2}$/.test(key) && keyOf(utc(key)) === key;
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "2026-11-03" → "3 พ.ย. 2569" */
export function thaiDateLabel(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return `${d} ${TH_MON[(m || 1) - 1]} ${y + 543}`;
}
/** ช่วงเดือน "YYYY-MM" → วันแรก/วันสุดท้าย */
export function monthRange(ym: string): { start: string; end: string } {
  const [y, m] = ym.split("-").map(Number);
  return { start: `${ym}-01`, end: keyOf(new Date(Date.UTC(y, m, 0))) };
}

const FIXED_DAYS: Record<string, string> = {
  "1-1": "ปีใหม่", "2-14": "วาเลนไทน์", "4-13": "สงกรานต์", "8-12": "วันแม่", "12-5": "วันพ่อ", "12-25": "คริสต์มาส", "12-31": "ส่งท้ายปีเก่า",
};
/** วันสำคัญด้านการขายในช่วง (วันเลขเบิ้ล · เงินเดือนออก 25 · Black Friday · วันหยุดวันที่ตายตัว) — วันตามจันทรคติ (ลอยกระทง/ตรุษจีน) ไม่ได้คิดให้ */
export function specialDaysBetween(start: string, end: string): SpecialDay[] {
  const out: SpecialDay[] = [];
  const total = daysInRange(start, end);
  for (let i = 0; i < total && i < 400; i++) {
    const key = addDaysKey(start, i);
    const [y, m, d] = key.split("-").map(Number);
    const labels: string[] = [];
    if (m === d) labels.push(`${m}.${m}`);
    if (FIXED_DAYS[`${m}-${d}`]) labels.push(FIXED_DAYS[`${m}-${d}`]);
    if (d === 25) labels.push("เงินเดือนออก");
    if (m === 11) {
      const firstThu = 1 + ((4 - weekdayOf(`${y}-11-01`) + 7) % 7);
      if (d === firstThu + 22) labels.push("Black Friday");
    }
    if (labels.length) out.push({ date: key, label: labels.join(" · ") });
  }
  return out;
}

// ── ความถี่ต่อแพลตฟอร์ม: n ครั้ง ต่อสัปดาห์ หรือ ต่อเดือน (ช่องที่ลงไม่บ่อย เช่น LINE OA / YouTube) ──
export type MassFreqUnit = "week" | "month";
export type MassFreq = { n: number; unit: MassFreqUnit };
export const FREQ_MAX: Record<MassFreqUnit, number> = { week: 21, month: 90 };
const WEEKS_PER_MONTH = 52 / 12;
const DAYS_PER_MONTH = 365.25 / 12;

/** ค่าตั้งต้นตอนติ๊กแพลตฟอร์ม + ช่วงที่ใช้กันทั่วไป (ค่าประมาณให้พอมีหลัก ไม่ใช่กฎ) */
export const PLATFORM_FREQ_HINT: Record<string, { def: MassFreq; text: string }> = {
  shopee: { def: { n: 2, unit: "week" }, text: "2–3/สัปดาห์" },
  lazada: { def: { n: 1, unit: "week" }, text: "1–2/สัปดาห์" },
  website: { def: { n: 1, unit: "week" }, text: "1/สัปดาห์" },
  instagram: { def: { n: 3, unit: "week" }, text: "3–5/สัปดาห์" },
  tiktok: { def: { n: 3, unit: "week" }, text: "3–7/สัปดาห์" },
  facebook: { def: { n: 3, unit: "week" }, text: "3–5/สัปดาห์" },
  line_oa: { def: { n: 2, unit: "month" }, text: "2–4/เดือน (ข้อความมีโควตา)" },
  youtube: { def: { n: 2, unit: "month" }, text: "1–4/เดือน" },
  pinterest: { def: { n: 3, unit: "week" }, text: "3–7/สัปดาห์" },
  x: { def: { n: 3, unit: "week" }, text: "3–7/สัปดาห์" },
  line_shopping: { def: { n: 1, unit: "week" }, text: "1–2/สัปดาห์" },
};
export const freqHint = (code: string) => PLATFORM_FREQ_HINT[code] ?? { def: { n: 3, unit: "week" as const }, text: "" };
/** ข้อความช่วงทั่วไปเป็นภาษาอังกฤษ (หน้าจอโหมด EN) */
export const freqHintTextEn = (text: string) => text.replace("/สัปดาห์", "/week").replace("/เดือน", "/month").replace("(ข้อความมีโควตา)", "(message quota)");
/** ตั้งเกินช่วงทั่วไปไหม (เทียบเป็นต่อเดือน เพื่อให้ต่างหน่วยกันเทียบได้) · แพลตฟอร์มที่ไม่มีช่วงทั่วไป = ไม่เตือน */
export function freqOverHint(code: string, f: MassFreq): boolean {
  const m = /(\d+)(?:–(\d+))?\/(สัปดาห์|เดือน)/.exec(PLATFORM_FREQ_HINT[code]?.text ?? "");
  if (!m) return false;
  const top: MassFreq = { n: Number(m[2] ?? m[1]), unit: m[3] === "เดือน" ? "month" : "week" };
  return monthlyFromFreq(f) > monthlyFromFreq(top);
}

/** ค่าที่ส่งมาจากหน้าเว็บ → ความถี่ที่ใช้ได้ (ผิดรูป = null) */
export function normFreq(v: unknown): MassFreq | null {
  const o = (v ?? {}) as { n?: unknown; unit?: unknown };
  const unit: MassFreqUnit = o.unit === "month" ? "month" : "week";
  const n = Math.round(Number(o.n));
  if (!Number.isFinite(n) || n < 1) return null;
  return { n: Math.min(FREQ_MAX[unit], n), unit };
}
/** จำนวนโพสต์ของแพลตฟอร์มนี้ในช่วงวันที่ (อย่างน้อย 1) */
export function countForRange(f: MassFreq, start: string, end: string): number {
  const days = daysInRange(start, end);
  return Math.max(1, Math.round(f.unit === "week" ? (f.n * days) / 7 : (f.n * days) / DAYS_PER_MONTH));
}

// ── วันที่ไม่ลง (เจ้าของเลือก 2026-12-28): กด/คลิกขวาวันในภาพรวมก่อนร่าง → ไม่วางโพสต์วันนั้น ──
/** โพสต์ของวันที่ข้าม: move = ย้ายไปวันอื่น (จำนวนรวมเท่าเดิม) · drop = ตัดทิ้ง (จำนวนลดตามวันที่เหลือ) */
export type MassSkipMode = "move" | "drop";
export type MassSkip = { days: ReadonlySet<string>; mode: MassSkipMode };
/** วันที่ยังลงได้ในช่วง (ตัดวันที่ข้ามออก) */
export function openDays(start: string, end: string, skip?: ReadonlySet<string> | null): string[] {
  return Array.from({ length: daysInRange(start, end) }, (_, i) => addDaysKey(start, i)).filter((d) => !skip?.has(d));
}
/** จำนวนโพสต์ในช่วงเมื่อมีวันที่ข้าม · ข้ามครบทุกวัน = 0 */
export function countForPlan(f: MassFreq, start: string, end: string, skip?: MassSkip | null): number {
  const base = countForRange(f, start, end);
  if (!skip?.days.size) return base;
  const open = openDays(start, end, skip.days).length;
  if (!open) return 0;
  return skip.mode === "move" ? base : Math.max(1, Math.round((base * open) / daysInRange(start, end)));
}
/** ค่าจากหน้าเว็บ → วันที่ข้ามที่ใช้ได้ (เฉพาะวันจริงในช่วง · ไม่ซ้ำ · เรียง) */
export function normSkipDays(v: unknown, start: string, end: string): string[] {
  return [...new Set((Array.isArray(v) ? v : []).map(String).filter((d) => isRealDate(d) && d >= start && d <= end))].sort();
}
/** วันที่ลงได้ที่ใกล้ date ที่สุด — เลือกวันที่ยังไม่มีโพสต์ก่อน · เต็มทุกวัน = วันที่โพสต์น้อยสุด · ห่างเท่ากัน = วันหลัง · ไม่มีวันเหลือ = null */
export function nearestOpenDay(date: string, o: { start: string; end: string; skip: ReadonlySet<string>; load: ReadonlyMap<string, number> }): string | null {
  const far = (d: string) => Math.abs(utc(d).getTime() - utc(date).getTime());
  return openDays(o.start, o.end, o.skip)
    .sort((a, b) => (o.load.get(a) ?? 0) - (o.load.get(b) ?? 0) || far(a) - far(b) || b.localeCompare(a))[0] ?? null;
}
/** ย้ายรายการที่ตกวันที่ข้ามไปวันที่ลงได้ใกล้สุด (ทีละรายการ นับรวมที่เพิ่งย้าย) → รายการใหม่ + จำนวนที่ย้าย · ไม่มีวันเหลือ = คงเดิม */
export function moveOffSkipDays<T extends { date: string }>(items: T[], o: { start: string; end: string; skip: ReadonlySet<string>; existingDates?: (string | null)[]; only?: (x: T) => boolean }): { items: T[]; moved: number } {
  const load = new Map<string, number>();
  const add = (d: string | null) => { if (d) load.set(d, (load.get(d) ?? 0) + 1); };
  (o.existingDates ?? []).forEach(add);
  items.forEach((x) => add(x.date));
  let moved = 0;
  const out = items.map((x) => {
    if (!o.skip.has(x.date) || (o.only && !o.only(x))) return x;
    const date = nearestOpenDay(x.date, { ...o, load });
    if (!date) return x;
    add(date); moved++;
    return { ...x, date };
  });
  return { items: out, moved };
}

export const freqLabel = (f: MassFreq) => `${f.n} ครั้ง/${f.unit === "week" ? "สัปดาห์" : "เดือน"}`;
/** ความถี่ → "เป้ารายเดือน" (content_plan_targets.monthly_count) */
export const monthlyFromFreq = (f: MassFreq) => Math.min(500, Math.max(1, f.unit === "month" ? f.n : Math.round(f.n * WEEKS_PER_MONTH)));
/** "เป้ารายเดือน" → ความถี่ที่อ่านง่าย: หารสัปดาห์ลงตัว (3/สัปดาห์ = 13/เดือน) แสดงเป็นต่อสัปดาห์ · ไม่ลงตัว/น้อยกว่า 4 = ต่อเดือน */
export function freqFromMonthly(m: number): MassFreq {
  const w = Math.round(m / WEEKS_PER_MONTH);
  if (m >= 4 && w <= FREQ_MAX.week && Math.round(w * WEEKS_PER_MONTH) === m) return { n: w, unit: "week" };
  if (m <= FREQ_MAX.month) return { n: m, unit: "month" };
  return { n: Math.min(FREQ_MAX.week, w), unit: "week" };
}
/** งานรูป/คลิปที่ทีมต้องผลิตจริง — ให้ลงเรื่องเดียวกันหลายแพลตฟอร์มได้ = อย่างน้อยเท่าแพลตฟอร์มที่ลงบ่อยสุด */
export function productionRange(counts: number[], share: boolean): { min: number; max: number } {
  const sum = counts.reduce((a, b) => a + b, 0);
  return { min: share && counts.length > 1 ? Math.max(0, ...counts) : sum, max: sum };
}

/** โพสต์ที่ทีมกำหนดไว้แล้วจากรายละเอียดของวัน (lib/marketing/mass-ideas) — ร่างจริงต้องมีครบ · title ว่าง = ให้ AI ตั้งจากไอเดีย */
export type FixedPost = { date: string; pieces: string[]; title: string; idea: string; products: { id: string; code: string; name: string }[]; images?: string[]; links?: { url: string; label?: string }[] };

export type MassPlanBrief = {
  brandName: string; start: string; end: string;
  /** ความถี่ต่อแพลตฟอร์ม (คีย์ = code) · ไม่มี = ค่าตั้งต้นของแพลตฟอร์มนั้น */
  freq: Record<string, MassFreq>;
  /** จำนวนต่อประเภทชิ้นงาน (lib/marketing/mass-pieces) — มี = ใช้แทน freq ของช่องทางนั้น */
  pieces?: PieceAsk[];
  /** เรื่องเดียวกันลงหลายแพลตฟอร์มได้ (ประหยัดงานถ่าย) · ไม่ระบุ = ได้ */
  share?: boolean;
  /** ประเภทที่เชื่อมเป็นโพสต์เดียวกัน (lib/marketing/mass-links) — มี = ใช้แทน share: ที่เชื่อม = ใบเดียวกัน ที่เหลือ = คนละเรื่อง */
  links?: string[][];
  /** โพสต์ที่ทีมเลือกไอเดียไว้แล้ว */
  fixed?: FixedPost[];
  platforms: MassPlatform[]; pillars: string[]; campaign: string;
  specialDays: SpecialDay[];
  /** วันที่ไม่ลงโพสต์ (YYYY-MM-DD ในช่วง) */
  skipDays?: string[];
  skipMode?: MassSkipMode;
  /** เวลาที่ใช้ประจำต่อวัน เช่น "อา 19:00 · จ 14:00" */
  recommendedTimes?: string;
  /** แนวทางการเขียนของแบรนด์ (พรอมต์แคปชั่นที่ตั้งไว้) */
  tone?: string;
  extra?: string;
  /** บรรทัดจากการ์ดรู้จักแบรนด์ (brandProfileLines) — ว่าง = ยังไม่ได้ทำการ์ด */
  brandProfile?: string[];
  /** เทรนด์ที่ทีมคัดไว้ในบอร์ด 🔥 เทรนด์ (activeTrends) */
  trends?: MassTrend[];
  /** สั่งให้ AI ข้างนอก (ChatGPT/Gemini) ค้นเว็บหาเทรนด์ล่าสุดก่อนวางแผน — ใช้กับ prompt ที่ก๊อปไปถามเท่านั้น */
  searchTrends?: boolean;
  /** รุ่นที่เลือกจาก SKU การตลาด — AI ใส่ "รหัสสินค้า" ต่อโพสต์ แล้วระบบผูกสินค้าให้ตอนลงปฏิทิน */
  products?: MassProduct[];
  /** ข้อมูลประกอบจากระบบ (ยอดขาย/โปร/รีวิว/ความจำทีม … · lib/marketing/mass-plan-context-server) */
  dataLines?: string[];
  /** จำนวนรูปในแผ่นรวมรูป (R01…) ที่แนบไปกับ prompt — มี = เพิ่มคอลัมน์ "รูปที่ใช้" */
  photoCount?: number;
  /** คำบรรยายรูปที่ AI อ่านเก็บไว้ (ลำดับตรงกับ R01…) · ว่าง = ยังไม่ได้อ่าน */
  photoDescs?: (string | null)[];
  /** true = AI ไม่เห็นแผ่นรวมรูป (AI ในระบบ) ใช้คำบรรยายแทน */
  photoTextOnly?: boolean;
};

/** แหล่งข้อมูลประกอบ prompt (ตัวโหลดอยู่ mass-plan-context-server) */
export const MASS_CONTEXT_SOURCES = ["stock", "posts", "promos", "albums", "reviews", "ratio", "memory"] as const;
export type MassContextSource = (typeof MASS_CONTEXT_SOURCES)[number];

/** รุ่น (Parent SKU) ที่จะดันช่วงนี้ — id ใช้ผูกคอนเทนต์ · code ให้ AI อ้างในตาราง */
export type MassProduct = { id: string; code: string; name: string; label?: string | null; intro?: string | null; /** วิธีโปรโมท (แท็บสินค้าน่าโปรโมท) → บอก AI ว่าจะใช้ตัวนี้ยังไง */ role?: PromoRole | null };
export const MASS_MAX_PRODUCTS = 30;

// ── เทรนด์จากบอร์ด 🔥 เทรนด์ (erp_creative_trends) ──
export type MassTrend = { title: string; summary: string; heat: string; url: string | null };
export type TrendRowLike = {
  id?: string;
  title: string; summary?: string | null; heat?: string | null; brand_id?: string | null; source_url?: string | null;
  start_date?: string | null; end_date?: string | null; is_active?: boolean | null;
};
const HEAT_TH: Record<string, string> = { hot: "มาแรงตอนนี้", rising: "กำลังมา", cooling: "เริ่มตกแล้ว" };
export const MASS_MAX_TRENDS = 8;
export const toMassTrend = (r: TrendRowLike): MassTrend =>
  ({ title: r.title.trim(), summary: (r.summary ?? "").replace(/\s*\n\s*/g, " · ").trim().slice(0, 300), heat: r.heat ?? "rising", url: r.source_url?.trim() || null });
/** ช่วงวันของเทรนด์ทับกับแผนไหม (ไม่มีวันเริ่ม/หมด = ทับ) */
export const trendInRange = (r: TrendRowLike, start: string, end: string) => (!r.end_date || r.end_date >= start) && (!r.start_date || r.start_date <= end);
/** บอร์ดเทรนด์ที่เลือกได้ในป๊อป = เปิดอยู่ · ของแบรนด์นี้หรือทุกแบรนด์ · เรียง: ยังไม่หมดอายุก่อน → มาแรง → กำลังมา → อื่น ๆ */
export function selectableTrends<T extends TrendRowLike>(rows: T[], brandId: string | null, start: string, end: string): T[] {
  const rank = (r: TrendRowLike) => (trendInRange(r, start, end) ? 0 : 10) + (r.heat === "hot" ? 0 : r.heat === "rising" ? 1 : 2);
  return rows.filter((r) => r.is_active !== false && (!r.brand_id || r.brand_id === brandId) && r.title?.trim()).sort((a, b) => rank(a) - rank(b));
}
/** เทรนด์ที่ใช้กับแผนนี้ได้ (ค่าตั้งต้น) = เปิดอยู่ · มาแรง/กำลังมา · ของแบรนด์นี้หรือทุกแบรนด์ · ช่วงวันทับกับแผน (ไม่มีวันหมด = ใช้ได้) */
export function activeTrends(rows: TrendRowLike[], brandId: string | null, start: string, end: string, limit = MASS_MAX_TRENDS): MassTrend[] {
  return selectableTrends(rows, brandId, start, end)
    .filter((r) => (r.heat === "hot" || r.heat === "rising") && trendInRange(r, start, end))
    .slice(0, limit)
    .map(toMassTrend);
}
export const trendLabel = (t: MassTrend) => `${t.title} (${HEAT_TH[t.heat] ?? t.heat})`;

export const MASS_PLAN_COLUMNS = ["วันที่", "เวลา", "แพลตฟอร์ม", "แนว", "หัวข้อ", "แคปชั่น", "แฮชแท็ก", "ไอเดียรูป/คลิป"] as const;
/** แคปชั่นในตารางต้องอยู่บรรทัดเดียว — ให้ AI ใช้เครื่องหมายนี้แทนการขึ้นบรรทัด แล้วระบบแปลงกลับ */
export const LINE_BREAK_MARK = "//";

/** บริบทร่วมของงานวางแผน (ใช้ทั้ง prompt ก๊อปไปถามเอง และ AI ในระบบ) */
export const briefFreq = (b: MassPlanBrief, code: string): MassFreq => b.freq[code] ?? freqHint(code).def;

export const briefSkip = (b: Pick<MassPlanBrief, "skipDays" | "skipMode">): MassSkip => ({ days: new Set(b.skipDays ?? []), mode: b.skipMode ?? "move" });

/** จำนวนรูป/คลิปที่ทีมทำจริง: มีการเชื่อม = นับตรง (กลุ่มละ 1 ชิ้น) · ไม่มี = ช่วงประมาณแบบเดิม */
export function briefProduction(b: MassPlanBrief, start = b.start, end = b.end): { min: number; max: number } {
  const asked = b.pieces ?? [];
  if (!activeLinks(asked, b.links).length) return productionRange(b.platforms.map((p) => briefCount(b, p.code, start, end)), b.share !== false);
  const n = pieceUnits(asked, b.links).reduce((sum, u) => sum + countForPlan(u.pieces[0].freq, start, end, briefSkip(b)), 0);
  return { min: n, max: n };
}
/** กติกา "เรื่องเดียวกันหลายช่องทาง" ที่บอก AI */
function shareLines(b: MassPlanBrief, plats: MassPlatform[]): string[] {
  if (plats.length < 2) return [];
  const skip = briefSkip(b), asked = b.pieces ?? [], label = (code: string) => b.platforms.find((p) => p.code === code)?.label ?? code;
  const units = pieceUnits(asked, b.links).filter((u) => u.pieces.length > 1);
  if (units.length) return [
    "- โพสต์เดียวกันลงหลายช่องทาง (ทีมทำรูป/คลิปชุดเดียว) ต้องลงครบทุกช่องทางในกลุ่ม เรื่องเดียวกัน วัน-เวลาเดียวกัน:",
    ...units.map((u) => `  • ${u.pieces.map((x) => `${label(x.platform)} ${x.name}`).join(" + ")} = ${freqLabel(u.pieces[0].freq)} (≈ ${countForPlan(u.pieces[0].freq, b.start, b.end, skip)} เรื่อง)`),
    "- ชิ้นงานที่ไม่ได้อยู่ในกลุ่มด้านบน = คนละเรื่อง ห้ามใช้หัวข้อหรือไอเดียรูปซ้ำกับชิ้นงานอื่น",
  ];
  return [b.share === false
    ? "- แต่ละแพลตฟอร์มต้องเป็นเรื่องของตัวเอง ห้ามใช้หัวข้อหรือไอเดียรูปซ้ำข้ามแพลตฟอร์ม"
    : "- เรื่องเดียวกันลงหลายแพลตฟอร์มได้ (ทีมทำรูป/คลิปชุดเดียวใช้หลายที่) · แพลตฟอร์มที่ลงบ่อยกว่าค่อยเสริมเรื่องเฉพาะของตัวเอง"];
}

/** ประเภทชิ้นงานที่ขอในช่องทางนี้ */
export const briefPieces = (b: Pick<MassPlanBrief, "pieces">, code: string): PieceAsk[] => (b.pieces ?? []).filter((x) => x.platform === code);
/** จำนวนโพสต์ของช่องทางนี้ในช่วง = รวมทุกประเภทที่ตั้งไว้ (ไม่ได้ตั้งประเภท = ความถี่ของช่องทาง) */
export function briefCount(b: MassPlanBrief, code: string, start = b.start, end = b.end): number {
  const mine = briefPieces(b, code), skip = briefSkip(b);
  return mine.length ? mine.reduce((n, x) => n + countForPlan(x.freq, start, end, skip), 0) : countForPlan(briefFreq(b, code), start, end, skip);
}
/** "- Instagram: ≈ 17 ชิ้น = Reels 2 ครั้ง/สัปดาห์ (≈ 9) · Story …" */
function platformAskLine(b: MassPlanBrief, p: MassPlatform): string {
  const mine = briefPieces(b, p.code), skip = briefSkip(b);
  if (!mine.length) { const f = briefFreq(b, p.code); return `- ${p.label}: ${freqLabel(f)} (≈ ${countForPlan(f, b.start, b.end, skip)} โพสต์ในช่วงนี้)`; }
  return `- ${p.label}: ≈ ${briefCount(b, p.code)} ชิ้นในช่วงนี้ แยกตามประเภท = ${mine.map((x) => `${x.name} ${freqLabel(x.freq)} (≈ ${countForPlan(x.freq, b.start, b.end, skip)} ชิ้น${x.ratios ? ` · ขนาด ${x.ratios}` : ""})`).join(" · ")}`;
}

export function buildMassPlanContext(b: MassPlanBrief, only?: MassPlatform[]): string[] {
  const plats = only ?? b.platforms;
  const skip = briefSkip(b);
  const specialDays = b.specialDays.filter((d) => !skip.days.has(d.date));
  const lines = [
    `แบรนด์: ${b.brandName}`,
    `ช่วงวันที่: ${thaiDateLabel(b.start)} – ${thaiDateLabel(b.end)}`,
    "แพลตฟอร์มและจำนวนโพสต์ (กระจายทั้งช่วง ไม่กองวันเดียว · โพสต์รวมมากกว่าจำนวนวัน = ทุกวันที่ลงได้ต้องมีอย่างน้อย 1 โพสต์ ไม่นับ Story · วันติดกันสลับประเภทและเรื่องให้หลากหลาย):",
    ...plats.map((p) => platformAskLine(b, p)),
    ...(plats.some((p) => briefPieces(b, p.code).length) ? ["- ทำให้ครบตามประเภทชิ้นงานที่ขอ · ไอเดียรูป/คลิปต้องเข้ากับประเภท (แบนเนอร์ = ภาพ + ข้อความสั้นบนภาพ · Story = แนวตั้ง ดูจบเร็ว ไม่ต้องมีแคปชั่น)"] : []),
    ...(skip.days.size ? [`วันที่ห้ามลงโพสต์เด็ดขาด (ข้ามไปเลย ห้ามวางโพสต์ในวันเหล่านี้ ให้กระจายในวันที่เหลือแทน): ${[...skip.days].sort().map(thaiDateLabel).join(", ")}`] : []),
    ...shareLines(b, plats),
    `แนวคอนเทนต์ที่ใช้ได้: ${b.pillars.length ? b.pillars.join(", ") : "เลือกเองตามความเหมาะสม"}`,
    `สินค้า/แคมเปญช่วงนี้: ${b.campaign.trim() || (b.products?.length ? "ตามรายการสินค้าด้านล่าง" : "ไม่ระบุ — เน้นสินค้าเด่นของแบรนด์")}`,
  ];
  if (b.products?.length) {
    lines.push("สินค้าที่จะดันช่วงนี้ (ทีมเลือกจาก SKU การตลาด — กระจายให้ทั่ว ทุกโพสต์ควรพูดถึงอย่างน้อย 1 ตัว):",
      ...b.products.map((x) => `- รหัส ${x.code}: ${x.name}${x.label ? ` · ${x.label}` : ""}${x.intro ? ` · ${x.intro}` : ""}${x.role && PROMO_ROLE_META[x.role].ai ? ` · ${PROMO_ROLE_META[x.role].ai}` : ""}`));
  }
  const fixed = (b.fixed ?? []).flatMap((f) => { const mine = (b.pieces ?? []).filter((x) => f.pieces.includes(x.id) && plats.some((p) => p.code === x.platform)); return mine.length ? [{ f, mine }] : []; });
  if (fixed.length) {
    lines.push("โพสต์ที่ทีมเลือกไว้แล้ว (ต้องมีครบทุกข้อ ตรงวัน ตรงประเภท ใช้หัวข้อตามนี้เป๊ะ และเขียนแคปชั่นจากไอเดียนี้ · นับรวมในจำนวนด้านบน ไม่ใช่เพิ่ม):",
      ...fixed.map(({ f, mine }) => `- ${thaiDateLabel(f.date)} · ${mine.map((x) => `${plats.find((p) => p.code === x.platform)?.label ?? x.platform} ${x.name}`).join(" + ")} · หัวข้อ: ${f.title || (f.idea ? "(ตั้งให้จากไอเดีย)" : "(คิดให้ — ทีมล็อกไว้แค่วัน)")}${f.idea ? ` · ไอเดีย: ${f.idea.replace(/\s*\n\s*/g, " / ")}` : ""}${f.products.length ? ` · สินค้า: ${f.products.map((p) => `${p.code} ${p.name}`).join(", ")}` : ""}`));
  }
  if (specialDays.length) lines.push(`วันสำคัญในช่วงนี้ (วางโพสต์ให้รับกัน): ${specialDays.map((d) => `${thaiDateLabel(d.date)} ${d.label}`).join(" · ")}`);
  if (b.recommendedTimes?.trim()) lines.push(`เวลาโพสต์ที่ใช้ประจำ: ${b.recommendedTimes.trim()}`);
  if (b.brandProfile?.length) lines.push("", ...b.brandProfile);
  if (b.tone?.trim()) lines.push("", (b.photoCount ? "แนวทางการเขียนของแบรนด์ (เขียนให้ตรงกับรูปในแผ่นรวมรูป):" : "แนวทางการเขียนของแบรนด์ (รอบนี้ไม่มีรูปแนบ ให้คิดจากสินค้า/แคมเปญ):"), b.tone.trim());
  if (b.trends?.length) {
    lines.push("", "เทรนด์ที่ทีมคัดไว้ (ใช้กับโพสต์ที่เข้ากับแบรนด์เท่านั้น ไม่ต้องทุกโพสต์):",
      ...b.trends.map((t) => `- ${trendLabel(t)}${t.summary ? `: ${t.summary}` : ""}${t.url ? ` · ที่มา ${t.url}` : ""}`));
  }
  if (b.photoCount && b.photoTextOnly) lines.push("", `มีรูปให้ใช้ ${b.photoCount} รูป เลข ${photoRef(1)}–${photoRef(b.photoCount)} (ดูจากคำบรรยายด้านล่าง) — วางแผน/เขียนแคปชั่นให้ตรงกับรูป แล้วบอกเลขรูปที่ใช้ของแต่ละโพสต์`);
  else if (b.photoCount) lines.push("", `แนบแผ่นรวมรูปมาด้วย ${b.photoCount} รูป มีเลขกำกับ ${photoRef(1)}–${photoRef(b.photoCount)} — ดูรูปจริงแล้ววางแผน/เขียนแคปชั่นให้ตรงกับรูป ใส่เลขรูปที่ใช้ในคอลัมน์ "รูปที่ใช้" (หลายรูปคั่นด้วย , · เรื่องเดียวกันหลายแพลตฟอร์มใช้รูปชุดเดียวกัน · ใช้รูปให้ครบก่อนคิดโพสต์ที่ต้องถ่ายใหม่ · โพสต์ที่ไม่มีรูปเหมาะ ให้เว้นว่าง)`);
  const descs = (b.photoDescs ?? []).slice(0, b.photoCount ?? 0).map((d, i) => (d?.trim() ? `- ${photoRef(i + 1)}: ${d.trim()}` : "")).filter(Boolean);
  if (descs.length) lines.push("", "คำบรรยายรูป (AI อ่านไว้ก่อน — ใช้ประกอบ ไม่ต้องยกคำไปใส่แคปชั่นตรง ๆ):", ...descs);
  if (b.dataLines?.length) lines.push("", "ข้อมูลจริงจากระบบ (ใช้ตัดสินใจ — ห้ามแต่งตัวเลขเพิ่ม):", ...b.dataLines);
  lines.push("", "วิธีเขียนของแต่ละแพลตฟอร์ม:", ...plats.map((p) => `- ${p.label}: ${platformRule(p)}`));
  if (b.extra?.trim()) lines.push("", `คำสั่งเพิ่มครั้งนี้: ${b.extra.trim()}`);
  lines.push("", "ข้อห้าม: ห้ามแต่งราคา/ส่วนลด/ขนาด/วัสดุเป็นตัวเลขเอง (พูดถึงโปรได้เฉพาะที่ให้ไว้ในแคมเปญ) · ไม่ต้องใส่ลิงก์ในแคปชั่น (ระบบเติมลิงก์/ราคา/ชื่อร้านจากแม่แบบแคปชั่นให้เอง)");
  return lines;
}

export const PIECE_COLUMN = "ประเภทชิ้นงาน";
/** มีคอลัมน์ "เทรนด์ที่ใช้" ไหม (ให้ค้นเทรนด์ หรือมีเทรนด์จากบอร์ด) */
export const usesTrends = (b: MassPlanBrief) => !!b.searchTrends || !!b.trends?.length;
export function massPlanColumns(b: MassPlanBrief): string[] {
  return [...MASS_PLAN_COLUMNS, ...(b.products?.length ? ["รหัสสินค้า"] : []), ...(usesTrends(b) ? ["เทรนด์ที่ใช้"] : []), ...(b.photoCount ? ["รูปที่ใช้"] : []), ...(b.pieces?.length ? [PIECE_COLUMN] : [])];
}

/** prompt สำเร็จรูปให้ก๊อปไปถาม ChatGPT / Claude / Gemini — ตอบเป็นตารางที่วางกลับเข้าระบบได้ */
export function buildMassPlanPrompt(b: MassPlanBrief, only?: MassPlatform[]): string {
  const plats = only ?? b.platforms;
  const search = b.searchTrends
    ? [
      `ขั้นที่ 1 — หาเทรนด์: ค้นเว็บหาเทรนด์ล่าสุดบนโซเชียลไทย (TikTok / Instagram / Facebook) ที่ยังมาแรงในช่วง ${thaiDateLabel(b.start)} – ${thaiDateLabel(b.end)} และเข้ากับแบรนด์และลูกค้ากลุ่มนี้ 3–5 เรื่อง สรุปเป็นข้อสั้น ๆ (ไม่ต้องทำเป็นตาราง) พร้อมลิงก์ที่มาจริง`,
      "- ต้องเป็นของจริงที่ค้นเจอเท่านั้น ถ้าค้นเว็บไม่ได้ให้บอกตรง ๆ แล้วใช้เฉพาะเทรนด์ที่ทีมคัดไว้ (ถ้ามี) ห้ามแต่งเทรนด์ขึ้นเอง",
      "",
      "ขั้นที่ 2 — ตารางแผน: ตามด้วยตารางเดียว ไม่ต้องอธิบายเพิ่ม มีคอลัมน์ตามลำดับนี้:",
    ]
    : ["ตอบเป็นตารางอย่างเดียว ไม่ต้องอธิบาย มีคอลัมน์ตามลำดับนี้:"];
  return [
    `คุณคือนักวางแผนคอนเทนต์โซเชียลมีเดียของแบรนด์ "${b.brandName}" ช่วยวางแผนโพสต์ตามข้อมูลนี้`,
    "",
    ...buildMassPlanContext(b, plats),
    "",
    ...search,
    massPlanColumns(b).join(" | "),
    "- 1 แถว = 1 โพสต์ ใน 1 แพลตฟอร์ม · วันที่แบบ 3/11/2569 (พ.ศ.) · เวลาแบบ 19:00",
    `- แคปชั่นเขียนในบรรทัดเดียว ถ้าต้องการขึ้นบรรทัดใหม่ให้ใช้ " ${LINE_BREAK_MARK} " คั่น`,
    "- แฮชแท็กคั่นด้วยช่องว่าง · แพลตฟอร์มที่ไม่ใช้แคปชั่นให้เว้นช่องแคปชั่น/แฮชแท็กว่าง แต่ใส่ไอเดียรูป",
    ...(plats.length > 1 && (b.share !== false || activeLinks(b.pieces ?? [], b.links).length) ? ['- เรื่องเดียวกันที่ลงหลายแพลตฟอร์มในวัน-เวลาเดียวกัน ให้ใช้ "หัวข้อ" เดียวกันเป๊ะ (ระบบจะรวมเป็นโพสต์เดียว)'] : []),
    ...(b.pieces?.length ? [`- ${PIECE_COLUMN} = ชื่อประเภทตรงตัวจากรายการของช่องทางนั้น: ${plats.map((p) => { const m = briefPieces(b, p.code); return m.length ? `${p.label} [${m.map((x) => x.name).join(" / ")}]` : ""; }).filter(Boolean).join(" · ")}`] : []),
    ...(b.products?.length ? ["- รหัสสินค้า = รหัสจากรายการสินค้าด้านบนที่โพสต์นั้นพูดถึง (หลายตัวคั่นด้วย , · ไม่เกี่ยวกับสินค้าตัวไหน = เว้นว่าง) · ห้ามแต่งรหัสเอง"] : []),
    ...(usesTrends(b) ? ["- เทรนด์ที่ใช้ = ชื่อเทรนด์ (+ ลิงก์ที่มา ถ้ามี) · ใส่เฉพาะโพสต์ที่ใช้เทรนด์จริง ที่เหลือเว้นว่าง"] : []),
  ].join("\n");
}

// ═══════════════ อ่านคำตอบที่วางกลับมา ═══════════════

/** เลขรูปในแผ่นรวมรูป: 1 → R01 */
export const photoRef = (n: number) => `R${String(n).padStart(2, "0")}`;
/** "R01, r3 ,R12" → [1, 3, 12] (ไม่ซ้ำ · เกิน max = ตัดทิ้ง) */
export function parsePhotoRefs(text: string, max: number): number[] {
  const out: number[] = [];
  for (const m of (text ?? "").matchAll(/R\s*0*(\d{1,3})/gi)) { const n = Number(m[1]); if (n >= 1 && n <= max && !out.includes(n)) out.push(n); }
  return out;
}
export type MassRawRow = { line: number; date: string; time: string; platform: string; pillar: string; title: string; caption: string; hashtags: string; idea: string; trend?: string; product?: string; photo?: string; piece?: string };
const FIELDS = ["date", "time", "platform", "pillar", "title", "caption", "hashtags", "idea", "trend", "product", "photo", "piece"] as const;
type Field = (typeof FIELDS)[number];
const HEADER_ALIASES: Record<Field, RegExp> = {
  date: /^(วันที่|วัน|date|วันที่โพสต์)$/i,
  time: /^(เวลา|time|เวลาโพสต์)$/i,
  platform: /^(แพลตฟอร์ม|ช่องทาง|platform|channel)$/i,
  pillar: /^(แนว|แนวคอนเทนต์|pillar|content pillar)$/i,
  title: /^(หัวข้อ|ชื่อโพสต์|ชื่อคอนเทนต์|title|topic)$/i,
  caption: /^(แคปชั่น|แคปชัน|caption|ข้อความ)$/i,
  hashtags: /^(แฮชแท็ก|แฮชแท็ค|hashtags?)$/i,
  idea: /^(ไอเดียรูป\/คลิป|ไอเดียรูป|ไอเดียคลิป|ไอเดีย|รูป\/คลิป|idea|visual)$/i,
  trend: /^(เทรนด์|trend)/i,
  product: /^(รหัสสินค้า|รหัส\s*sku|สินค้า|sku|product)/i,
  photo: /^(รูปที่ใช้|เลขรูป|photos?|images?)$/i,
  piece: /^(ประเภทชิ้นงาน|ชิ้นงาน|ประเภท|piece|format|post type)$/i,
};
const unbold = (s: string) => s.replace(/^\*\*([\s\S]*)\*\*$/, "$1").replace(/^__([\s\S]*)__$/, "$1").trim();
/** เครื่องหมายขึ้นบรรทัดที่ AI ใช้ (" // " หรือ <br>) → ขึ้นบรรทัดจริง · "https://" ไม่โดนเพราะต้องมีช่องว่างหน้า-หลัง */
const restoreBreaks = (s: string) => s.replace(/<br\s*\/?>/gi, "\n").replace(/[ \t]+\/\/[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** ตาราง 2 มิติ → แถวดิบ · แถวแรกเป็นหัวตาราง = จับคอลัมน์ตามชื่อ (AI สลับลำดับได้) · ไม่มีหัว = ใช้ลำดับมาตรฐาน */
export function rowsFromGrid(grid: string[][]): MassRawRow[] {
  if (!grid.length) return [];
  let col: Partial<Record<Field, number>> = Object.fromEntries(FIELDS.map((f, i) => [f, i]));
  let body = grid;
  let first = 1;
  const head = grid[0].map(unbold);
  if (FIELDS.filter((f) => head.some((h) => HEADER_ALIASES[f].test(h))).length >= 3) {
    col = {};
    for (const f of FIELDS) { const i = head.findIndex((h) => HEADER_ALIASES[f].test(h)); if (i >= 0) col[f] = i; }
    body = grid.slice(1);
    first = 2;
  }
  return body
    .map((cells, i) => {
      const get = (f: Field) => (col[f] === undefined ? "" : unbold(cells[col[f] as number] ?? ""));
      return {
        line: i + first, date: get("date"), time: get("time"), platform: get("platform"), pillar: get("pillar"),
        title: restoreBreaks(get("title")).replace(/\n/g, " "), caption: restoreBreaks(get("caption")), hashtags: get("hashtags"), idea: restoreBreaks(get("idea")),
        trend: restoreBreaks(get("trend")).replace(/\n/g, " ").replace(/^[-–—]$/, ""),
        product: get("product").replace(/^[-–—]$/, ""),
        photo: get("photo").replace(/^[-–—]$/, ""),
        piece: get("piece").replace(/^[-–—]$/, ""),
      };
    })
    .filter((r) => r.date || r.title || r.platform || r.caption);
}

const headerHits = (row: string[]) => FIELDS.filter((f) => row.some((h) => HEADER_ALIASES[f].test(unbold(h)))).length;
/**
 * คำตอบที่วางกลับมา → แถวดิบ · ถ้ามีตาราง Markdown หลายก้อน (เช่น AI ทำตารางเทรนด์แยกไว้ก่อน)
 * เลือกก้อนที่หัวตารางตรงกับคอลัมน์แผน · ไม่เจอ = ก้อนที่ยาวสุด · ข้อความอธิบายนอกตารางถูกตัดทิ้ง · ไม่มีตาราง Markdown = อ่านแบบ Tab/CSV
 */
export function parseMassPlanText(text: string): MassRawRow[] {
  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const l of String(text ?? "").replace(/\r\n?/g, "\n").split("\n")) {
    if (l.trim().startsWith("|")) cur.push(l);
    else if (l.trim()) { if (cur.length) blocks.push(cur); cur = []; }
  }
  if (cur.length) blocks.push(cur);
  if (blocks.length) {   // มีตาราง Markdown = ใช้เฉพาะบรรทัดตาราง (ตัดข้อความอธิบาย เช่น สรุปเทรนด์ ทิ้ง)
    const grids = blocks.map((b) => parseTableText(b.join("\n"))).filter((g) => g.length);
    const best = grids.find((g) => headerHits(g[0]) >= 3) ?? [...grids].sort((a, b) => b.length - a.length)[0];
    return best ? rowsFromGrid(best) : [];
  }
  return rowsFromGrid(parseTableText(text));
}

/** "19:00" · "19.00 น." · "9:5" → "HH:MM" · อ่านไม่ออก = "" */
export function normTime(s: string): string {
  const m = String(s ?? "").trim().match(/^(\d{1,2})[:.](\d{1,2})/);
  if (!m) return "";
  const h = Number(m[1]), mi = Number(m[2]);
  return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : "";
}

const squash = (s: string) => String(s ?? "").toLowerCase().replace(/[\s_\-./]/g, "");
const PLATFORM_ALIASES: Record<string, string[]> = {
  facebook: ["fb", "เฟซบุ๊ก", "เฟสบุ๊ค", "เฟสบุ๊ก", "เฟซบุ๊ค", "facebookpage"],
  instagram: ["ig", "ไอจี", "insta", "igreels", "instagramreels"],
  tiktok: ["tt", "ติ๊กต็อก", "ติ๊กต๊อก", "ติ๊กตอก"],
  line_oa: ["line", "ไลน์", "lineoa", "lineofficial", "lineofficialaccount", "ไลน์โอเอ"],
  line_shopping: ["lineshopping", "ไลน์ช้อปปิ้ง"],
  youtube: ["yt", "youtubeshorts", "shorts", "ยูทูป", "ยูทูบ"],
  x: ["twitter", "ทวิตเตอร์", "xtwitter"],
  website: ["web", "เว็บ", "เว็บไซต์", "site"],
  shopee: ["ช้อปปี้"],
  lazada: ["ลาซาด้า"],
  pinterest: ["pin", "พินเทอเรส"],
};
/** ชื่อแพลตฟอร์มที่ AI/คนพิมพ์มา → code ในระบบ (ไม่รู้จัก = null) */
export function matchPlatform(raw: string, platforms: { code: string; label: string }[]): string | null {
  const k = squash(raw);
  if (!k) return null;
  const direct = platforms.find((p) => squash(p.code) === k || squash(p.label) === k);
  if (direct) return direct.code;
  return platforms.find((p) => (PLATFORM_ALIASES[p.code] ?? []).some((a) => squash(a) === k))?.code ?? null;
}

/** ชื่อแนวที่ AI ตอบ → id แนวในระบบ (ตรงตัวก่อน แล้วค่อยดูว่าคำหนึ่งอยู่ในอีกคำ) */
export function matchPillar(raw: string, pillars: MassPillar[]): string | null {
  const k = squash(raw);
  if (!k) return null;
  const exact = pillars.find((p) => squash(p.name) === k);
  if (exact) return exact.id;
  return pillars.find((p) => { const n = squash(p.name); return n.length > 1 && (k.includes(n) || n.includes(k)); })?.id ?? null;
}

/** แฮชแท็กจากช่อง → "#a #b" (เติม # ให้ · ตัดซ้ำแบบไม่สนตัวพิมพ์) */
export function normalizeHashtagText(...parts: string[]): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts.join(" ").split(/[\s,]+/)) {
    const v = raw.trim();
    if (!v || v === "#") continue;
    const tag = v.startsWith("#") ? v : `#${v}`;
    const key = tag.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(tag); }
  }
  return out.join(" ");
}

const normTitle = (s: string) => squash(s);

// ═══════════════ รวมเป็นโพสต์ + ตรวจ ═══════════════

export type IssueLevel = "error" | "warn" | "info";
export type MassIssue = { level: IssueLevel; text: string };
export type MassCaption = { platform: string; caption: string; hashtags: string; idea: string; /** ประเภทชิ้นงาน (id) — ไม่ระบุ = แบบเดิม */ piece?: string };
/** รูปของแผน · w/h = ขนาดจริงตอนอัป (ใช้เตือนสัดส่วน) */
export type MassPhoto = { key: string; name: string; w?: number; h?: number };
export type MassPost = {
  key: string; date: string; time: string; title: string;
  pillarId: string | null; pillarRaw: string;
  /** เทรนด์ที่ AI บอกว่าใช้ (ช่อง "เทรนด์ที่ใช้") — ว่าง = ไม่ได้ใช้ */
  trend: string;
  /** สินค้าที่โพสต์นี้พูดถึง (จับจากรหัสในตาราง เทียบกับรายการที่เลือก) · ตัวแรก = ตัวหลัก */
  productIds: string[];
  /** รูปที่แนบต่อโพสต์ (R2 key) — แนบเข้าคอนเทนต์หลังลงปฏิทิน */
  photos?: MassPhoto[];
  /** ไอเดียที่เลือก/เขียนไว้ตอนวางแผน → บรีฟของคอนเทนต์ */
  ideaNote?: string;
  /** รูป/ลิงก์อ้างอิง (ไม่ใช่รูปที่จะลง) → ช่อง Ref ของคอนเทนต์ */
  refImages?: string[]; refLinks?: { url: string; label?: string }[];
  /** มาจากเทมเพลตประจำ (รอบวันไหน) — ลงแล้วรอบนั้นกลายเป็นโพสต์จริง ไม่ขึ้นซ้ำ */
  recurring?: { id: string; date: string };
  /** ช่องว่างที่เว้นไว้ให้เทรนด์ (T1) — เลือกเทรนด์ใส่ทีหลังได้ในคลิกเดียว (T2) */
  trendSlot?: boolean;
  /** ช่องที่เว้นไว้ให้สินค้าใหม่ (ยังไม่มีรหัส) — เลือกสินค้าใส่ทีหลัง */
  newSlot?: boolean;
  captions: MassCaption[];
  /** ผลตรวจทั้งหมด (ระดับโพสต์ + ระดับแถว) · rowIssues = เฉพาะที่มาจากแถว (ไม่เปลี่ยนเมื่อแก้วัน/หัวข้อ) */
  issues: MassIssue[]; rowIssues: MassIssue[];
  /** ติ๊กให้ลงไหม (ผู้ใช้เปลี่ยนได้ ยกเว้น blocked) */
  include: boolean;
  /** ลงไม่ได้เลย (วันที่ผ่านแล้ว / ไม่มีแพลตฟอร์มที่ลงได้) */
  blocked: boolean;
  lines: number[];
};
export type ExistingContent = { date: string | null; title: string; platforms: string[] };
export type GroupContext = {
  platforms: MassPlatform[]; pillars: MassPillar[]; todayKey: string;
  /** คอนเทนต์เดิมของแบรนด์เดียวกัน (ไม่รวมยกเลิก/เทมเพลต) — ใช้เตือนวันชน */
  existing: ExistingContent[];
  /** วันที่ตั้งว่าไม่ลง — โพสต์ที่ตกวันนี้ = เตือน + ไม่ติ๊กให้ */
  skipDays?: ReadonlySet<string>;
  /** เวลาตั้งต้นเมื่อแถวไม่มีเวลา (ตามวันในสัปดาห์) */
  defaultTime?: (dateKey: string) => string | null;
  /** รูปในแผ่นรวมรูป (ลำดับ = R01…) — ใช้แจกรูปตามคอลัมน์ "รูปที่ใช้" */
  photos?: MassPhoto[];
  /** ประเภทชิ้นงานที่ใช้ได้ + ที่ขอในแผนนี้ — ไม่ส่ง = ไม่แยกประเภท */
  pieces?: { types: PieceType[]; asked: Pick<PieceAsk, "id" | "platform">[]; /** กลุ่มที่เชื่อม (activeLinks) */ links?: string[][] };
  /** สินค้าที่เลือกไว้ — ใช้จับรหัสในคอลัมน์ "รหัสสินค้า" */
  products?: Pick<MassProduct, "id" | "code">[];
};

/** ข้อความในช่องรหัสสินค้า → id ที่รู้จัก + รหัสที่ไม่รู้จัก (ไม่สนตัวพิมพ์เล็ก/ใหญ่ · ช่องว่าง · ขีด) */
export function matchProductCodes(text: string, products: Pick<MassProduct, "id" | "code">[]): { ids: string[]; unknown: string[] } {
  const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
  const byCode = new Map(products.map((p) => [norm(p.code), p.id]));
  const ids: string[] = [], unknown: string[] = [];
  for (const raw of String(text ?? "").split(/[,，、;/\n]+/).map((x) => x.trim()).filter(Boolean)) {
    const id = byCode.get(norm(raw)) ?? [...byCode.entries()].sort((a, b) => b[0].length - a[0].length).find(([c]) => c && norm(raw).includes(c))?.[1];   // "MGW313 กระเป๋า" = เจอ (รหัสยาวสุดก่อน)
    if (id) { if (!ids.includes(id)) ids.push(id); } else unknown.push(raw);
  }
  return { ids, unknown };
}

/** ประเภทที่ไม่ต้องมีแคปชั่น */
const NO_CAPTION_KINDS = new Set(["story", "banner"]);
export function groupMassPlan(rows: MassRawRow[], ctx: GroupContext): { posts: MassPost[]; errors: MassIssue[] } {
  const errors: MassIssue[] = [];
  const byKey = new Map<string, MassPost>();
  const seen = new Set<string>();
  const label = (code: string) => ctx.platforms.find((p) => p.code === code)?.label ?? code;
  // มีการเชื่อม = 1 ใบ มีได้หน่วยเดียว (กลุ่มที่เชื่อม หรือประเภทเดี่ยว) แม้ AI ใช้หัวข้อซ้ำ
  const links = ctx.pieces?.links ?? [], unitAt = new Map<string, string>();
  const unitOf = (id: string) => links.find((g) => g.includes(id))?.[0] ?? id;

  for (const r of rows) {
    const date = parseDateCell(r.date);
    if (!date || !isRealDate(date)) { errors.push({ level: "error", text: `บรรทัด ${r.line}: อ่านวันที่ "${r.date || "(ว่าง)"}" ไม่ออก — ข้ามแถวนี้` }); continue; }
    const t = normTime(r.time);
    const time = t || ctx.defaultTime?.(date) || "10:00";
    const code = matchPlatform(r.platform, ctx.platforms);
    let title = r.title.trim() || r.caption.split("\n")[0].slice(0, 60).trim() || "(ไม่มีหัวข้อ)";
    // ประเภทชิ้นงาน: ตามที่ AI บอก · ไม่บอก/ไม่รู้จัก = ใช้ประเภทเดียวที่ขอในช่องทางนั้น (ขอหลายแบบ = ไม่เดา)
    const asked = code ? (ctx.pieces?.asked ?? []).filter((x) => x.platform === code) : [];
    const said = code && ctx.pieces ? matchPiece(r.piece ?? "", code, ctx.pieces.types) : null;
    const piece = said ?? (asked.length === 1 ? findPiece(ctx.pieces!.types, asked[0].id) : null);
    // Story ลงคนละใบกับโพสต์ (ปฏิทินนับ/แสดงแยกกัน) · ช่องทางเดิมแต่คนละประเภท = คนละใบ
    if (piece?.kind === "story" && !/(story|สตอรี่)$/i.test(title)) title = `${title} · Story`;
    let key = `${date}|${time}|${normTitle(title)}${piece?.kind === "story" ? "|story" : ""}`;
    if (piece && code && byKey.get(key)?.captions.some((c) => c.platform === code && c.piece !== piece.id)) {
      title = `${title} · ${piece.name}`;
      key = `${date}|${time}|${normTitle(title)}`;
    }
    if (piece && links.length) {
      const unit = unitOf(piece.id), lead = findPiece(ctx.pieces!.types, unit) ?? piece, base = title;
      for (const tail of [lead.name, `${label(lead.platform)} ${lead.name}`]) {
        if (!unitAt.has(key) || unitAt.get(key) === unit) break;
        title = `${base} · ${tail}`;
        key = `${date}|${time}|${normTitle(title)}${piece.kind === "story" ? "|story" : ""}`;
      }
      unitAt.set(key, unit);
    }
    let post = byKey.get(key);
    if (!post) {
      const pillarId = matchPillar(r.pillar, ctx.pillars);
      post = { key, date, time, title, pillarId, pillarRaw: r.pillar, trend: (r.trend ?? "").trim(), productIds: [], captions: [], issues: [], rowIssues: [], include: true, blocked: false, lines: [] };
      if (!t) post.rowIssues.push({ level: "info", text: `ไม่มีเวลา — ใช้ ${time}` });
      if (!r.title.trim()) post.rowIssues.push({ level: "info", text: "ไม่มีหัวข้อ — ใช้ต้นแคปชั่นแทน" });
      if (r.pillar.trim() && !pillarId) post.rowIssues.push({ level: "info", text: `ไม่รู้จักแนว "${r.pillar}" — ลงแบบไม่ระบุแนว` });
      byKey.set(key, post);
    }
    post.lines.push(r.line);
    if (!post.trend && r.trend?.trim()) post.trend = r.trend.trim();
    if (r.photo?.trim() && ctx.photos?.length) {
      for (const n of parsePhotoRefs(r.photo, ctx.photos.length)) {
        const ph = ctx.photos[n - 1];
        if (!(post.photos ?? []).some((x) => x.key === ph.key)) post.photos = [...(post.photos ?? []), ph];
      }
    }
    if (r.product?.trim() && ctx.products?.length) {
      const m = matchProductCodes(r.product, ctx.products);
      for (const id of m.ids) if (!post.productIds.includes(id)) post.productIds.push(id);
      const fresh = m.unknown.filter((u) => !post!.rowIssues.some((i) => i.text.includes(`"${u}"`)));
      if (fresh.length) post.rowIssues.push({ level: "info", text: `ไม่รู้จักรหัสสินค้า ${fresh.map((u) => `"${u}"`).join(", ")} (ไม่อยู่ในรายการที่เลือก) — ไม่ผูก` });
    }

    if (!code) { post.rowIssues.push({ level: "warn", text: `ไม่มีแพลตฟอร์ม "${r.platform || "(ว่าง)"}" ในระบบ — ตัดออก` }); continue; }
    if (seen.has(`${key}|${code}`)) { post.rowIssues.push({ level: "warn", text: `${label(code)} ซ้ำในชุด — ใช้แถวแรก` }); continue; }
    seen.add(`${key}|${code}`);
    const plat = ctx.platforms.find((p) => p.code === code);
    const caption = r.caption.trim();
    const hashtags = plat?.useHashtags === false ? "" : normalizeHashtagText(r.hashtags);
    if (ctx.pieces && !piece && asked.length > 1) post.rowIssues.push({ level: "warn", text: tr(`${label(code)} ไม่รู้ว่าเป็นชิ้นงานประเภทไหน${r.piece?.trim() ? ` ("${r.piece.trim()}")` : ""} — กดการ์ดแล้วเลือกประเภท`, `${label(code)}: unknown piece type${r.piece?.trim() ? ` ("${r.piece.trim()}")` : ""} — open the card and pick one`) });
    if (plat?.useCaption !== false && !caption && !(piece && NO_CAPTION_KINDS.has(piece.kind))) post.rowIssues.push({ level: "warn", text: `${label(code)} ยังไม่มีแคปชั่น — ลงเป็นร่างได้ เติมทีหลัง` });
    if (caption) {
      const lim = captionLimitCheck(code, hashtags ? `${caption}\n\n${hashtags}` : caption);
      if (lim.over > 0) post.rowIssues.push({ level: "warn", text: `${label(code)} ยาวเกิน ${lim.over} ตัวอักษร (ได้สูงสุด ${lim.max})` });
      if (lim.hashtagsOver > 0) post.rowIssues.push({ level: "warn", text: `${label(code)} แฮชแท็กเกิน ${lim.hashtagsOver} อัน` });
    }
    post.captions.push({ platform: code, caption, hashtags, idea: r.idea.trim(), ...(piece ? { piece: piece.id } : {}) });
  }

  const cards = links.reduce((list, g) => completeLinked(list, g, ctx, label), [...byKey.values()]);
  const posts = cards.map((p) => checkPost(p, ctx)).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`) || a.title.localeCompare(b.title, "th"));
  return { posts, errors };
}

/**
 * ใบของกลุ่มที่เชื่อมกันต้องมีครบทุกช่องทาง แม้ AI ตอบไม่ครบ:
 *   1) วันเดียวกันแต่แยกใบ (หัวข้อ/เวลาไม่ตรง) → รวมเป็นใบเดียว เฉพาะที่จับคู่ได้ชัด
 *   2) ช่องทางที่ไม่มีแถวเลย → เติมให้แบบยังไม่มีแคปชั่น · มีแถวของช่องทางนั้นค้างอยู่ใบอื่น = เตือน ไม่เดา
 */
function completeLinked(cards: MassPost[], group: string[], ctx: GroupContext, label: (code: string) => string): MassPost[] {
  const has = (p: MassPost, id: string) => p.captions.some((c) => c.piece === id);
  const partial = (list: MassPost[]) => list.filter((p) => group.some((id) => has(p, id)) && !group.every((id) => has(p, id)));
  const gone = new Set<MassPost>();
  const apart = (a: MassPost, b: MassPost) => !a.captions.some((c) => b.captions.some((d) => d.platform === c.platform));
  const join = (a: MassPost, b: MassPost) => {
    a.captions.push(...b.captions); a.lines.push(...b.lines);
    a.rowIssues.push(...b.rowIssues.filter((i) => !a.rowIssues.some((j) => j.text === i.text)));
    a.productIds = [...new Set([...a.productIds, ...b.productIds])];
    const extra = (b.photos ?? []).filter((x) => !(a.photos ?? []).some((y) => y.key === x.key));
    if (extra.length) a.photos = [...(a.photos ?? []), ...extra];
    a.trend ||= b.trend; a.pillarId ??= b.pillarId; gone.add(b);
  };
  const todo = partial(cards);
  for (const a of todo) for (const b of todo)
    if (a !== b && !gone.has(a) && !gone.has(b) && a.date === b.date && normTitle(a.title) === normTitle(b.title) && apart(a, b)) join(a, b);
  for (const date of new Set(todo.map((p) => p.date))) {
    const day = partial(todo).filter((p) => p.date === date && !gone.has(p));
    if (day.length > 1 && day.every((a, i) => day.slice(i + 1).every((b) => apart(a, b)))) day.slice(1).forEach((b) => join(day[0], b));
  }
  const left = partial(todo).filter((p) => !gone.has(p));
  const lone = new Set(group.filter((id) => left.some((p) => has(p, id))));
  for (const p of left) for (const id of group.filter((x) => !has(p, x))) {
    const x = findPiece(ctx.pieces!.types, id);
    if (!x) continue;
    const name = label(x.platform);
    if (lone.has(id)) { p.rowIssues.push({ level: "warn", text: tr(`เชื่อมไว้กับ ${name} แต่ AI วางคนละวัน — ตรวจก่อนลง`, `Linked with ${name}, but the AI put it on another day — please check`) }); continue; }
    p.captions.push({ platform: x.platform, caption: "", hashtags: "", idea: p.captions[0]?.idea ?? "", piece: id });
    p.rowIssues.push(x.kind === "story"
      ? { level: "info", text: tr(`เติม ${name} ให้ตามที่เชื่อมไว้`, `Added ${name} because it is linked`) }
      : { level: "warn", text: tr(`เติม ${name} ให้ตามที่เชื่อมไว้ — ยังไม่มีแคปชั่น`, `Added ${name} because it is linked — no caption yet`) });
  }
  return cards.filter((p) => !gone.has(p));
}

/**
 * ตรวจระดับโพสต์ (วันที่ผ่าน/วันผิด · ไม่มีแพลตฟอร์ม · ชนของเดิม) แล้วรวมกับผลตรวจของแถว
 * เรียกซ้ำได้หลังผู้ใช้แก้วัน/เวลา/หัวข้อในหน้าตรวจ — ค่า include กลับเป็นค่าตามกติกา
 */
/**
 * T1 เว้นช่องให้เทรนด์ (เจ้าของเลือก 2026-12-15): ทุกช่วง 7 วันนับจาก start → วางช่องว่าง perWeek ช่อง ในวันที่โพสต์น้อยสุด
 * (เสมอกัน = วันกลางช่วง) · ไม่วางวันที่ผ่านแล้ว · ช่องเป็นโพสต์ร่าง ไม่มีแคปชั่น
 */
export function trendSlotPosts(posts: Pick<MassPost, "date">[], o: { start: string; end: string; todayKey: string; perWeek: number; platforms: string[]; time: string; title: string; skipDays?: ReadonlySet<string> }): MassPost[] {
  if (o.perWeek <= 0 || !o.platforms.length || o.end < o.start) return [];
  const count = new Map<string, number>();
  for (const p of posts) count.set(p.date, (count.get(p.date) ?? 0) + 1);
  const out: MassPost[] = [];
  const total = daysInRange(o.start, o.end);
  for (let w = 0; w < total; w += 7) {
    const days = Array.from({ length: Math.min(7, total - w) }, (_, i) => addDaysKey(o.start, w + i)).filter((d) => d >= o.todayKey && !o.skipDays?.has(d));
    if (days.length < 2) continue;
    const mid = days.length / 2;
    const ranked = days.map((d, i) => ({ d, n: count.get(d) ?? 0, far: Math.abs(i - mid) })).sort((a, b) => a.n - b.n || a.far - b.far);
    for (const { d } of ranked.slice(0, Math.min(o.perWeek, days.length - 1))) {
      out.push({
        key: `trend-slot:${d}`, date: d, time: o.time, title: o.title, pillarId: null, pillarRaw: "", trend: "", productIds: [],
        captions: o.platforms.map((platform) => ({ platform, caption: "", hashtags: "", idea: "" })),
        issues: [], rowIssues: [], include: true, blocked: false, lines: [], trendSlot: true,
      });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * เว้นช่องให้สินค้าใหม่ที่ยังไม่มีรหัส (เจ้าของเลือก 2026-12-29): count ช่อง กระจายทั้งช่วง ช่วงละ 1 ช่อง ในวันที่โพสต์น้อยสุด
 * ไม่วางวันที่ผ่าน/วันที่ไม่ลง · ไม่วางสองช่องวันเดียวกัน (วันไม่พอ = ได้เท่าที่มีวัน)
 */
export const NEW_SLOT_MAX = 20;
export function newProductSlotPosts(posts: Pick<MassPost, "date">[], o: { start: string; end: string; count: number; platforms: string[]; time: string; title: string; skipDays?: ReadonlySet<string> }): MassPost[] {
  if (o.count <= 0 || !o.platforms.length || o.end < o.start) return [];
  const load = new Map<string, number>();
  for (const p of posts) load.set(p.date, (load.get(p.date) ?? 0) + 1);
  const days = openDays(o.start, o.end, o.skipDays ?? new Set());
  const n = Math.min(NEW_SLOT_MAX, o.count, days.length);
  return Array.from({ length: n }, (_, i) => {
    const seg = days.slice(Math.floor((i * days.length) / n), Math.floor(((i + 1) * days.length) / n));
    const mid = (seg.length - 1) / 2;
    const d = seg.map((x, k) => ({ x, n: load.get(x) ?? 0, far: Math.abs(k - mid) })).sort((a, b) => a.n - b.n || a.far - b.far)[0].x;
    return {
      key: `new-slot:${d}`, date: d, time: o.time, title: n > 1 ? `${o.title} ${i + 1}` : o.title, pillarId: null, pillarRaw: "", trend: "", productIds: [],
      captions: o.platforms.map((platform) => ({ platform, caption: "", hashtags: "", idea: "" })),
      issues: [], rowIssues: [], include: true, blocked: false, lines: [], newSlot: true,
    };
  });
}

export function checkPost(p: MassPost, ctx: Pick<GroupContext, "platforms" | "todayKey" | "existing" | "skipDays">): MassPost {
  const label = (code: string) => ctx.platforms.find((x) => x.code === code)?.label ?? code;
  const issues: MassIssue[] = [];
  let blocked = false;
  let include = true;
  if (!p.captions.length) { blocked = true; issues.push({ level: "error", text: "ไม่มีแพลตฟอร์มที่ลงได้" }); }
  else if (!isRealDate(p.date)) { blocked = true; issues.push({ level: "error", text: "วันที่ไม่ถูกต้อง" }); }
  else if (p.date < ctx.todayKey) { blocked = true; issues.push({ level: "error", text: "วันที่ผ่านไปแล้ว — ไม่ลง" }); }
  else if (!p.title.trim()) { blocked = true; issues.push({ level: "error", text: "ต้องมีหัวข้อ" }); }
  else {
    if (ctx.skipDays?.has(p.date)) {
      include = false;
      issues.push({ level: "warn", text: tr("ตรงวันที่ตั้งว่าไม่ลง — ไม่ได้ติ๊กให้ ย้ายวันหรือติ๊กเองได้", "On a skipped day — unticked. Move it or tick it yourself.") });
    }
    const sameDay = ctx.existing.filter((e) => e.date === p.date);
    if (sameDay.some((e) => normTitle(e.title) === normTitle(p.title))) {
      include = false;
      issues.push({ level: "warn", text: "วันนี้มีโพสต์หัวข้อนี้อยู่แล้ว (อาจเคยลงชุดนี้) — ไม่ได้ติ๊กให้ ติ๊กเองได้ถ้าตั้งใจ" });
    } else {
      const clash = p.captions.map((c) => c.platform).filter((code) => sameDay.some((e) => e.platforms.includes(code)));
      if (clash.length) issues.push({ level: "warn", text: `วันนี้ ${clash.map(label).join(", ")} มีโพสต์เดิมแล้ว — ลงเพิ่ม ไม่ทับ` });
    }
  }
  return { ...p, issues: [...issues, ...p.rowIssues], blocked, include: blocked ? false : include };
}

/** ระดับรวมของโพสต์ (ไว้ใส่สี/ไอคอน) */
export function postLevel(p: MassPost): "error" | "warn" | "ok" {
  if (p.blocked) return "error";
  return p.issues.some((i) => i.level === "warn" || i.level === "error") ? "warn" : "ok";
}

/** แบนเนอร์จากเทมเพลตประจำ 1 รอบ → 1 ใบในแผน (หลายช่องทางได้ ประเภทละช่องทาง) */
export function recurringPost(o: { ruleId: string; date: string; name: string; note?: string | null; time?: string; pieces: { platform: string; piece: string | null }[] }): MassPost {
  return {
    key: `recur:${o.ruleId}|${o.date}`, date: o.date, time: o.time ?? "10:00", title: o.name, pillarId: null, pillarRaw: "", trend: "", productIds: [],
    captions: o.pieces.map((x) => ({ platform: x.platform, caption: "", hashtags: "", idea: (o.note ?? "").trim(), ...(x.piece ? { piece: x.piece } : {}) })),
    issues: [], rowIssues: [], include: true, blocked: false, lines: [], recurring: { id: o.ruleId, date: o.date },
  };
}

// ── รูปครบ/สัดส่วน (คิดสดจากรูปกับประเภท ไม่เก็บค้างในโพสต์) ──
/** จำนวนรูปที่ต้องมีก่อนลงของจริง = มากสุดของทุกประเภทในใบนี้ (ข้อความล้วน = 0 · ไม่ระบุประเภท = 1) */
export const photosNeeded = (p: Pick<MassPost, "captions">, types: PieceType[]) => Math.max(0, ...p.captions.map((c) => minPhotos(findPiece(types, c.piece)?.kind ?? "image")));
export const photosReady = (p: Pick<MassPost, "captions" | "photos">, types: PieceType[]) => (p.photos?.length ?? 0) >= photosNeeded(p, types);
/** ประเภทที่ยังไม่มีรูปสัดส่วนตรงกัน (ไม่รู้ขนาดรูป / ไม่ได้ตั้งขนาด = ไม่เตือน) */
export function ratioIssues(p: Pick<MassPost, "captions" | "photos">, types: PieceType[], label: (code: string) => string): MassIssue[] {
  const photos = p.photos ?? [];
  if (!photos.length) return [];
  const used = p.captions.map((c) => findPiece(types, c.piece)).filter((x): x is PieceType => !!x);
  const out: MassIssue[] = used.filter((x) => !photos.some((ph) => ratioFits(x.ratios, ph)))
    .map((x) => ({ level: "warn", text: tr(`${label(x.platform)} ${x.name}: ยังไม่มีรูปขนาด ${x.ratios}`, `${label(x.platform)} ${pieceName(x)}: no image at ${x.ratios}`) }));
  if (out.length || used.length !== p.captions.length) return out;
  const odd = photos.filter((ph) => !used.some((x) => ratioFits(x.ratios, ph)));
  return odd.length ? [{ level: "warn", text: tr(`รูปสัดส่วนไม่ตรง ${odd.length} รูป: ${odd.slice(0, 2).map((x) => x.name).join(", ")}${odd.length > 2 ? "…" : ""}`, `${odd.length} image(s) with the wrong ratio: ${odd.slice(0, 2).map((x) => x.name).join(", ")}${odd.length > 2 ? "…" : ""}`) }] : [];
}

// ═══════════════ ส่งไปบันทึก ═══════════════

export type MassCreatePost = {
  date: string; time: string; title: string; pillar_id: string | null; brief: string | null;
  /** Parent SKU ที่ผูก (ตัวแรก = ตัวหลัก) — ไม่มี = ไม่ผูก */
  parent_sku_ids?: string[];
  platform_formats?: Record<string, string>;
  /** ประเภทคอนเทนต์ (คั่นจุลภาค) จากประเภทชิ้นงาน */
  post_type?: string | null;
  /** รูป/ลิงก์อ้างอิงของบรีฟ */
  ref_image_keys?: string[]; ref_links?: { url: string; label?: string }[];
  /** รอบของเทมเพลตประจำที่ใบนี้มาแทน */
  recurring?: { id: string; date: string };
  captions: { platform: string; caption: string; hashtags: string }[];
  /** ตัวอ้างอิงจากหน้าตรวจ (คืนคู่กับ id ที่สร้าง → แนบรูปต่อโพสต์) */
  ref?: string;
};
export const MASS_MAX_POSTS = 200;
/** AI ในระบบร่างได้ครั้งละไม่เกินกี่แถว (โพสต์ × แพลตฟอร์ม) — เกินนี้คำตอบยาวจนโดนตัด */
export const MASS_AI_MAX_ROWS = 160;

/** ไอเดียรูป/คลิปต่อแพลตฟอร์ม → บรีฟ (เหมือนกันทุกแพลตฟอร์ม = บรรทัดเดียว) */
export function briefFromCaptions(captions: MassCaption[], label: (code: string) => string): string | null {
  const ideas = captions.filter((c) => c.idea.trim());
  if (!ideas.length) return null;
  const uniq = new Set(ideas.map((c) => c.idea.trim()));
  if (uniq.size === 1) return [...uniq][0];
  return ideas.map((c) => `${label(c.platform)}: ${c.idea.trim()}`).join("\n");
}

/** บรีฟที่ลงคอนเทนต์ = เทรนด์ที่ใช้ (ถ้ามี) + ไอเดียรูป/คลิป */
export function massPostBrief(p: Pick<MassPost, "trend" | "captions" | "ideaNote">, label: (code: string) => string, types: PieceType[] = []): string | null {
  const pieces = p.captions.map((c) => { const x = findPiece(types, c.piece); return x ? `${label(c.platform)} ${x.name}${x.ratios ? ` (${x.ratios})` : ""}` : ""; }).filter(Boolean);
  const parts = [pieces.length ? `ชิ้นงาน: ${pieces.join(" · ")}` : "", p.trend.trim() ? `เทรนด์: ${p.trend.trim()}` : "", p.ideaNote?.trim() ? `ไอเดีย: ${p.ideaNote.trim()}` : "", briefFromCaptions(p.captions, label) ?? ""].filter(Boolean);
  return parts.length ? parts.join("\n") : null;
}

/** ตรวจโพสต์ฝั่งเซิร์ฟเวอร์ (กันข้อมูลที่ข้ามหน้าตรวจมา) · ผ่าน = null */
export function validateCreatePost(p: Partial<MassCreatePost>, todayKey: string, validPlatforms: Set<string>): string | null {
  if (!p || typeof p !== "object") return "ข้อมูลไม่ถูกต้อง";
  if (!isRealDate(String(p.date ?? ""))) return "วันที่ไม่ถูกต้อง";
  if (String(p.date) < todayKey) return "วันที่ผ่านไปแล้ว";
  if (!normTime(String(p.time ?? ""))) return "เวลาไม่ถูกต้อง";
  if (!String(p.title ?? "").trim()) return "ไม่มีหัวข้อ";
  const caps = Array.isArray(p.captions) ? p.captions : [];
  if (!caps.length || !caps.every((c) => c && validPlatforms.has(String(c.platform)))) return "แพลตฟอร์มไม่ถูกต้อง";
  return null;
}
