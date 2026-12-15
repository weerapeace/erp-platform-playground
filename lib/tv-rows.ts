/**
 * 📺 ทีวีโรงงาน — แถวรายการ + กระดานพลิกแบบสนามบิน + ปฏิทินแบบรายการ (ของกลาง pure · เทสต์ lib/__tests__/tv-dashboard.test.ts)
 *   ใช้ที่: กล่อง "ตาราง / รายการ" และกล่อง "ปฏิทิน" มุมมองรายการ (components/tv-dashboard/screen.tsx RowLine · FlipBoard)
 *   แผงตั้งค่า /admin/tv/editor → คลิกกล่อง (components/tv-dashboard/row-settings.tsx)
 *   ค่าทุกตัวเป็น "ไม่ใส่ = แบบเดิม" — layout เก่าวาดเหมือนเดิมทุกพิกเซล
 *   ⚠️ วันที่คิดตามเวลาไทยด้วย Date.UTC ทั้งหมด (กันวันเพี้ยนตามเขตเวลาเครื่อง/เซิร์ฟเวอร์)
 */
import type { StatusRow } from "@/lib/dept-status";
import type { TvCalDay } from "@/lib/tv-dashboard";

// ── ขนาด / แบบ ของแต่ละช่องในแถว ──
export type TvSize = "s" | "m" | "l";
export const TV_SIZE_K: Record<TvSize, number> = { s: 0.8, m: 1, l: 1.25 };
export const TV_SIZES: [TvSize, string, string][] = [["s", "เล็ก", "Small"], ["m", "กลาง", "Medium"], ["l", "ใหญ่", "Large"]];
export type TvImgShape = "square" | "rounded" | "circle";
export const TV_IMG_SHAPES: [TvImgShape, string, string][] = [["square", "เหลี่ยม", "Square"], ["rounded", "มุมมน", "Rounded"], ["circle", "วงกลม", "Circle"]];
export type TvJobStyle = "chip" | "text" | "dot";
export const TV_JOB_STYLES: [TvJobStyle, string, string][] = [["chip", "ชิปสี", "Colour chip"], ["text", "ตัวหนังสือเล็ก", "Small text"], ["dot", "จุดสี", "Dot"]];
export type TvStatusStyle = "pill" | "tag" | "dot" | "text";
export const TV_STATUS_STYLES: [TvStatusStyle, string, string][] = [["pill", "ป้ายเต็ม", "Full pill"], ["tag", "ป้ายเล็ก", "Small tag"], ["dot", "จุด", "Dot"], ["text", "ตัวหนังสือ", "Text"]];
export type TvProgStyle = "line" | "bar" | "pct" | "ring";
export const TV_PROG_STYLES: [TvProgStyle, string, string][] = [["line", "เส้นบางใต้แถว", "Thin bottom line"], ["bar", "แถบ", "Bar"], ["pct", "ตัวเลข %", "% number"], ["ring", "วงแหวน", "Ring"]];
export type TvDueStyle = "rel" | "date" | "both";
export const TV_DUE_STYLES: [TvDueStyle, string, string][] = [["rel", "อีก 2 วัน", "In 2 days"], ["date", "วันที่", "Date"], ["both", "ทั้งสองแบบ", "Both"]];
export type TvOwnerStyle = "name" | "avatar";
export const TV_OWNER_STYLES: [TvOwnerStyle, string, string][] = [["name", "ชื่อ", "Name"], ["avatar", "วงกลมอักษรย่อ", "Initials avatar"]];
/** ตำแหน่งของช่อง: ว่าง = ตามลำดับที่ลากเรียง · before = หน้าชื่อ · after = ต่อท้ายชื่อในบรรทัด · under = ใต้ชื่อ · end = ท้ายแถว */
export type TvPos = "before" | "after" | "under" | "end";
export const TV_POS: [TvPos, string, string][] = [["before", "หน้าชื่อ", "Before name"], ["after", "ต่อท้ายชื่อ", "After name"], ["under", "ใต้ชื่อ", "Under name"], ["end", "ท้ายแถว", "Row end"]];

export type TvRowFmt = {
  image?: { size?: TvSize; shape?: TvImgShape };
  title?: { size?: TvSize; lines?: 2; bold?: true; color?: string };
  jobType?: { style?: TvJobStyle; size?: TvSize; pos?: TvPos };
  status?: { style?: TvStatusStyle; size?: TvSize; pos?: Exclude<TvPos, "before"> };
  progress?: { style?: TvProgStyle; thick?: number; showPct?: boolean; color?: string };
  due?: { style?: TvDueStyle; size?: TvSize };
  owner?: { style?: TvOwnerStyle };
  code?: { size?: TvSize };
};
export type TvRowFmtKey = keyof TvRowFmt;
export const TV_FMT_KEYS: TvRowFmtKey[] = ["image", "title", "jobType", "status", "progress", "due", "owner", "code"];

const hex = (v: unknown): string | undefined => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined);
const oneOf = <T extends string>(v: unknown, list: [T, string, string][]): T | undefined => (list.some(([k]) => k === v) ? (v as T) : undefined);
/** ทิ้ง undefined · ว่างหมด = undefined */
function compact<T extends Record<string, unknown>>(o: T): T | undefined {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (v !== undefined) out[k] = v;
  return Object.keys(out).length ? (out as T) : undefined;
}

/** อ่านค่าหน้าตาช่องแบบปลอดภัย (ค่าแปลก ๆ ตัดทิ้ง · ว่างหมด = undefined = แบบเดิม) */
export function cleanRowFmt(v: unknown): TvRowFmt | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, Record<string, unknown> | undefined>;
  const g = (k: string) => (o[k] && typeof o[k] === "object" ? (o[k] as Record<string, unknown>) : {});
  const im = g("image"), ti = g("title"), jt = g("jobType"), st = g("status"), pr = g("progress"), du = g("due"), ow = g("owner"), co = g("code");
  const th = Math.round(Number(pr.thick));
  return compact<TvRowFmt>({
    image: compact({ size: oneOf(im.size, TV_SIZES), shape: oneOf(im.shape, TV_IMG_SHAPES) }),
    title: compact({ size: oneOf(ti.size, TV_SIZES), lines: ti.lines === 2 ? (2 as const) : undefined, bold: ti.bold === true ? (true as const) : undefined, color: hex(ti.color) }),
    jobType: compact({ style: oneOf(jt.style, TV_JOB_STYLES), size: oneOf(jt.size, TV_SIZES), pos: oneOf(jt.pos, TV_POS) }),
    status: compact({ style: oneOf(st.style, TV_STATUS_STYLES), size: oneOf(st.size, TV_SIZES), pos: st.pos === "before" ? undefined : (oneOf(st.pos, TV_POS) as Exclude<TvPos, "before"> | undefined) }),
    progress: compact({ style: oneOf(pr.style, TV_PROG_STYLES), thick: Number.isFinite(th) && pr.thick != null ? Math.min(16, Math.max(2, th)) : undefined, showPct: typeof pr.showPct === "boolean" ? pr.showPct : undefined, color: hex(pr.color) }),
    due: compact({ style: oneOf(du.style, TV_DUE_STYLES), size: oneOf(du.size, TV_SIZES) }),
    owner: compact({ style: oneOf(ow.style, TV_OWNER_STYLES) }),
    code: compact({ size: oneOf(co.size, TV_SIZES) }),
  });
}
/** แก้ค่าช่องเดียว (patch = null → คืนค่าเริ่มของช่องนั้น) */
export function patchRowFmt(fmt: TvRowFmt | undefined, key: TvRowFmtKey, patch: Record<string, unknown> | null): TvRowFmt | undefined {
  const cur = { ...(fmt ?? {}) } as Record<string, unknown>;
  if (patch === null) delete cur[key];
  else cur[key] = { ...((cur[key] as Record<string, unknown>) ?? {}), ...patch };
  return cleanRowFmt(cur);
}

// ── สีประเภทงาน (ตั้งครั้งเดียวในค่าตั้งทีวี ใช้ทุกจอ · ไม่ตั้ง = สีจากชุดตั้งต้นตามชื่อ key) ──
export const TV_JOB_PALETTE = ["#2563eb", "#059669", "#d97706", "#7c3aed", "#db2777", "#0891b2", "#65a30d", "#dc2626", "#475569"];
export function jobColorOf(key: string, colors?: Record<string, string> | null): string {
  const c = colors?.[key];
  if (c) return c;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return TV_JOB_PALETTE[h % TV_JOB_PALETTE.length];
}
export function cleanJobColors(v: unknown): Record<string, string> | undefined {
  if (!v || typeof v !== "object" || Array.isArray(v)) return undefined;
  const out: Record<string, string> = {};
  for (const [k, c] of Object.entries(v as Record<string, unknown>).slice(0, 80)) {
    const h = hex(c);
    if (h && k && k.length <= 60) out[k] = h;
  }
  return Object.keys(out).length ? out : undefined;
}

// ── ตัวช่วยข้อความ ──
const TH_MON = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
const TH_DOW = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];
const ymdUtc = (ymd: string) => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
/** "17 ธ.ค." จาก YYYY-MM-DD (ไม่พึ่งเขตเวลาเครื่อง) */
export function dueDateText(due: string | null | undefined): string {
  if (!due || !/^\d{4}-\d{2}-\d{2}/.test(due)) return "";
  const d = new Date(ymdUtc(due));
  return `${d.getUTCDate()} ${TH_MON[d.getUTCMonth()]}`;
}
/** YYYY-MM-DD ของวันนี้ + addDays ตามเวลาไทย */
export function bkkYmd(now: Date, addDays = 0): string {
  const t = new Date(now.getTime() + 7 * 3600_000);
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate() + addDays)).toISOString().slice(0, 10);
}
/** แยกตัวอักษรเป็นก้อนที่พลิกได้ทีละตัว — สระบน/ล่าง/วรรณยุกต์ไทยติดกับพยัญชนะ (ไม่ลอยแยก) */
export function charClusters(s: string): string[] {
  return s.match(/[\s\S][ัิ-ฺ็-๎]*/g) ?? [];
}
/** อักษรย่อ 1-2 ตัวจากชื่อคนแรก ("สมชาย ใจดี" → "สจ" · "Ai Test" → "AT") — ข้ามสระหน้า เ แ โ ใ ไ */
export function initialsOf(name: string | null | undefined): string {
  const first = (name ?? "").split(/[,·]/)[0].trim();
  if (!first) return "?";
  const head = (w: string) => (w.replace(/^[เ-ไ]+/, "").match(/^[\s\S][ัิ-ฺ็-๎]*/)?.[0] ?? w[0] ?? "").replace(/[ัิ-ฺ็-๎]/g, "");
  return first.split(/\s+/).filter(Boolean).slice(0, 2).map(head).join("").toUpperCase() || "?";
}

// ── กระดานพลิกแบบสนามบิน ──
export type TvListAnim = "flip" | "scroll" | "none";
export const TV_LIST_ANIMS: [TvListAnim, string, string][] = [["flip", "กระดานพลิกแบบสนามบิน", "Airport flip board"], ["scroll", "เลื่อนขึ้นช้า ๆ", "Slow scroll up"], ["none", "ไม่มี (นิ่ง)", "None (still)"]];
export type TvFlipStyle = "row" | "char" | "fade";
export const TV_FLIP_STYLES: [TvFlipStyle, string, string][] = [["row", "พลิกทีละแถวไล่กัน (แนะนำ ทีวีเก่า)", "Row-by-row, staggered (best for old TVs)"], ["char", "พลิกทีละตัวอักษร", "Per-character flip"], ["fade", "จางเปลี่ยนเฉย ๆ", "Simple fade"]];
export const TV_FLIP_SEC_DEFAULT = 8;
/** แบ่งแถวเป็นชุด ชุดละ per แถว · แถวที่ pinned (เลยกำหนด) ติดบนสุดทุกชุด (ไม่เกินครึ่งชุด · ที่เกินไปวนในชุดปกติ)
 *  ไม่มีแถว = [] · ทุกแถวติดบนหมด = ชุดเดียว */
export function flipSets<T>(rows: T[], per: number, pinned: (r: T) => boolean): T[][] {
  if (!rows.length) return [];
  const n = Math.max(1, Math.floor(per));
  const cap = n >= 2 ? Math.floor(n / 2) : 0;
  const pin: T[] = [], rest: T[] = [];
  for (const r of rows) (pinned(r) && pin.length < cap ? pin : rest).push(r);
  if (!rest.length) return [pin];
  const slots = n - pin.length;
  const out: T[][] = [];
  for (let i = 0; i < rest.length; i += slots) out.push([...pin, ...rest.slice(i, i + slots)]);
  return out;
}
export const isLateRow = (r: Pick<StatusRow, "daysOverdue">) => (r.daysOverdue ?? -1) > 0;

// ── ปฏิทิน: แบบ · แอนิเมชัน · วันที่วน ──
export type TvCalLook = "grid" | "list" | "swap";
export const TV_CAL_LOOKS: [TvCalLook, string, string][] = [["grid", "ตารางทั้งเดือน", "Month grid"], ["list", "รายการตามวัน", "List by day"], ["swap", "สลับเองทุก 1 นาที", "Auto-swap every 1 min"]];
export type TvCalAnim = "spot" | "glow" | "side" | "strip" | "corner" | "none";
export const TV_CAL_ANIMS: [TvCalAnim, string, string][] = [
  ["glow", "ไฮไลต์ในช่อง (เรืองแสง + ขยายนิด)", "Highlight in cell (glow + slight scale)"],
  ["side", "แผงข้าง (ตารางย่อ รายละเอียดด้านขวา)", "Side panel (details on the right)"],
  ["strip", "แถบล่าง (รายละเอียดใต้ตาราง)", "Bottom strip (details under the grid)"],
  ["corner", "การ์ดเล็กมุมขวาล่าง", "Small corner card"],
  ["spot", "แบบเดิม: ป๊อปการ์ดใหญ่ทับปฏิทิน", "Old: big pop-over card"],
  ["none", "ไม่มี (นิ่ง)", "None (still)"],
];
export const TV_CAL_SPEEDS = [3, 5, 8] as const;
export const TV_CAL_SWAP_SEC = 60;
/** วันที่วนโชว์ทีละวัน: วันที่มีงาน เริ่มจากวันนี้ไปข้างหน้า แล้วต่อด้วยวันที่ผ่านแล้ว
 *  near = เฉพาะวันนี้ + 7 วันข้างหน้า + วันที่มีงานเลยกำหนด · ไม่ near = ทุกวันในเดือน (แบบเดิม) */
export function calCycleDays(days: TvCalDay[], byDay: Map<string, StatusRow[]>, now: Date, near = false): TvCalDay[] {
  const today = bkkYmd(now), end = bkkYmd(now, 7);
  const list = days.filter((d) => {
    const items = byDay.get(d.ymd) ?? [];
    if (!items.length) return false;
    if (!near) return d.inMonth;
    return (d.ymd >= today && d.ymd <= end) || (d.ymd < today && items.some(isLateRow));
  });
  const start = list.findIndex((d) => d.ymd >= today);
  return start > 0 ? [...list.slice(start), ...list.slice(0, start)] : list;
}

/** 1 แถวในปฏิทินแบบรายการ + หัวกลุ่มวันที่ */
export type TvCalLine = { r: StatusRow; g: string; label: string; late: boolean };
/** ปฏิทินแบบรายการ: งานเลยกำหนดอยู่บนสุด (เลยนานสุดก่อน) → แล้วตามวันครบ ตั้งแต่วันนี้ถึง to (near = ถึงวันนี้+7)
 *  งานไม่มีกำหนดไม่โชว์ · หัวกลุ่ม: เลยกำหนด / วันนี้ · 15 ธ.ค. / พรุ่งนี้ · 16 ธ.ค. / พ. 17 ธ.ค. */
export function calListLines(rows: StatusRow[], now: Date, to: string, near = false): TvCalLine[] {
  const today = bkkYmd(now), tomorrow = bkkYmd(now, 1);
  const last = near ? bkkYmd(now, 7) : to;
  const late: TvCalLine[] = [], next: TvCalLine[] = [];
  for (const r of rows) {
    const due = r.due ? r.due.slice(0, 10) : null;
    if (!due) continue;
    if (isLateRow(r) || due < today) { if (isLateRow(r)) late.push({ r, g: "late", label: "เลยกำหนด", late: true }); continue; }
    if (due > last) continue;
    const dt = new Date(ymdUtc(due));
    const label = due === today ? `วันนี้ · ${dueDateText(due)}` : due === tomorrow ? `พรุ่งนี้ · ${dueDateText(due)}` : `${TH_DOW[dt.getUTCDay()]} ${dueDateText(due)}`;
    next.push({ r, g: due, label, late: false });
  }
  late.sort((a, b) => (b.r.daysOverdue ?? 0) - (a.r.daysOverdue ?? 0));
  next.sort((a, b) => (a.g < b.g ? -1 : a.g > b.g ? 1 : 0));
  return [...late, ...next];
}
