/**
 * 🕐 กล่องนาฬิกาทีวี (ของกลาง · pure · ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์ · เทสต์ lib/__tests__/tv-dashboard.test.ts)
 *   เจ้าของเลือก 2026-12-15: นาฬิกา 5 แบบ (ดิจิทัล · เข็ม · เข็ม+ดิจิทัล · นาฬิกาทราย · นาฬิกาหรู 3 หน้าปัด)
 *   รูปแบบเวลา 4 แบบ · วันที่ 3 แบบ · ข้อความบน/ล่าง (ล่างเปลี่ยนตามเวลาได้) · เวลาไทย/จีน (หลายประเทศในกล่องเดียว) · สีแยก 3 จุด
 *   นาฬิกาทรายนับถึง: ช่วงถัดไป / พักเที่ยง / เลิกงาน / เวลาที่ตั้งเอง — เวลาพัก/เลิกงานมาจาก "เวลางาน" ชุดเดียว (TvSettings.shift · /admin/tv แท็บ ตัวเลือก)
 *   ⚠️ เวลาทั้งหมดคิดเป็นเวลาไทยเอง (บวก 7 ชม. แล้วอ่าน UTC) — ไม่พึ่ง Intl ของกล่องทีวีรุ่นเก่า และไม่พึ่ง timezone ของเครื่อง
 *   ใช้ที่: components/tv-dashboard/clock-faces.tsx (วาด) · clock-settings.tsx (แผงตั้งค่าในหน้าจัดจอ) · top-bar.tsx (นาฬิกาหัวจอ)
 */
import { tr, getLang } from "@/lib/lang";

export type TvClockStyle = "digital" | "analog" | "both" | "hourglass" | "watch";
export type TvClockFormat = "hm" | "hms" | "12h" | "thai";
export type TvClockDate = "full" | "short" | "none";
export type TvClockZone = "th" | "cn";
export type TvWatchDial = "classic" | "sport" | "minimal";
export type TvWatchTone = "gold" | "silver" | "rose" | "black";
export type TvHgTarget = "next" | "lunch" | "end" | "custom";
export type TvHgShow = "left" | "now" | "none";

/** ค่าตั้งของกล่องนาฬิกา 1 กล่อง (TvWidget.clk) · ไม่มี clk = กล่องนาฬิกาแบบเดิมทุกพิกเซล */
export type TvClock = {
  style: TvClockStyle;
  /** ว่าง = ตามสวิตช์ "นาฬิกามีวินาที" ของจอ (กล่องเก่า) */
  format?: TvClockFormat;
  date: TvClockDate;
  top?: string; topEn?: string;
  bottom?: string; bottomEn?: string;
  /** ข้อความล่างเปลี่ยนตามเวลา เช่น "อีก 25 นาทีพักเที่ยง" (ไม่มีอะไรใกล้ = ข้อความล่างที่พิมพ์ไว้) */
  bottomAuto?: boolean;
  /** ประเทศ (ตัวแรก = หลัก) · 2 ตัว = โชว์คู่กันในกล่องเดียว */
  zones: TvClockZone[];
  /** สีตัวเลข/เข็ม · สีวันที่+ข้อความบน · สีข้อความล่าง (#rrggbb · ว่าง = ตามธีม) — สีพื้นกล่อง = TvWidget.bg เดิม */
  numColor?: string; dateColor?: string; bottomColor?: string;
  // นาฬิกาทราย
  hgTarget?: TvHgTarget;
  hgAt?: string;
  hgLabel?: string; hgLabelEn?: string;
  hgShow?: TvHgShow;
  /** 5 นาทีสุดท้าย ทรายกับตัวเลขเป็นสีแดง (ค่าเริ่ม = เปิด) · ครบเวลาแล้วพลิกเริ่มช่วงใหม่ (ค่าเริ่ม = เปิด) */
  hgRed?: boolean;
  hgFlip?: boolean;
  // นาฬิกาหรู
  dial?: TvWatchDial;
  /** ว่าง = สีตามหน้าปัด (คลาสสิก = ทอง · สปอร์ต = กรมท่า · มินิมอล = เงิน) */
  tone?: TvWatchTone;
  /** เข็มวินาทีเดินลื่น (ค่าเริ่ม = เปิด · ทีวีเก่าช้า → ปิด = เดินทีละวินาที) */
  sweep?: boolean;
  dateWindow?: boolean;
  logo?: boolean;
  /** ซ่อนเวลาดิจิทัลข้าง ๆ ให้หน้าปัดเต็มกล่อง */
  hideDigital?: boolean;
};

export const DEFAULT_TV_CLOCK: TvClock = { style: "digital", date: "full", zones: ["th"] };

export const TV_CLOCK_STYLES = (): [TvClockStyle, string][] => [
  ["digital", tr("ดิจิทัล", "Digital")], ["analog", tr("เข็ม", "Analog")], ["both", tr("เข็ม + ดิจิทัล", "Analog + digital")],
  ["hourglass", tr("นาฬิกาทราย", "Hourglass")], ["watch", tr("นาฬิกาหรู", "Luxury watch")],
];
export const TV_CLOCK_FORMATS = (): [TvClockFormat, string][] => [["hm", "14:35"], ["hms", "14:35:08"], ["12h", "2:35 PM"], ["thai", tr("14.35 น.", "14.35")]];
export const TV_CLOCK_DATES = (): [TvClockDate, string][] => [["full", tr("เต็ม (พุธที่ 15 ธันวาคม)", "Full (Wednesday 15 December)")], ["short", tr("สั้น (15/12/69)", "Short (15/12/26)")], ["none", tr("ซ่อน", "Hidden")]];
export const TV_CLOCK_ZONE_HOURS: Record<TvClockZone, number> = { th: 7, cn: 8 };
export const zoneLabel = (z: TvClockZone) => (z === "cn" ? tr("จีน", "China") : tr("ไทย", "Thailand"));
export const TV_WATCH_DIALS = (): [TvWatchDial, string][] => [["classic", tr("คลาสสิกทอง", "Classic gold")], ["sport", tr("สปอร์ต หน้าปัดย่อย", "Sport sub-dials")], ["minimal", tr("มินิมอลเงิน", "Minimal silver")]];
export const TV_WATCH_TONES = (): [TvWatchTone, string][] => [["gold", tr("ทอง", "Gold")], ["silver", tr("เงิน", "Silver")], ["rose", tr("โรสโกลด์", "Rose gold")], ["black", tr("ดำ", "Black")]];
export const TV_HG_TARGETS = (): [TvHgTarget, string][] => [["next", tr("ช่วงถัดไป (อัตโนมัติ)", "Next period (auto)")], ["lunch", tr("พักเที่ยง", "Lunch break")], ["end", tr("เลิกงาน", "End of work")], ["custom", tr("เวลาที่ตั้งเอง", "Custom time")]];
export const TV_HG_SHOW = (): [TvHgShow, string][] => [["left", tr("เวลาที่เหลือ", "Time left")], ["now", tr("เวลาตอนนี้", "Current time")], ["none", tr("ไม่โชว์", "Nothing")]];

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const hex = (v: unknown) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined);
const txt = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.slice(0, max) : undefined);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (list.includes(v as T) ? (v as T) : undefined);
const offIf = (v: unknown) => (v === false ? false : undefined);

/** อ่านค่าตั้งนาฬิกาแบบปลอดภัย · ไม่ใช่ object = undefined (กล่องเก่า) · ช่องเปิดเป็นค่าเริ่มเก็บเป็นว่าง (layout เล็ก) */
export function cleanClock(v: unknown): TvClock | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const o = v as Record<string, unknown>;
  const zones = Array.isArray(o.zones) ? [...new Set(o.zones.filter((z): z is TvClockZone => z === "th" || z === "cn"))].slice(0, 2) : [];
  const c: TvClock = {
    style: oneOf(o.style, ["digital", "analog", "both", "hourglass", "watch"] as const) ?? "digital",
    format: oneOf(o.format, ["hm", "hms", "12h", "thai"] as const),
    date: oneOf(o.date, ["full", "short", "none"] as const) ?? "full",
    top: txt(o.top, 60), topEn: txt(o.topEn, 60),
    bottom: txt(o.bottom, 120), bottomEn: txt(o.bottomEn, 120),
    bottomAuto: o.bottomAuto === true || undefined,
    zones: zones.length ? zones : ["th"],
    numColor: hex(o.numColor), dateColor: hex(o.dateColor), bottomColor: hex(o.bottomColor),
    hgTarget: oneOf(o.hgTarget, ["next", "lunch", "end", "custom"] as const),
    hgAt: typeof o.hgAt === "string" && HHMM.test(o.hgAt) ? o.hgAt : undefined,
    hgLabel: txt(o.hgLabel, 40), hgLabelEn: txt(o.hgLabelEn, 40),
    hgShow: oneOf(o.hgShow, ["left", "now", "none"] as const),
    hgRed: offIf(o.hgRed), hgFlip: offIf(o.hgFlip),
    dial: oneOf(o.dial, ["classic", "sport", "minimal"] as const),
    tone: oneOf(o.tone, ["gold", "silver", "rose", "black"] as const),
    sweep: offIf(o.sweep), dateWindow: offIf(o.dateWindow),
    logo: o.logo === true || undefined, hideDigital: o.hideDigital === true || undefined,
  };
  for (const k of Object.keys(c) as (keyof TvClock)[]) if (c[k] === undefined) delete c[k];
  return c;
}

/** กล่องนี้มีวินาทีไหม: ตั้งรูปแบบเวลาเอง = ตามนั้น · ยังไม่ตั้ง = ตามสวิตช์ของจอ (กล่องเก่า) */
export const clockSeconds = (format: TvClockFormat | undefined, globalSeconds: boolean): boolean => (format ? format === "hms" : globalSeconds);

// ── เวลา ────────────────────────────────────────────────────

const p2 = (n: number) => (n < 10 ? `0${n}` : `${n}`);
/** วันเวลาในประเทศนั้น (อ่านด้วย getUTC*) */
export const zoned = (d: Date, zone: TvClockZone = "th") => new Date(d.getTime() + TV_CLOCK_ZONE_HOURS[zone] * 3600_000);

/** ชิ้นส่วนเวลา: ตัวเลขแต่ละช่อง + ตัวคั่น (":" หรือ ".") + คำท้าย (PM / น.) — วาดแยกเพื่อให้ตัวคั่นกะพริบได้ */
export function clockParts(d: Date, format: TvClockFormat, zone: TvClockZone = "th"): { parts: string[]; sep: string; suffix: string } {
  const b = zoned(d, zone);
  const h = b.getUTCHours(), m = b.getUTCMinutes(), s = b.getUTCSeconds();
  if (format === "12h") return { parts: [String(h % 12 === 0 ? 12 : h % 12), p2(m)], sep: ":", suffix: h < 12 ? "AM" : "PM" };
  if (format === "thai") return { parts: [p2(h), p2(m)], sep: ".", suffix: getLang() === "en" ? "" : "น." };
  return { parts: format === "hms" ? [p2(h), p2(m), p2(s)] : [p2(h), p2(m)], sep: ":", suffix: "" };
}
export function clockText(d: Date, format: TvClockFormat, zone: TvClockZone = "th"): string {
  const c = clockParts(d, format, zone);
  return c.parts.join(c.sep) + (c.suffix ? ` ${c.suffix}` : "");
}

const TH_DAY = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const TH_MON = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
const EN_DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const EN_MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "พุธที่ 15 ธันวาคม" / "15/12/69" (ปี พ.ศ. 2 หลัก) · อังกฤษ "Wednesday 15 December" / "15/12/26" · none = "" */
export function clockDateText(d: Date, mode: TvClockDate, zone: TvClockZone = "th", lang: "th" | "en" = getLang()): string {
  if (mode === "none") return "";
  const b = zoned(d, zone);
  const day = b.getUTCDate(), mon = b.getUTCMonth(), y = b.getUTCFullYear();
  if (mode === "short") return `${p2(day)}/${p2(mon + 1)}/${p2((lang === "en" ? y : y + 543) % 100)}`;
  return lang === "en" ? `${EN_DAY[b.getUTCDay()]} ${day} ${EN_MON[mon]}` : `${TH_DAY[b.getUTCDay()]}ที่ ${day} ${TH_MON[mon]}`;
}
/** มุมเข็ม (องศา จาก 12 นาฬิกา ตามเข็ม) */
export function handAngles(d: Date, zone: TvClockZone = "th"): { h: number; m: number; s: number } {
  const b = zoned(d, zone);
  const s = b.getUTCSeconds(), m = b.getUTCMinutes() + s / 60, h = (b.getUTCHours() % 12) + m / 60;
  return { h: h * 30, m: m * 6, s: s * 6 };
}
/** ข้อความผู้ใช้ตั้ง 2 ภาษา: อังกฤษว่าง = ใช้ไทย */
export const pickLang = (th: string | undefined, en: string | undefined): string => (getLang() === "en" ? en || th || "" : th || "");

// ── เวลางาน (กะ) — ชุดเดียวใช้ทั้งโรงงาน ────────────────────

export type TvShiftBreak = { label: string; labelEn?: string; from: string; to: string; lunch?: boolean };
export type TvShift = { start: string; end: string; breaks: TvShiftBreak[] };
export const TV_SHIFT_MAX_BREAKS = 6;
export const DEFAULT_TV_SHIFT: TvShift = { start: "08:00", end: "17:30", breaks: [{ label: "พักเที่ยง", labelEn: "Lunch", from: "12:00", to: "13:00", lunch: true }] };
const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** เวลางานแบบปลอดภัย · เลิกก่อนเริ่ม = ค่าเริ่มต้น · พักที่ผิด (จบก่อนเริ่ม/อยู่นอกเวลางาน) ทิ้ง · เรียงตามเวลา · พักเที่ยงได้แค่ 1 ช่วง */
export function cleanShift(v: unknown): TvShift {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_TV_SHIFT;
  const start = typeof o.start === "string" && HHMM.test(o.start) ? o.start : d.start;
  const end = typeof o.end === "string" && HHMM.test(o.end) ? o.end : d.end;
  if (toMin(end) <= toMin(start)) return { ...d, breaks: d.breaks.map((b) => ({ ...b })) };
  if (!Array.isArray(o.breaks)) return { start, end, breaks: d.breaks.filter((b) => toMin(b.from) > toMin(start) && toMin(b.to) < toMin(end)).map((b) => ({ ...b })) };
  let lunch = false;
  const breaks: TvShiftBreak[] = [];
  for (const raw of o.breaks.slice(0, TV_SHIFT_MAX_BREAKS)) {
    const b = (raw ?? {}) as Record<string, unknown>;
    if (typeof b.from !== "string" || !HHMM.test(b.from) || typeof b.to !== "string" || !HHMM.test(b.to)) continue;
    const f = toMin(b.from), t = toMin(b.to);
    if (t <= f || f <= toMin(start) || t >= toMin(end)) continue;
    const isLunch = b.lunch === true && !lunch;
    if (isLunch) lunch = true;
    breaks.push({ label: txt(b.label, 30) ?? tr("พัก", "Break"), ...(txt(b.labelEn, 30) ? { labelEn: txt(b.labelEn, 30) } : {}), from: b.from, to: b.to, ...(isLunch ? { lunch: true } : {}) });
  }
  breaks.sort((a, b) => toMin(a.from) - toMin(b.from));
  return { start, end, breaks };
}

export type TvShiftEvent = { min: number; kind: "start" | "break" | "back" | "end"; label: string; labelEn: string };
/** จุดเปลี่ยนช่วงในวัน (เริ่มงาน · เริ่มพัก · กลับเข้างาน · เลิกงาน) เรียงตามเวลา */
export function shiftEvents(s: TvShift): TvShiftEvent[] {
  const ev: TvShiftEvent[] = [{ min: toMin(s.start), kind: "start", label: "เริ่มงาน", labelEn: "Work starts" }];
  for (const b of s.breaks) {
    ev.push({ min: toMin(b.from), kind: "break", label: b.label, labelEn: b.labelEn || b.label });
    ev.push({ min: toMin(b.to), kind: "back", label: "กลับเข้างาน", labelEn: "Back to work" });
  }
  ev.push({ min: toMin(s.end), kind: "end", label: "เลิกงาน", labelEn: "End of work" });
  return ev.sort((a, b) => a.min - b.min);
}

/** เที่ยงคืนของวันนี้ตามเวลาไทย (ms) */
export const bkkMidnight = (nowMs: number): number => { const DAY = 86_400_000, off = 7 * 3600_000; return Math.floor((nowMs + off) / DAY) * DAY - off; };
/** ครั้งถัดไปของเวลา HH:MM (ไทย) หลังตอนนี้ — เลยแล้ววันนี้ = พรุ่งนี้ */
export function nextAt(min: number, nowMs: number): number {
  const t = bkkMidnight(nowMs) + min * 60_000;
  return t > nowMs ? t : t + 86_400_000;
}

export type TvHourglass = { at: number; from: number; label: string; left: number; frac: number; key: string };
/** นาฬิกาทรายนับถึงไหน: at = เวลาเป้า · from = จุดเริ่มช่วง (ทรายเต็มบน) · frac = ทรายบนที่เหลือ 0–1 · null = ตั้งไม่ครบ (เช่น ไม่มีพักเที่ยง) */
export function hourglassState(c: Pick<TvClock, "hgTarget" | "hgAt" | "hgLabel" | "hgLabelEn">, shift: TvShift, nowMs: number): TvHourglass | null {
  const ev = shiftEvents(shift);
  const en = getLang() === "en";
  const mode = c.hgTarget ?? "next";
  let at: number, name: string;
  if (mode === "next") {
    const next = ev.map((e) => ({ e, t: nextAt(e.min, nowMs) })).sort((a, b) => a.t - b.t)[0];
    at = next.t; name = en ? next.e.labelEn : next.e.label;
  } else if (mode === "lunch") {
    const b = shift.breaks.find((x) => x.lunch) ?? null;
    if (!b) return null;
    at = nextAt(toMin(b.from), nowMs); name = en ? b.labelEn || b.label : b.label;
  } else if (mode === "end") {
    at = nextAt(toMin(shift.end), nowMs); name = en ? "End of work" : "เลิกงาน";
  } else {
    if (!c.hgAt) return null;
    at = nextAt(toMin(c.hgAt), nowMs); name = en ? "Time" : "ถึงเวลา";
  }
  // จุดเริ่มช่วง = จุดเปลี่ยนช่วงล่าสุดที่ผ่านมาแล้ว (ย้อนดูถึงเมื่อวาน) · ไม่มี = 24 ชม.ก่อนเป้า
  const mid = bkkMidnight(nowMs);
  let from = at - 86_400_000;
  for (const e of ev) for (const day of [mid - 86_400_000, mid]) {
    const t = day + e.min * 60_000;
    if (t <= nowMs && t < at && t > from) from = t;
  }
  const label = (en ? c.hgLabelEn || c.hgLabel : c.hgLabel) || `${name} ${clockText(new Date(at), "hm")}`;
  const left = Math.max(0, at - nowMs);
  return { at, from, label, left, frac: Math.max(0, Math.min(1, left / Math.max(1, at - from))), key: String(at) };
}

/** ทรายบนที่เหลือของกล่องนับถอยหลังถึงวันที่ (ไม่มีจุดเริ่ม → ใช้หน้าต่าง 1 ชม. / 1 วัน / 7 วัน / 30 วัน ตามระยะที่เหลือ) */
export function countdownFrac(leftMs: number): number {
  if (!(leftMs > 0)) return 0;
  const H = 3600_000;
  const span = leftMs <= H ? H : leftMs <= 24 * H ? 24 * H : leftMs <= 7 * 24 * H ? 7 * 24 * H : 30 * 24 * H;
  return Math.min(1, leftMs / span);
}
/** 5 นาทีสุดท้าย */
export const TV_HG_RED_MS = 5 * 60_000;
export const hgIsRed = (leftMs: number) => leftMs > 0 && leftMs <= TV_HG_RED_MS;
/** เวลาที่เหลือ "25:08" / "1:25:08" */
export function fmtLeft(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return h > 0 ? `${h}:${p2(m)}:${p2(ss)}` : `${p2(m)}:${p2(ss)}`;
}

/** ข้อความล่างที่เปลี่ยนตามเวลา: ก่อนเปลี่ยนช่วงไม่เกิน 60 นาที = "อีก 25 นาทีพักเที่ยง" · ระหว่างพัก = "พักเที่ยง ถึง 13:00" · อื่น ๆ = null (ใช้ข้อความที่พิมพ์ไว้) */
export const TV_BOTTOM_AUTO_MIN = 60;
export function autoBottomText(shift: TvShift, nowMs: number): string | null {
  const en = getLang() === "en";
  const mid = bkkMidnight(nowMs);
  const nowMin = (nowMs - mid) / 60_000;
  const brk = shift.breaks.find((b) => nowMin >= toMin(b.from) && nowMin < toMin(b.to));
  if (brk) return en ? `${brk.labelEn || brk.label} until ${brk.to}` : `${brk.label} ถึง ${brk.to}`;
  const next = shiftEvents(shift).find((e) => e.min > nowMin && e.min - nowMin <= TV_BOTTOM_AUTO_MIN);
  if (!next) return null;
  const mins = Math.max(1, Math.ceil(next.min - nowMin));
  return en ? `${next.labelEn} in ${mins} min` : `อีก ${mins} นาที${next.label}`;
}
