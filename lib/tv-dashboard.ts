/**
 * 📺 ทีวีโรงงาน — ของกลาง (pure · ใช้ได้ทั้งเบราว์เซอร์และเซิร์ฟเวอร์ · มีเทสต์ lib/__tests__/tv-dashboard.test.ts)
 *   จอทีวี = ตาราง 16 × 9 ช่อง (ช่องจัตุรัสพอดี 16:9) · 1 แผนก = 1 จอ = 1 layout · widget วางเป็นช่อง (เช่น กราฟ 3×3 · ตาราง 4×4)
 *   ข้อมูลทุก widget มาจาก DeptSummary ก้อนเดียวกับหน้า /status/<แผนก> และที่ Claude ตอบ (lib/dept-status-server)
 *   → ตัวเลขบนทีวี = บนโน้ตบุ๊ก = ที่ Claude ตอบ
 *   ใช้ที่: /tv (จอทีวี) · /admin/tv (ตั้งค่า + ดูตัวอย่าง) · /admin/tv/editor (ลากวาง) · /api/tv/* · คู่มือ docs/tv-kiosk.md
 */
import { bangkokClock } from "@/lib/discord-events";
import { DEFAULT_CUSTOM_THEME, cleanCdStyle, cleanCustomTheme, cleanDeco, cleanThemeKey, isThemeKey, type TvCdStyle, type TvCustomTheme, type TvDeco, type TvThemeKey } from "@/lib/tv-themes";
import { cleanHandoff, type TvHandoff } from "@/lib/tv-handoff";
import { cleanClock, cleanShift, DEFAULT_TV_SHIFT, type TvClock, type TvClockFormat, type TvShift } from "@/lib/tv-clock";
import { cleanJobColors, cleanRowFmt, TV_CAL_ANIMS, TV_CAL_LOOKS, TV_FLIP_STYLES, TV_LIST_ANIMS, type TvCalAnim, type TvCalLook, type TvFlipStyle, type TvListAnim, type TvRowFmt } from "@/lib/tv-rows";
import { bkkYmd, cleanGoalX, filterGoalItems, goalGroups, goalLookOf, goalStreak, goalTargetX, isGoalLook, TV_GOAL_KINDS, type TvGoalFeed, type TvGoalLook, type TvGoalStateX, type TvGoalX } from "@/lib/tv-goal";
import { DEPARTMENTS, deptByKey, sortRows, type DeptKey, type DeptSummary, type StatusCard, type StatusCount, type StatusRow } from "@/lib/dept-status";

export const TV_COLS = 16;
export const TV_ROWS = 9;

// ── widget ─────────────────────────────────────────────────

export type TvWidgetType = "kpi" | "chart" | "list" | "calendar" | "ready" | "clock" | "text" | "countdown" | "photos" | "goal" | "board" | "timeline" | "qr";
/** ยอดวันนี้เทียบเป้า (widget goal) — นับจากฐานข้อมูลตามเวลาไทย (lib/tv-dashboard-server loadTodayCounts) */
export type TvGoalSource = "mo_finished" | "mo_cut" | "mo_new" | "qc_in";
export const TV_GOAL_SOURCES: Record<TvGoalSource, { label: string; unit: string }> = {
  mo_finished: { label: "ผลิตเสร็จ รับเข้าคลังวันนี้", unit: "ชิ้น" },
  mo_cut: { label: "ตัดเสร็จวันนี้", unit: "ชิ้น" },
  mo_new: { label: "เปิดใบสั่งผลิตวันนี้", unit: "ใบ" },
  qc_in: { label: "เข้าโกดัง QC วันนี้", unit: "ชิ้น" },
};
/** ยอดวันนี้: `<src>` = จำนวนชิ้น (ผลรวม qty) · `<src>_docs` = จำนวนใบ */
export type TvGoalKey = TvGoalSource | `${TvGoalSource}_docs`;
export type TvTodayCounts = Partial<Record<TvGoalKey, number>>;
/** ช่องที่โชว์ในแถวตาราง (เลือก + เรียงได้ต่อกล่อง · ว่าง = แบบเดิม) */
export type TvRowField = "image" | "code" | "title" | "note" | "owner" | "status" | "due" | "qty" | "progress" | "brand" | "jobType";
export const TV_ROW_FIELDS: [TvRowField, string][] = [
  ["image", "รูปสินค้า"], ["code", "รหัส"], ["title", "ชื่องาน"], ["note", "หมายเหตุ"], ["owner", "คนทำ"],
  ["status", "สถานะ"], ["due", "กำหนดส่ง"], ["qty", "จำนวน"], ["progress", "ความคืบหน้า"], ["brand", "แบรนด์"], ["jobType", "ประเภทงาน"],
];
export const TV_ROW_FIELD_EN: Record<TvRowField, string> = {
  image: "Product image", code: "Code", title: "Job name", note: "Note", owner: "Owner", status: "Status", due: "Due", qty: "Qty", progress: "Progress", brand: "Brand", jobType: "Job type",
};
/** กล่องรายการที่เพิ่มใหม่ (เจ้าของเลือก 2026-12-15): รูปสินค้า + ชื่องาน ไม่โชว์รหัส · กล่องเก่าไม่ตั้ง cols = แบบเดิม */
export const NEW_LIST_FIELDS: TvRowField[] = ["image", "title", "jobType", "status", "due", "progress"];
/** ค่าเริ่มของกล่องที่ยังไม่เคยเลือกช่อง (หน้าตาเหมือนก่อนมีตัวเลือก) */
export const DEFAULT_ROW_FIELDS: TvRowField[] = ["image", "code", "title", "note", "status", "due", "progress"];
export type TvRowSort = "late" | "code" | "progress" | "qty";
export const TV_ROW_SORT_LABEL: Record<TvRowSort, string> = {
  late: "เลยกำหนดนานสุดก่อน → ใกล้ครบ (ค่าเริ่ม)", code: "รหัส ก → ฮ / A → Z", progress: "คืบหน้าน้อยสุดก่อน", qty: "จำนวนมากสุดก่อน",
};
export type TvFontScale = "s" | "m" | "l";
export const TV_FONT_SCALE: Record<TvFontScale, { label: string; k: number }> = { s: { label: "เล็ก", k: 0.85 }, m: { label: "กลาง", k: 1 }, l: { label: "ใหญ่", k: 1.2 } };
/** bar/ring/big = แบบเดิม · อื่น ๆ = หน้าตาใหม่ 9 แบบ (lib/tv-goal TV_GOAL_LOOKS · components/tv-dashboard/goal-styles) */
export type TvGoalStyle = "bar" | "ring" | "big" | TvGoalLook;
export const TV_GOAL_STYLE_LABEL: Record<"bar" | "ring" | "big", string> = { bar: "แถบยาว", ring: "วงกลม %", big: "ตัวเลขใหญ่" };
export const TH_DOW_SHORT = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
export type TvMetric = "open" | "overdue" | "dueToday" | "noDue" | "status";
export type TvColor = "blue" | "green" | "amber" | "purple" | "slate";

export type TvWidget = {
  id: string;
  type: TvWidgetType;
  x: number; y: number; w: number; h: number;
  title?: string;
  /** การ์ด (หน้าในเมนู) ที่ใช้ข้อมูล = href เช่น /master/manufacturing-orders · ว่าง = การ์ดแรกที่มีตัวเลข */
  card?: string | null;
  metric?: TvMetric;
  /** ใช้กับ metric=status (นับสถานะนี้) และตัวกรองรายการ */
  status?: string | null;
  chart?: "bar" | "pie";
  limit?: number;
  overdueOnly?: boolean;
  brand?: string | null;
  /** เป็นสีแดงเมื่อค่ามากกว่าเลขนี้ (เช่น 0 = มีเลยกำหนดแม้ใบเดียวก็แดง) · null = ไม่เตือน */
  alertOver?: number | null;
  color?: TvColor;
  text?: string;
  /** นับถอยหลังถึงเวลานี้ (YYYY-MM-DDTHH:mm เวลาไทย) */
  target?: string | null;
  images?: string[];
  /** ปฏิทิน (แบบเก่า): กี่วันข้างหน้า — เลิกใช้แล้ว (เก็บไว้ไม่ให้ layout เก่าพัง) · ตอนนี้ใช้ calMode */
  days?: number;
  /** ปฏิทิน: "month" = ทั้งเดือน (ค่าเริ่มต้น) · "week" = สัปดาห์นี้แถวเดียว · เริ่มวันจันทร์ทั้งคู่ */
  calMode?: TvCalMode;
  /** ปฏิทิน: ใช้วันไหน (เฉพาะข้อมูลที่มี 2 แบบ เช่น ปฏิทินนัดส่ง QC) · "customer" = นัดส่งลูกค้า (ค่าเริ่มต้น) · "worker" = ช่างนัดส่ง */
  calDate?: "customer" | "worker";
  /** ปฏิทิน: โชว์รหัส / ชื่อสินค้าใต้รูป (ค่าเริ่มต้น = ปิด · รูป + จำนวนอย่างเดียว) */
  showCode?: boolean;
  showName?: boolean;
  /** ปฏิทิน: แอนิเมชัน "spot" = ขยายเด่นทีละวันที่มีงาน ทุก 3 วิ (ค่าเริ่ม) · "none" = ไม่มี */
  calAnim?: TvCalAnim;
  /** ปฏิทิน: แบบ (ว่าง = ตารางทั้งเดือน) · วินาทีต่อวันตอนวน (ว่าง = 3) · near = วนเฉพาะวันนี้+7 วัน+วันที่เลยกำหนด · calHold false = ไม่หยุดตอนประกาศด่วน */
  calLook?: TvCalLook;
  calSpeed?: 3 | 5 | 8;
  calNear?: boolean;
  calHold?: boolean;
  /** แถว (กล่องรายการ + ปฏิทินแบบรายการ): หน้าตาแต่ละช่อง (lib/tv-rows) */
  rowFmt?: TvRowFmt;
  /** แอนิเมชันรายการ: กล่องรายการ ว่าง = แบบเดิม (เลื่อนวนตามหน้าตาจอ) · ปฏิทินแบบรายการ ว่าง = กระดานพลิก */
  listAnim?: TvListAnim;
  /** กระดานพลิก: แบบพลิก · พลิกทุกกี่วิ · ชุดละกี่แถว (ว่าง = เท่าที่พอดีกล่อง) · ธีมกระดานดำตัวเหลือง */
  flipStyle?: TvFlipStyle;
  flipSec?: number;
  flipRows?: number;
  flipBoard?: boolean;
  /** ปฏิทิน: ขนาดรูป / ตัวเลขจำนวน (% · ว่าง = 100 / 70) */
  calImg?: number;
  calQty?: number;
  /** แอนิเมชันของกล่องนี้ (ว่าง = ตามจอ) */
  anim?: TvAnimMode;
  /** ยอดวันนี้เทียบเป้า: นับอะไร + เป้า (goalSources = หลายยอดรวมกัน · ว่าง = goalSource ตัวเดียวแบบเดิม) */
  goalSource?: TvGoalSource;
  goalTarget?: number;
  goalSources?: TvGoalSource[];
  /** นับเป็นชิ้น (qty) หรือใบ (docs) · ว่าง = ตามชนิดยอด (เปิดใบสั่งผลิต = ใบ · อื่น ๆ = ชิ้น) */
  goalUnit?: "qty" | "docs";
  /** เป้าแยกวัน อา–ส (index 0 = อาทิตย์ · 0 = วันหยุด) · ว่าง = ใช้ goalTarget ทุกวัน */
  goalByDow?: number[];
  /** ช่วงเวลาทำงาน (HH:MM) — ใช้วาดเส้น "ควรถึงตอนนี้" และเทียบช้ากว่าแผน (ยอดยังนับทั้งวันตั้งแต่เที่ยงคืน) */
  goalFrom?: string;
  goalTo?: string;
  goalStyle?: TvGoalStyle;
  /** false = ไม่โชว์เส้น "ควรถึงตอนนี้" · goalCelebrate false = ถึงเป้าไม่เด้งฉลอง */
  goalPace?: boolean;
  goalCelebrate?: boolean;
  /** ช้ากว่าแผนเกินกี่ % ของเป้า → กล่องสีแดง (null = ไม่เตือน) */
  goalBehindPct?: number | null;
  /** กล่องเป้า: นับโพสต์/งานวันนี้ · เป้าตามแผน · คำให้กำลังใจ · วันติด · ตัวกรอง/แยก · สี (lib/tv-goal) · ว่าง = แบบเดิม */
  gx?: TvGoalX;
  /** ตาราง: ช่องที่โชว์ (เรียงตามลำดับ) · กรองหลายสถานะ/แบรนด์ (ใช้กับตัวเลข/กราฟด้วย) · วิธีเรียง */
  cols?: TvRowField[];
  statuses?: string[];
  brands?: string[];
  sort?: TvRowSort;
  /** ขนาดตัวอักษรของกล่องนี้ */
  font?: TvFontScale;
  /** ขนาดตัวเลขใหญ่แยกจากตัวหนังสือ (ตัวเลข KPI · นับถอยหลัง) · ว่าง = ตาม font */
  numFont?: TvFontScale;
  /** สีพื้นหลัง / สีตัวหนังสือ แบบเลือกเอง (#rrggbb) · ว่าง = ตามธีมจอ */
  bg?: string;
  fg?: string;
  /** ความโค้งมุม · เส้นขอบ · ชิดซ้าย/กลาง/ขวา · ซ่อนหัวกล่อง · ไอคอนหน้าชื่อ (i:ชื่อ) */
  radius?: TvRadius;
  edge?: TvEdge;
  align?: TvAlign;
  hideTitle?: boolean;
  icon?: string;
  /** อยู่หน้าที่เท่าไรของจอแผนก (0 = หน้า 1 · ว่าง = หน้า 1 — layout เก่าทุกอันเป็นหน้า 1) */
  pg?: number;
  /** กล่องนาฬิกา: แบบ · รูปแบบเวลา · วันที่ · ข้อความ · ประเทศ · สี · นาฬิกาทราย · นาฬิกาหรู (lib/tv-clock) · ว่าง = นาฬิกาแบบเดิม */
  clk?: TvClock;
  /** กล่องนับถอยหลัง: "hourglass" = วาดนาฬิกาทราย · ว่าง = ตัวเลขแบบเดิม */
  cdLook?: "hourglass";
  /** แท็บ "ส่งต่อ" — โน้ตถึงคนทำระบบ (ข้อมูลมาจากไหน · ดีไซน์ที่อยากได้) · ทีวีไม่ใช้ (lib/tv-handoff stripHandoff) */
  ho?: TvHandoff;
};
export type TvRadius = "none" | "sm" | "md" | "lg";
export type TvEdge = "none" | "thin" | "thick";
export type TvAlign = "left" | "center" | "right";
export const TV_RADIUS_PX: Record<TvRadius, number> = { none: 0, sm: 12, md: 24, lg: 48 };
export const TV_RADIUS_LABEL: Record<TvRadius, string> = { none: "เหลี่ยม", sm: "โค้งน้อย", md: "โค้งกลาง", lg: "โค้งมาก" };
export const TV_EDGE_PX: Record<TvEdge, number> = { none: 0, thin: 2, thick: 6 };
export const TV_EDGE_LABEL: Record<TvEdge, string> = { none: "ไม่มีเส้น", thin: "เส้นบาง", thick: "เส้นหนา" };
export const TV_ALIGN_LABEL: Record<TvAlign, string> = { left: "ชิดซ้าย", center: "กลาง", right: "ชิดขวา" };
export const TV_BOX_ICONS: [string, string][] = [["i:clock", "นาฬิกา"], ["i:target", "เป้า"], ["i:alert-triangle", "เตือน"], ["i:circle-check", "เสร็จ"], ["i:truck", "ส่งของ"], ["i:package", "พัสดุ"], ["i:star", "ดาว"], ["i:flame", "ด่วน"]];
export const cleanHex = (v: unknown): string | undefined => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v.toLowerCase() : undefined);
/** การเปลี่ยนเข้าหน้านี้ (ทีวีขยับด้วย transform/opacity เท่านั้น) */
export type TvPageTransition = "slide" | "fade" | "none";
export const TV_PAGE_TRANSITION_LABEL: Record<TvPageTransition, string> = { slide: "เลื่อน", fade: "จางหาย", none: "ไม่มี" };
/** 1 หน้าของจอแผนก — ชื่อ · โชว์นานกี่วินาที (10–600) · การเปลี่ยนเข้าหน้านี้ */
export type TvPage = { name: string; seconds: number; transition: TvPageTransition };
export const TV_PAGE_MIN_SEC = 10;
export const TV_PAGE_MAX_SEC = 600;
export const TV_MAX_PAGES = 10;
export const TV_MAX_WIDGETS = 120;
/** pages ว่าง = จอหน้าเดียวแบบเดิม (ใช้วินาทีของรายการวน) · rotate false = ทีวีค้างหน้า 1 (เก็บหน้าอื่นไว้ ไม่ลบ) */
export type TvLayout = {
  widgets: TvWidget[]; pages?: TvPage[]; rotate?: boolean;
  /** หัวจอเฉพาะจอนี้ (เจ้าของเลือก 2026-12-15) — ไม่มี = ใช้ค่ากลาง TvSettings.head (layout เก่าเหมือนเดิม) · ดู headForLayout */
  head?: TvHead;
};
export type TvCalMode = "week" | "month";

export type WidgetDef = { label: string; icon: string; min: [number, number]; max: [number, number]; def: [number, number]; data: boolean };
export const WIDGET_DEFS: Record<TvWidgetType, WidgetDef> = {
  kpi:       { label: "ตัวเลข (KPI)",       icon: "i:numbers",       min: [2, 2], max: [6, 4],   def: [3, 3], data: true },
  chart:     { label: "กราฟ",              icon: "i:chart-bar",     min: [3, 3], max: [10, 9],  def: [4, 4], data: true },
  list:      { label: "ตาราง / รายการ",     icon: "i:table",         min: [4, 3], max: [16, 9],  def: [6, 5], data: true },
  calendar:  { label: "ปฏิทินกำหนดส่ง",     icon: "i:calendar",      min: [6, 3], max: [16, 9],  def: [8, 4], data: true },
  ready:     { label: "พร้อม / ไม่พร้อม",    icon: "i:circle-check",    min: [4, 3], max: [16, 9],  def: [6, 5], data: true },
  clock:     { label: "นาฬิกา",             icon: "i:clock",         min: [2, 1], max: [8, 6],   def: [3, 2], data: false },
  text:      { label: "ข้อความ",            icon: "i:note",          min: [2, 1], max: [16, 4],  def: [4, 2], data: false },
  countdown: { label: "นับถอยหลัง",         icon: "i:hourglass",     min: [2, 2], max: [8, 6],   def: [3, 2], data: false },
  photos:    { label: "แถบรูป",             icon: "i:photo",         min: [3, 2], max: [16, 9],  def: [6, 3], data: false },
  board:     { label: "งานในมือแต่ละคน",    icon: "i:users",         min: [3, 3], max: [10, 9],  def: [5, 5], data: true },
  timeline:  { label: "ไทม์ไลน์งานตามกำหนดส่ง", icon: "i:timeline",     min: [6, 2], max: [16, 6],  def: [10, 3], data: true },
  qr:        { label: "QR ไปหน้าสถานะแผนก",   icon: "i:qrcode",        min: [2, 2], max: [5, 5],   def: [3, 3], data: false },
  goal:      { label: "ยอดวันนี้เทียบเป้า",   icon: "i:target",        min: [3, 2], max: [16, 9],  def: [6, 2], data: false },
};
export const WIDGET_TYPES = Object.keys(WIDGET_DEFS) as TvWidgetType[];
export const METRIC_LABEL: Record<TvMetric, string> = {
  open: "งานที่ยังเปิด", overdue: "เลยกำหนด", dueToday: "ครบวันนี้", noDue: "ไม่มีกำหนด", status: "นับสถานะ…",
};
export const COLOR_LABEL: Record<TvColor, string> = { blue: "น้ำเงิน", green: "เขียว", amber: "ส้ม", purple: "ม่วง", slate: "เทา" };

const clampN = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : undefined);
/** รายการข้อความไม่ซ้ำ (ว่าง = undefined) */
const listOf = (v: unknown, ok: (x: string) => boolean, max: number): string[] | undefined => {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((x): x is string => typeof x === "string" && x !== "" && ok(x)))].slice(0, max);
  return out.length ? out : undefined;
};
const hhmm = (v: unknown) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : undefined);

/** ทำให้ขนาดอยู่ในช่วงที่ widget ชนิดนั้นยอม + ไม่ล้นจอ */
export function clampWidget(w: TvWidget): TvWidget {
  const d = WIDGET_DEFS[w.type];
  const ww = clampN(w.w, d.min[0], Math.min(d.max[0], TV_COLS), d.def[0]);
  const hh = clampN(w.h, d.min[1], Math.min(d.max[1], TV_ROWS), d.def[1]);
  return { ...w, w: ww, h: hh, x: clampN(w.x, 0, TV_COLS - ww, 0), y: clampN(w.y, 0, TV_ROWS - hh, 0) };
}

/** อ่าน layout จาก DB/คำขอ แบบปลอดภัย (ช่องแปลก ๆ ตัดทิ้ง) */
export function cleanLayout(v: unknown): TvLayout {
  const arr = (v && typeof v === "object" && Array.isArray((v as TvLayout).widgets)) ? (v as TvLayout).widgets : [];
  const pages = cleanPages(v && typeof v === "object" ? (v as TvLayout).pages : undefined);
  const out: TvWidget[] = [];
  const seen = new Set<string>();
  for (const raw of arr.slice(0, TV_MAX_WIDGETS)) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const type = o.type as TvWidgetType;
    if (!WIDGET_DEFS[type]) continue;
    let id = str(o.id, 40) || newWidgetId();
    if (seen.has(id)) id = newWidgetId();
    seen.add(id);
    const w: TvWidget = {
      id, type,
      x: Number(o.x) || 0, y: Number(o.y) || 0, w: Number(o.w) || WIDGET_DEFS[type].def[0], h: Number(o.h) || WIDGET_DEFS[type].def[1],
      title: str(o.title, 80),
      card: str(o.card, 200) ?? null,
      metric: (o.metric && METRIC_LABEL[o.metric as TvMetric]) ? (o.metric as TvMetric) : undefined,
      status: str(o.status, 80) ?? null,
      chart: o.chart === "pie" ? "pie" : o.chart === "bar" ? "bar" : undefined,
      limit: o.limit == null ? undefined : clampN(o.limit, 1, 30, 8),
      overdueOnly: o.overdueOnly === true || undefined,
      brand: str(o.brand, 80) ?? null,
      alertOver: o.alertOver == null || o.alertOver === "" ? null : clampN(o.alertOver, 0, 100000, 0),
      color: (o.color && COLOR_LABEL[o.color as TvColor]) ? (o.color as TvColor) : undefined,
      text: str(o.text, 500),
      target: str(o.target, 30) ?? null,
      images: Array.isArray(o.images) ? o.images.filter((x): x is string => typeof x === "string" && /^(https:\/\/|\/)/.test(x)).slice(0, 12).map((x) => x.slice(0, 600)) : undefined,
      days: o.days == null ? undefined : clampN(o.days, 3, 21, 14),
      calMode: o.calMode === "week" ? "week" : o.calMode === "month" ? "month" : undefined,
      calDate: o.calDate === "worker" ? "worker" : o.calDate === "customer" ? "customer" : undefined,
      showCode: o.showCode === true || undefined,
      showName: o.showName === true || undefined,
      calAnim: TV_CAL_ANIMS.some(([k]) => k === o.calAnim) ? (o.calAnim as TvCalAnim) : undefined,
      calLook: TV_CAL_LOOKS.some(([k]) => k === o.calLook) ? (o.calLook as TvCalLook) : undefined,
      calSpeed: o.calSpeed === 5 || o.calSpeed === 8 || o.calSpeed === 3 ? o.calSpeed : undefined,
      calNear: o.calNear === true || undefined,
      calHold: o.calHold === false ? false : undefined,
      rowFmt: cleanRowFmt(o.rowFmt),
      listAnim: TV_LIST_ANIMS.some(([k]) => k === o.listAnim) ? (o.listAnim as TvListAnim) : undefined,
      flipStyle: TV_FLIP_STYLES.some(([k]) => k === o.flipStyle) ? (o.flipStyle as TvFlipStyle) : undefined,
      flipSec: o.flipSec == null || o.flipSec === "" ? undefined : clampN(o.flipSec, 3, 60, 8),
      flipRows: o.flipRows == null || o.flipRows === "" ? undefined : clampN(o.flipRows, 1, 20, 6),
      flipBoard: o.flipBoard === true || undefined,
      calImg: o.calImg == null || o.calImg === "" ? undefined : clampN(o.calImg, 50, 150, 100),
      calQty: o.calQty == null || o.calQty === "" ? undefined : clampN(o.calQty, 40, 150, 70),
      anim: animOf(o.anim),
      goalSource: o.goalSource && TV_GOAL_SOURCES[o.goalSource as TvGoalSource] ? (o.goalSource as TvGoalSource) : undefined,
      goalTarget: o.goalTarget == null || o.goalTarget === "" ? undefined : clampN(o.goalTarget, 1, 1000000, 100),
      goalSources: listOf(o.goalSources, (x) => !!TV_GOAL_SOURCES[x as TvGoalSource], 4) as TvGoalSource[] | undefined,
      goalUnit: o.goalUnit === "qty" || o.goalUnit === "docs" ? o.goalUnit : undefined,
      goalByDow: Array.isArray(o.goalByDow) && o.goalByDow.length === 7 ? o.goalByDow.map((n) => clampN(n, 0, 1000000, 0)) : undefined,
      goalFrom: hhmm(o.goalFrom),
      goalTo: hhmm(o.goalTo),
      goalStyle: (typeof o.goalStyle === "string" && o.goalStyle in TV_GOAL_STYLE_LABEL) || isGoalLook(o.goalStyle) ? (o.goalStyle as TvGoalStyle) : undefined,
      goalPace: o.goalPace === false ? false : undefined,
      goalCelebrate: o.goalCelebrate === false ? false : undefined,
      goalBehindPct: o.goalBehindPct == null || o.goalBehindPct === "" ? undefined : clampN(o.goalBehindPct, 1, 100, 20),
      cols: listOf(o.cols, (x) => TV_ROW_FIELDS.some(([k]) => k === x), 11) as TvRowField[] | undefined,
      statuses: listOf(o.statuses, (x) => x.length <= 80, 20),
      brands: listOf(o.brands, (x) => x.length <= 80, 20),
      sort: o.sort && TV_ROW_SORT_LABEL[o.sort as TvRowSort] ? (o.sort as TvRowSort) : undefined,
      font: o.font && TV_FONT_SCALE[o.font as TvFontScale] ? (o.font as TvFontScale) : undefined,
      numFont: o.numFont && TV_FONT_SCALE[o.numFont as TvFontScale] ? (o.numFont as TvFontScale) : undefined,
      bg: cleanHex(o.bg), fg: cleanHex(o.fg),
      radius: typeof o.radius === "string" && o.radius in TV_RADIUS_PX ? (o.radius as TvRadius) : undefined,
      edge: typeof o.edge === "string" && o.edge in TV_EDGE_PX ? (o.edge as TvEdge) : undefined,
      align: typeof o.align === "string" && o.align in TV_ALIGN_LABEL ? (o.align as TvAlign) : undefined,
      hideTitle: o.hideTitle === true ? true : undefined,
      icon: typeof o.icon === "string" && /^i:[a-z0-9-]{1,40}$/.test(o.icon) ? o.icon : undefined,
      ho: cleanHandoff(o.ho),
      clk: type === "clock" ? cleanClock(o.clk) : undefined,
      cdLook: type === "countdown" && o.cdLook === "hourglass" ? "hourglass" : undefined,
      gx: type === "goal" ? cleanGoalX(o.gx) : undefined,
    };
    const pg = pages.length > 1 ? clampN(o.pg, 0, pages.length - 1, 0) : 0;
    if (pg > 0) w.pg = pg;
    out.push(clampWidget(w));
  }
  const rawHead = v && typeof v === "object" ? (v as { head?: unknown }).head : undefined;
  return withPages({ rotate: (v as TvLayout | null)?.rotate, head: rawHead && typeof rawHead === "object" ? cleanHead(rawHead) : undefined }, pages, out);
}

/** อ่านรายการหน้า (ช่องแปลก ๆ ตัดทิ้ง · ไม่มี = []) */
export function cleanPages(v: unknown): TvPage[] {
  if (!Array.isArray(v)) return [];
  return v.slice(0, TV_MAX_PAGES).filter((p) => p && typeof p === "object").map((raw, i) => {
    const o = raw as Record<string, unknown>;
    const t = o.transition;
    return {
      name: str(o.name, 40) || `หน้า ${i + 1}`,
      seconds: clampN(o.seconds, TV_PAGE_MIN_SEC, TV_PAGE_MAX_SEC, 15),
      transition: t === "fade" || t === "none" || t === "slide" ? t : "slide",
    };
  });
}

// ── หลายหน้าต่อจอแผนก (รอบ 1 · 2026-12-08) ──
// layout เก่า (ไม่มี pages) = จอหน้าเดียว ใช้วินาทีของรายการวนเหมือนเดิม · มีหลายหน้า = ทีวีเลื่อนหน้าเองตามวินาทีของแต่ละหน้า แล้วค่อยไปแผนกถัดไป

export const DEFAULT_TV_PAGE: TvPage = { name: "หน้า 1", seconds: 15, transition: "slide" };
/** หน้าทั้งหมดของจอ (layout เก่า = หน้าเดียว "หน้า 1") */
export const layoutPages = (l: Pick<TvLayout, "pages"> | null | undefined): TvPage[] => (l?.pages?.length ? l.pages : [DEFAULT_TV_PAGE]);
export const pageOf = (w: Pick<TvWidget, "pg">): number => w.pg ?? 0;
/** กล่องของหน้านั้น */
export const pageWidgets = (l: Pick<TvLayout, "widgets">, pg: number): TvWidget[] => l.widgets.filter((w) => pageOf(w) === pg);
/** จำนวนหน้าที่ทีวีวนจริง (ปิดวน = 1) */
export const tvPageCount = (l: Pick<TvLayout, "pages" | "rotate"> | null | undefined): number => (l?.rotate === false ? 1 : layoutPages(l).length);
/** เวลาโชว์จอแผนกนี้ทั้งรอบ: หลายหน้า = รวมวินาทีทุกหน้า · หน้าเดียว = วินาทีในรายการวน (แบบเดิม) */
export function deptCycleSeconds(l: Pick<TvLayout, "pages" | "rotate"> | null | undefined, playlistSeconds: number): number {
  if (tvPageCount(l) < 2) return playlistSeconds;
  return layoutPages(l).reduce((a, p) => a + p.seconds, 0);
}
/** วินาทีที่หน้านี้โชว์บนทีวี (หน้าเดียว = วินาทีในรายการวน) */
export function pageSeconds(l: Pick<TvLayout, "pages" | "rotate"> | null | undefined, pg: number, playlistSeconds: number): number {
  if (tvPageCount(l) < 2) return playlistSeconds;
  const ps = layoutPages(l);
  return ps[Math.min(Math.max(0, pg), ps.length - 1)].seconds;
}
/** ถัดไปของตัวเล่น: หน้าถัดไปในแผนกเดิม หรือ ไปแผนกถัดไป (เริ่มหน้า 1) */
export function nextSlide(pg: number, pageCount: number, deptIdx: number, deptCount: number): { pg: number; dept: number; newDept: boolean } {
  if (pg + 1 < pageCount) return { pg: pg + 1, dept: deptIdx, newDept: false };
  if (deptCount < 2) return { pg: 0, dept: deptIdx, newDept: false };
  return { pg: 0, dept: (deptIdx + 1) % deptCount, newDept: true };
}

function withPages(l: Pick<TvLayout, "rotate" | "head">, pages: TvPage[], widgets: TvWidget[]): TvLayout {
  const res: TvLayout = { widgets };
  if (pages.length) res.pages = pages;
  if (pages.length > 1 && l.rotate === false) res.rotate = false;
  if (l.head) res.head = l.head;
  return res;
}
const setPg = (w: TvWidget, pg: number): TvWidget => { const c = { ...w }; if (pg > 0) c.pg = pg; else delete c.pg; return c; };

/** เพิ่มหน้าว่างต่อท้าย (layout เก่าที่ยังไม่มี pages → ได้ "หน้า 1" + หน้าใหม่) · ครบ TV_MAX_PAGES = null */
export function addPage(l: TvLayout, name?: string): TvLayout | null {
  const ps = layoutPages(l);
  if (ps.length >= TV_MAX_PAGES) return null;
  return withPages(l, [...ps, { name: name || `หน้า ${ps.length + 1}`, seconds: 15, transition: ps[ps.length - 1].transition }], l.widgets);
}
/** ทำสำเนาหน้า (ค่าหน้า + กล่องทุกใบ id ใหม่) แทรกต่อจากหน้านั้น · เกินจำนวนกล่อง/หน้า = null */
export function duplicatePage(l: TvLayout, pg: number): TvLayout | null {
  const ps = layoutPages(l);
  if (ps.length >= TV_MAX_PAGES || !ps[pg]) return null;
  const src = pageWidgets(l, pg);
  if (l.widgets.length + src.length > TV_MAX_WIDGETS) return null;
  const at = pg + 1;
  const shifted = l.widgets.map((w) => (pageOf(w) >= at ? setPg(w, pageOf(w) + 1) : w));
  const copies = src.map((w) => setPg({ ...w, id: newWidgetId() }, at));
  const pages = [...ps.slice(0, at), { ...ps[pg], name: `${ps[pg].name} (สำเนา)`.slice(0, 40) }, ...ps.slice(at)];
  return withPages(l, pages, [...shifted, ...copies]);
}
/** ลบหน้า (กล่องในหน้านั้นหายด้วย · หน้าหลังเลื่อนขึ้น) · เหลือหน้าเดียว = ลบไม่ได้ (null) */
export function removePage(l: TvLayout, pg: number): TvLayout | null {
  const ps = layoutPages(l);
  if (ps.length < 2 || !ps[pg]) return null;
  const widgets = l.widgets.filter((w) => pageOf(w) !== pg).map((w) => (pageOf(w) > pg ? setPg(w, pageOf(w) - 1) : w));
  return withPages(l, ps.filter((_, i) => i !== pg), widgets);
}
/** แก้ค่าหน้า (ชื่อ · วินาที · การเปลี่ยนหน้า) — ค่าถูกตรวจด้วย cleanPages */
export function patchPage(l: TvLayout, pg: number, patch: Partial<TvPage>): TvLayout {
  const ps = layoutPages(l);
  if (!ps[pg]) return l;
  return withPages(l, cleanPages(ps.map((p, i) => (i === pg ? { ...p, ...patch } : p))), l.widgets);
}
/** สลับลำดับหน้า (from → to) กล่องย้ายตามหน้า */
export function movePage(l: TvLayout, from: number, to: number): TvLayout {
  const ps = layoutPages(l);
  if (!ps[from] || !ps[to] || from === to) return l;
  const order = ps.map((_, i) => i);
  order.splice(to, 0, order.splice(from, 1)[0]);
  const newIdx = new Map(order.map((old, i) => [old, i] as const));
  return withPages(l, order.map((i) => ps[i]), l.widgets.map((w) => setPg(w, newIdx.get(pageOf(w)) ?? 0)));
}
/** ย้ายกล่องไปหน้าอื่น (ตำแหน่งเดิมถ้าว่าง ไม่งั้นที่ว่างแรก) · ไม่มีที่ = null */
export function moveWidgetToPage(l: TvLayout, id: string, pg: number): TvLayout | null {
  const w = l.widgets.find((x) => x.id === id);
  const ps = layoutPages(l);
  if (!w || !ps[pg]) return null;
  if (pageOf(w) === pg) return l;
  const free = !pageWidgets(l, pg).some((o) => overlaps(o, w));
  const spot = free ? { x: w.x, y: w.y } : findSpot(l, w.w, w.h, w.id, pg);
  if (!spot) return null;
  return withPages(l, ps, l.widgets.map((x) => (x.id === id ? setPg({ ...x, ...spot }, pg) : x)));
}
/** เปิด/ปิดวนหน้าบนทีวี (ปิด = ค้างหน้า 1 · หน้าอื่นยังเก็บไว้) */
export const setRotate = (l: TvLayout, on: boolean): TvLayout => withPages({ rotate: on ? undefined : false, head: l.head }, l.pages ?? [], l.widgets);
/** ตั้ง/ล้าง หัวจอเฉพาะจอนี้ (null = กลับไปใช้ค่ากลาง) — ไม่แตะกล่อง/หน้า */
export const setLayoutHead = (l: TvLayout, head: TvHead | null): TvLayout => withPages({ rotate: l.rotate, head: head ? cleanHead(head) : undefined }, l.pages ?? [], l.widgets);

export function newWidgetId(): string {
  return `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const overlaps = (a: Pick<TvWidget, "x" | "y" | "w" | "h">, b: Pick<TvWidget, "x" | "y" | "w" | "h">) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export type LayoutProblem = { id: string; kind: "overlap" | "outside" | "small"; msg: string; blocking: boolean };

/** ทับกัน / ล้นจอ (บันทึกไม่ได้) · ตัวหนังสือเล็กเกินอ่านจากไกล (เตือนอย่างเดียว) */
export function layoutProblems(layout: TvLayout): LayoutProblem[] {
  const out: LayoutProblem[] = [];
  const ws = layout.widgets;
  const ps = layoutPages(layout);
  ws.forEach((w, i) => {
    const name = (ps.length > 1 ? `${ps[pageOf(w)]?.name ?? ""} › ` : "") + (w.title || WIDGET_DEFS[w.type].label);
    if (w.x < 0 || w.y < 0 || w.x + w.w > TV_COLS || w.y + w.h > TV_ROWS) out.push({ id: w.id, kind: "outside", msg: `"${name}" ล้นขอบจอ`, blocking: true });
    for (let j = i + 1; j < ws.length; j++) {
      if (pageOf(w) === pageOf(ws[j]) && overlaps(w, ws[j])) out.push({ id: w.id, kind: "overlap", msg: `"${name}" ทับกับ "${ws[j].title || WIDGET_DEFS[ws[j].type].label}"`, blocking: true });
    }
    const rowsFit = rowsThatFit(w);
    if ((w.type === "list" || w.type === "ready") && (w.limit ?? 8) > rowsFit)
      out.push({ id: w.id, kind: "small", msg: `"${name}" ใส่ ${w.limit ?? 8} แถว แต่กล่องสูงพออ่านได้แค่ ${rowsFit} แถว — ตัวหนังสือจะเล็กหรือถูกตัด`, blocking: false });
    if (w.type === "calendar" && w.calLook !== "list") {
      const f = calendarFit(w, (w.calMode ?? "month") === "week" ? 1 : 5);
      if (f.size < 56) out.push({ id: w.id, kind: "small", msg: `"${name}" รูปสินค้าในปฏิทินเล็กเกินอ่านจากไกล — ขยายกล่อง${(w.calMode ?? "month") === "month" ? ` หรือเปลี่ยนเป็น "สัปดาห์เดียว"` : ""}`, blocking: false });
      else if ((w.showCode || w.showName) && !f.text) out.push({ id: w.id, kind: "small", msg: `"${name}" กล่องเล็กเกินโชว์รหัส/ชื่อใต้รูป — ซ่อนให้อัตโนมัติ (ขยายกล่องถ้าอยากเห็น)`, blocking: false });
    }
    if (w.type === "text" && (w.text ?? "").length > w.w * w.h * 6)
      out.push({ id: w.id, kind: "small", msg: `"${name}" ข้อความยาวเกินกล่อง อ่านจากไกลไม่ได้`, blocking: false });
  });
  return out;
}

/** แถวรายการที่ใส่ได้พอดีกล่อง (ไม่ให้แถวล่างโดนตัดครึ่ง · พบ 2026-12-06)
 *  จอ 1080p: 1 ช่องสูง (1080-84-14)/9 ≈ 109px ลบช่องไฟ 14 · หัวกล่อง+ขอบ ≈ 80px
 *  รายการ: แถวสูง 50 + ช่องไฟ 6 · พร้อมผลิต: หัวคอลัมน์ 40 + แถว 2 บรรทัด ≈ 77 */
export const TV_CELL_PX = (1080 - 84 - 14) / 9;
export function rowsThatFit(w: Pick<TvWidget, "type" | "h" | "w">): number {
  const box = w.h * TV_CELL_PX - 14 - 80;
  const n = w.type === "ready" ? Math.floor((box - 40 + 6) / 77) : Math.floor((box + 6) / 56);
  return Math.max(1, n);
}

/** หาที่ว่างแรก (ซ้ายบน → ขวาล่าง) ให้กล่องขนาด w×h ในหน้า pg (ว่าง = หน้า 1) · ไม่มีที่ = null */
export function findSpot(layout: TvLayout, w: number, h: number, ignoreId?: string, pg = 0): { x: number; y: number } | null {
  for (let y = 0; y + h <= TV_ROWS; y++) for (let x = 0; x + w <= TV_COLS; x++) {
    const box = { x, y, w, h };
    if (!layout.widgets.some((o) => o.id !== ignoreId && pageOf(o) === pg && overlaps(o, box))) return { x, y };
  }
  return null;
}

// ── ปฏิทิน (ทั้งเดือน / สัปดาห์ · เริ่มวันจันทร์ · เวลาไทย) ──

/** 1 ช่องวันในปฏิทิน · dow 0 = จันทร์ … 6 = อาทิตย์ */
export type TvCalDay = { ymd: string; day: number; month: number; year: number; dow: number; inMonth: boolean; isToday: boolean; isPast: boolean };
const BKK_MS = 7 * 3600_000;

/** วันในปฏิทินตามเวลาไทย (UTC+7 · คำนวณด้วย Date.UTC ทั้งหมด — กันวันเพี้ยนตามเขตเวลาเครื่อง)
 *  month = จันทร์ของสัปดาห์ที่มีวันที่ 1 → อาทิตย์ของสัปดาห์ที่มีวันสิ้นเดือน (4-6 แถว × 7) · ช่องนอกเดือน inMonth=false
 *  week = จันทร์ → อาทิตย์ ของสัปดาห์นี้ (inMonth=true ทั้งหมด) */
export function calendarDays(now: Date, mode: TvCalMode = "month"): TvCalDay[] {
  const t = new Date(now.getTime() + BKK_MS);
  const y = t.getUTCFullYear(), m = t.getUTCMonth(), d = t.getUTCDate();
  const todayUtc = Date.UTC(y, m, d);
  let start: number, count: number;
  if (mode === "week") {
    const dow = (new Date(todayUtc).getUTCDay() + 6) % 7;
    start = Date.UTC(y, m, d - dow); count = 7;
  } else {
    const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
    const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    start = Date.UTC(y, m, 1 - lead); count = Math.ceil((lead + dim) / 7) * 7;
  }
  const out: TvCalDay[] = [];
  for (let i = 0; i < count; i++) {
    const x = new Date(start + i * 86400_000);
    const ms = x.getTime();
    out.push({
      ymd: x.toISOString().slice(0, 10), day: x.getUTCDate(), month: x.getUTCMonth(), year: x.getUTCFullYear(), dow: i % 7,
      inMonth: mode === "week" || x.getUTCMonth() === m, isToday: ms === todayUtc, isPast: ms < todayUtc,
    });
  }
  return out;
}

/** ช่วงวันที่ปฏิทินโชว์ (YYYY-MM-DD) — เซิร์ฟเวอร์ใช้เลือกแถวที่ต้องส่งให้ทีวี */
export function calendarRange(now: Date, mode: TvCalMode = "month"): { from: string; to: string } {
  const ds = calendarDays(now, mode);
  return { from: ds[0].ymd, to: ds[ds.length - 1].ymd };
}

/** งานในมือแต่ละคน: เรียงคนที่มีงานเปิดมากสุดก่อน · overdue = เลยกำหนดกี่งาน (ไม่ระบุคน = "ยังไม่ระบุ") */
export function ownerBoard(rows: StatusRow[], limit = 8): { owner: string; total: number; overdue: number }[] {
  const m = new Map<string, { owner: string; total: number; overdue: number }>();
  for (const r of rows) {
    const k = (r.owner || "").trim() || "ยังไม่ระบุ";
    const e = m.get(k) ?? { owner: k, total: 0, overdue: 0 };
    e.total += 1;
    if ((r.daysOverdue ?? -1) > 0) e.overdue += 1;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || b.overdue - a.overdue || a.owner.localeCompare(b.owner, "th")).slice(0, Math.max(1, limit));
}

/** ไทม์ไลน์ตามกำหนดส่ง: เลยกำหนด · วันนี้ · พรุ่งนี้ · 2–7 วัน · หลังจากนั้น (งานไม่มีกำหนดไม่นับ) */
export const TIMELINE_BUCKETS: { key: string; label: string; red?: boolean }[] = [
  { key: "late", label: "เลยกำหนด", red: true }, { key: "today", label: "วันนี้" }, { key: "tomorrow", label: "พรุ่งนี้" }, { key: "week", label: "2–7 วัน" }, { key: "later", label: "หลังจากนั้น" },
];
export function dueTimeline(rows: StatusRow[], perBucket = 3): { key: string; label: string; red?: boolean; n: number; items: StatusRow[] }[] {
  const out = TIMELINE_BUCKETS.map((b) => ({ ...b, n: 0, items: [] as StatusRow[] }));
  for (const r of rows) {
    const d = r.daysOverdue;
    if (d == null) continue;
    const i = d > 0 ? 0 : d === 0 ? 1 : d === -1 ? 2 : d >= -7 ? 3 : 4;
    out[i].n += 1;
    if (out[i].items.length < perBucket) out[i].items.push(r);
  }
  return out;
}

/** จัดงานลงวัน (ตาม due) · งานที่ครบก่อนช่องแรก = before (โชว์แถบเลยกำหนด) */
/** แถวที่มีวันได้ 2 แบบ (calKind) → เหลือแบบที่กล่องเลือก · ข้อมูลที่ไม่มี calKind = ใช้ทุกแถว */
export function rowsForCalDate(rows: StatusRow[], w: Pick<TvWidget, "calDate">): StatusRow[] {
  if (!rows.some((r) => r.calKind)) return rows;
  const want = w.calDate ?? "customer";
  return rows.filter((r) => !r.calKind || r.calKind === want);
}
/** ป้ายสีกรอบปฏิทิน (calMark) — สีเดียวกับปฏิทินหน้า QC */
export const TV_CAL_MARK: Record<"qc" | "worker" | "late", { hex: string; th: string }> = {
  qc: { hex: "#14b8a6", th: "อยู่ QC แล้ว" },
  worker: { hex: "#f59e0b", th: "ยังอยู่ที่ช่าง" },
  late: { hex: "#ef4444", th: "เลยนัด" },
};

export function bucketByDue(rows: StatusRow[], days: TvCalDay[]): { byDay: Map<string, StatusRow[]>; before: StatusRow[] } {
  const byDay = new Map<string, StatusRow[]>();
  for (const d of days) byDay.set(d.ymd, []);
  const before: StatusRow[] = [];
  const first = days[0]?.ymd ?? "";
  for (const r of rows) {
    const due = r.due ? r.due.slice(0, 10) : null;
    if (!due) continue;
    const list = byDay.get(due);
    if (list) list.push(r);
    else if (due < first) before.push(r);
  }
  return { byDay, before };
}

/** ขนาดรูปในช่องวัน — หาจำนวนรูปมากสุด (≤ maxN) ที่รูปยังใหญ่ ≥ minThumb แล้วเลือกที่รูปใหญ่สุด
 *  textH = ความสูงตัวหนังสือใต้รูป (รหัส/ชื่อ) ต่อ 1 รูป */
export function calItemFit(cellW: number, cellH: number, maxN: number, textH = 0, minThumb = 44): { n: number; cols: number; size: number } {
  let best = { n: 1, cols: 1, size: Math.max(16, Math.floor(Math.min(cellW - 6, cellH - textH - 6))) };
  for (let n = 1; n <= maxN; n++) for (let cols = 1; cols <= n; cols++) {
    const rws = Math.ceil(n / cols);
    const size = Math.floor(Math.min(cellW / cols - 6, cellH / rws - textH - 6));
    if (size < minThumb) continue;
    if (n > best.n || (n === best.n && size > best.size)) best = { n, cols, size };
  }
  return best;
}

/** ขนาดช่องวัน + รูปในกล่องปฏิทินบนเวที 1920×1080 (ตัวเดียวกับที่จอทีวีวาด · ใช้เตือนในหน้าจัดจอด้วย)
 *  กล่อง = w×(1906/16) − 14 · ขอบใน 24/18 · หัวกล่อง 36 · แถบเดือน 44 · หัววัน 34 (เฉพาะเดือน) · ช่องละ ขอบ 3+6/4+6 · แถววันที่ 32/38
 *  ตัวหนังสือใต้รูปไม่พอที่ = ซ่อนอัตโนมัติ (รูปต้องอ่านออกก่อน) */
export const CAL_TOP_PX = 44;
export function calendarFit(w: Pick<TvWidget, "w" | "h" | "calMode" | "showCode" | "showName" | "calImg">, weeks: number) {
  const mode = w.calMode ?? "month";
  const cellWpx = (1920 - 14) / TV_COLS;
  const bodyW = w.w * cellWpx - 14 - 48, bodyH = w.h * TV_CELL_PX - 14 - 36 - 36;
  const dowH = mode === "month" ? 34 : 0, dateH = mode === "month" ? 32 : 38;
  const cellW = bodyW / 7 - 6 - 12;
  const cellH = (bodyH - CAL_TOP_PX - dowH) / weeks - 6 - 10 - dateH;
  const textFs = cellW >= 150 ? 20 : 17;
  const want = (w.showCode ? textFs + 4 : 0) + (w.showName ? textFs + 4 : 0);
  // มีตัวหนังสือใต้รูป = รูปน้อยลง 1 ให้ตัวหนังสือกว้างพออ่าน (3 รูปเล็ก ๆ รหัสโดนตัดเหลือ "MO-1…")
  // ขนาดรูปที่ตั้ง: ใหญ่ขึ้น = งานต่อช่องลดลง · เล็กลง = ย่อรูป (ช่องเท่าเดิม)
  const imgPct = w.calImg ?? 100;
  const maxN = Math.max(1, (mode === "week" ? 4 : 3) - (want > 0 ? 1 : 0) - (imgPct >= 135 ? 2 : imgPct >= 115 ? 1 : 0));
  let fit = calItemFit(cellW, cellH, maxN, want, 40);
  let text = want > 0;
  if (want > 0 && fit.size < 48) { fit = calItemFit(cellW, cellH, maxN + 1, 0, 40); text = false; }
  // ความกว้างต่อ 1 งาน: มีตัวหนังสือ = เต็มคอลัมน์ (รหัส/ชื่อไม่โดนตัดตามขนาดรูป) · ไม่มี = เท่ารูป
  if (imgPct < 100) fit = { ...fit, size: Math.max(24, Math.round(fit.size * imgPct / 100)) };
  const itemW = text ? Math.max(fit.size, Math.floor(cellW / fit.cols - 6)) : fit.size;
  return { mode, dowH, dateH, textFs, text, itemW, ...fit };
}

/** การ์ดที่กล่องปฏิทินในจอนี้ใช้ → ช่วงวันที่ (เซิร์ฟเวอร์เก็บแถวในช่วงนี้เพิ่ม ไม่ตัดเหลือ 40 แถวแรก) */
export function calendarCardRanges(summary: DeptSummary | null | undefined, layout: TvLayout, now: Date): Map<string, { from: string; to: string }> {
  const out = new Map<string, { from: string; to: string }>();
  for (const w of layout.widgets) {
    if (w.type !== "calendar") continue;
    const card = cardFor(summary, w);
    if (!card) continue;
    const r = calendarRange(now, w.calMode ?? "month");
    const old = out.get(card.key);
    out.set(card.key, old ? { from: old.from < r.from ? old.from : r.from, to: old.to > r.to ? old.to : r.to } : r);
  }
  return out;
}

/** แถวที่ส่งให้ทีวีต่อการ์ด: limit แถวแรก + (ถ้ามีปฏิทิน) แถวที่ครบในช่วงปฏิทิน (รวมไม่เกิน cap) · ลำดับเดิม */
export function rowsForTv(rows: StatusRow[], limit: number, range?: { from: string; to: string } | null, cap = 160): StatusRow[] {
  if (!range) return rows.slice(0, limit);
  return rows.filter((r, i) => {
    if (i < limit) return true;
    const due = r.due ? r.due.slice(0, 10) : null;
    return !!due && due >= range.from && due <= range.to;
  }).slice(0, cap);
}

// ── ข้อมูลของ widget (จาก DeptSummary) ─────────────────────

/** การ์ดที่ widget ใช้ — ระบุ card = การ์ดนั้น · ไม่ระบุ = การ์ดแรกที่มีตัวเลข */
export function cardFor(summary: DeptSummary | null | undefined, w: Pick<TvWidget, "card">): StatusCard | null {
  if (!summary) return null;
  const withData = summary.cards.filter((c) => c.hasData);
  if (w.card) return summary.cards.find((c) => c.key === w.card || c.href === w.card) ?? null;
  return withData[0] ?? null;
}

type RowFilter = Pick<TvWidget, "overdueOnly" | "brand" | "status" | "brands" | "statuses" | "sort">;
/** สถานะที่กล่องกรอง (หลายสถานะ = statuses · แบบเก่า = status ตัวเดียว) · null = ไม่กรอง */
export function statusFilterOf(w: Pick<TvWidget, "status" | "statuses">): string[] | null {
  if (w.statuses?.length) return w.statuses;
  return w.status ? [w.status] : null;
}
export function brandFilterOf(w: Pick<TvWidget, "brand" | "brands">): string[] | null {
  if (w.brands?.length) return w.brands;
  return w.brand ? [w.brand] : null;
}
const rowInStatus = (r: StatusRow, st: string[]) => st.includes(r.statusKey) || st.includes(r.status);

/** เรียงแถวตามที่กล่องตั้ง (ค่าเริ่ม = เลยกำหนดนานสุดก่อน → ใกล้ครบ → ไม่มีกำหนด) */
export function sortRowsBy(rows: StatusRow[], sort: TvRowSort | undefined): StatusRow[] {
  if (!sort || sort === "late") return sortRows(rows);
  const base = sortRows(rows);   // ค่าเท่ากัน → ลำดับเดิม (stable)
  if (sort === "code") return base.sort((a, b) => (a.code ?? a.title).localeCompare(b.code ?? b.title, "th", { numeric: true }));
  if (sort === "progress") return base.sort((a, b) => (a.progress ?? 101) - (b.progress ?? 101));
  return base.sort((a, b) => (b.qty ?? -1) - (a.qty ?? -1));
}

/** แถวหลังกรอง (เลยกำหนดเท่านั้น · แบรนด์ · สถานะ) แล้วเรียงตามที่ตั้ง */
export function rowsFor(card: StatusCard | null, w: RowFilter): StatusRow[] {
  if (!card) return [];
  let rows = card.rows;
  if (w.overdueOnly) rows = rows.filter((r) => (r.daysOverdue ?? -1) > 0);
  const br = brandFilterOf(w);
  if (br) rows = rows.filter((r) => br.includes(r.brand ?? ""));
  const st = statusFilterOf(w);
  if (st) rows = rows.filter((r) => rowInStatus(r, st));
  return sortRowsBy(rows, w.sort);
}

/** ตัวเลขต่อสถานะสำหรับกราฟ — กรองเฉพาะสถานะที่เลือก · มีกรองแบรนด์/เลยกำหนด = นับจากแถว */
export function chartCounts(card: StatusCard | null, w: Pick<TvWidget, "overdueOnly" | "brand" | "brands" | "statuses">): StatusCount[] {
  if (!card) return [];
  const st = w.statuses?.length ? w.statuses : null;
  const keep = (c: StatusCount) => c.n > 0 && (!st || st.includes(c.key) || st.includes(c.label));
  if (!brandFilterOf(w) && !w.overdueOnly && card.counts.length) return card.counts.filter(keep);
  const rows = rowsFor(card, { overdueOnly: w.overdueOnly, brand: w.brand, brands: w.brands });
  const m = new Map<string, StatusCount>();
  for (const r of rows) {
    const c = m.get(r.statusKey) ?? { key: r.statusKey, label: r.status, n: 0, tone: r.tone };
    c.n++; m.set(r.statusKey, c);
  }
  const order = card.counts.map((c) => c.key);
  return [...m.values()].filter(keep).sort((a, b) => (order.indexOf(a.key) + 1 || 999) - (order.indexOf(b.key) + 1 || 999));
}

/** ค่าของ widget ตัวเลข — ไม่มีข้อมูล = null · ถ้าไม่ระบุการ์ด: open/overdue/noDue = รวมทั้งแผนก */
export function kpiValue(summary: DeptSummary | null | undefined, w: TvWidget): number | null {
  if (!summary) return null;
  const metric = w.metric ?? "open";
  const br = brandFilterOf(w);
  const multiSt = w.statuses?.length ? w.statuses : null;
  if (!w.card && !br && !multiSt && !w.overdueOnly && metric !== "status" && metric !== "dueToday") {
    if (!summary.totals.withData) return null;
    return metric === "open" ? summary.totals.open : metric === "overdue" ? summary.totals.overdue : summary.totals.noDue;
  }
  const card = cardFor(summary, w);
  if (!card) return null;
  // ไม่มีตัวกรอง → ใช้ตัวเลขรวมของการ์ด (แถวที่ส่งให้ทีวีถูกตัดเหลือ 40 · นับจากแถวจะได้เลขต่ำกว่าจริง)
  const st = statusFilterOf(w);
  if (!br && !w.overdueOnly) {
    if (!multiSt) {
      if (metric === "open") return card.totalRows;
      if (metric === "overdue") return card.overdue;
      if (metric === "noDue") return card.noDue;
    }
    // นับสถานะ (ตัวเดียวหรือหลายตัวรวมกัน) / "งานที่ยังเปิด" เฉพาะสถานะที่เลือก → รวมตัวเลขของการ์ด
    if ((metric === "status" || (metric === "open" && multiSt)) && st && card.counts.length) {
      const hits = card.counts.filter((x) => st.includes(x.key) || st.includes(x.label));
      if (hits.length) return hits.reduce((s, c) => s + c.n, 0);
    }
  }
  // metric อื่นที่เลือกหลายสถานะ = นับเฉพาะงานในสถานะนั้น · metric=status = นับสถานะที่เลือก
  const base = rowsFor(card, { overdueOnly: w.overdueOnly, brand: w.brand, brands: w.brands, statuses: multiSt ?? undefined });
  switch (metric) {
    case "open": return base.length;
    case "overdue": return base.filter((r) => (r.daysOverdue ?? -1) > 0).length;
    case "dueToday": return base.filter((r) => r.daysOverdue === 0).length;
    case "noDue": return base.filter((r) => r.daysOverdue === null).length;
    case "status": return st ? base.filter((r) => rowInStatus(r, st)).length : base.length;
  }
}

/** ค่าที่ใช้ตัดสิน "แดง" ของ widget (ตัวเลข = ค่านั้น · รายการ/ปฏิทิน/พร้อม = จำนวนเลยกำหนด/ไม่พร้อม) */
export function alertValue(summary: DeptSummary | null | undefined, w: TvWidget): number | null {
  if (w.type === "kpi") return kpiValue(summary, w);
  const card = cardFor(summary, w);
  if (!card) return null;
  if (!brandFilterOf(w) && !statusFilterOf(w)) {
    if (w.type === "ready") return card.counts.length ? card.counts.filter((c) => c.tone !== "success").reduce((s, c) => s + c.n, 0) : rowsFor(card, w).filter((r) => r.tone !== "success").length;
    return card.overdue;
  }
  const rows = rowsFor(card, w);
  if (w.type === "ready") return rows.filter((r) => r.tone !== "success").length;
  return rows.filter((r) => (r.daysOverdue ?? -1) > 0).length;
}

export function isAlert(summary: DeptSummary | null | undefined, w: TvWidget): boolean {
  if (w.alertOver == null || !WIDGET_DEFS[w.type].data) return false;
  const v = alertValue(summary, w);
  return v != null && v > w.alertOver;
}

// ── ยอดวันนี้เทียบเป้า (widget goal) ──────────────────────

/** ยอดที่กล่องนับ (หลายยอดรวมกัน) + นับเป็นชิ้นหรือใบ */
export function goalSourcesOf(w: Pick<TvWidget, "goalSource" | "goalSources" | "goalUnit">): { sources: TvGoalSource[]; unit: "qty" | "docs" } {
  const sources = w.goalSources?.length ? w.goalSources : [w.goalSource ?? "mo_finished"];
  const unit = w.goalUnit ?? (sources.every((s) => TV_GOAL_SOURCES[s].unit === "ใบ") ? "docs" : "qty");
  return { sources, unit };
}
/** ชื่อกล่องเป้าเมื่อไม่ได้ตั้งชื่อ (หลายยอด = ต่อด้วย " + ") */
export function goalTitle(w: Pick<TvWidget, "goalSource" | "goalSources" | "goalUnit" | "gx">, en = false): string {
  if (w.gx?.kind) return en ? TV_GOAL_KINDS[w.gx.kind].en : TV_GOAL_KINDS[w.gx.kind].th;
  return goalSourcesOf(w).sources.map((s) => TV_GOAL_SOURCES[s].label.replace(/วันนี้$/, "").trim()).join(" + ") + " วันนี้";
}
/** คีย์ใน TvTodayCounts ที่เซิร์ฟเวอร์ต้องนับให้กล่องนี้ */
export function goalKeysOf(w: Pick<TvWidget, "goalSource" | "goalSources" | "goalUnit">): TvGoalKey[] {
  const { sources, unit } = goalSourcesOf(w);
  return sources.map((s) => (unit === "docs" ? (`${s}_docs` as TvGoalKey) : s));
}
/** ยอดวันนี้ของกล่อง · ยังไม่มีข้อมูลเลย = null */
export function goalValue(today: TvTodayCounts | null | undefined, w: TvWidget): number | null {
  if (!today) return null;
  let sum = 0, any = false;
  for (const k of goalKeysOf(w)) { const v = today[k]; if (typeof v === "number") { sum += v; any = true; } }
  return any ? sum : null;
}
/** วันในสัปดาห์ตามเวลาไทย (0 = อาทิตย์) + นาทีตั้งแต่เที่ยงคืน */
function bkkDayMin(now: Date): { dow: number; min: number } {
  const t = new Date(now.getTime() + 7 * 3600_000);
  return { dow: t.getUTCDay(), min: t.getUTCHours() * 60 + t.getUTCMinutes() };
}
/** เป้าของวันนี้ (แยกวันได้ · 0 = วันหยุด ไม่มีเป้า) */
export function goalTargetFor(w: Pick<TvWidget, "goalTarget" | "goalByDow">, now: Date): number {
  if (w.goalByDow?.length === 7) return Math.max(0, w.goalByDow[bkkDayMin(now).dow] ?? 0);
  return w.goalTarget ?? 100;
}
export const DEFAULT_GOAL_FROM = "08:00";
export const DEFAULT_GOAL_TO = "17:00";
/** ผ่านช่วงเวลาทำงานไปแล้วกี่ส่วน (0-1) — ก่อนเริ่ม = 0 · เลยเลิก = 1 */
export function goalPaceFrac(w: Pick<TvWidget, "goalFrom" | "goalTo">, now: Date): number {
  const a = toMin(w.goalFrom ?? DEFAULT_GOAL_FROM), b = toMin(w.goalTo ?? DEFAULT_GOAL_TO);
  if (b <= a) return 1;
  const m = bkkDayMin(now).min;
  return Math.min(1, Math.max(0, (m - a) / (b - a)));
}
export type TvGoalState = {
  value: number | null; target: number; unit: string;
  /** % ของเป้า (ไม่ตัดที่ 100) */ pct: number;
  /** ตำแหน่งเส้น "ควรถึงตอนนี้" 0-1 · null = ไม่โชว์ */ pace: number | null;
  /** ยอดที่ควรได้ตอนนี้ */ shouldBe: number | null;
  behind: boolean; done: boolean; holiday: boolean;
};
export function goalState(today: TvTodayCounts | null | undefined, w: TvWidget, now: Date): TvGoalState {
  const value = goalValue(today, w);
  const target = goalTargetFor(w, now);
  const { unit } = goalSourcesOf(w);
  const holiday = target <= 0;
  const v = value ?? 0;
  const pct = holiday ? 0 : Math.round((v / target) * 100);
  const pace = holiday || w.goalPace === false ? null : goalPaceFrac(w, now);
  const shouldBe = holiday ? null : Math.round(goalPaceFrac(w, now) * target);
  const done = !holiday && v >= target;
  const behind = !holiday && !done && value != null && w.goalBehindPct != null && shouldBe != null
    && ((shouldBe - v) / target) * 100 > w.goalBehindPct;
  return { value, target, unit: unit === "docs" ? "ใบ" : "ชิ้น", pct, pace, shouldBe, behind, done, holiday };
}

/** สถานะกล่องเป้าแบบเต็ม (หน้าตาใหม่ 9 แบบ): ยอดผลิตเดิม + วันติด · หรือ โพสต์/งานวันนี้จากรายการ (TvFeed.goal) */
export function goalStateX(today: TvTodayCounts | null | undefined, feed: TvGoalFeed | null | undefined, w: TvWidget, now: Date, en = false): TvGoalStateX {
  const ymd = bkkYmd(now);
  const kind = w.gx?.kind;
  if (!kind) {
    const g = goalState(today, w, now);
    const { sources, unit } = goalSourcesOf(w);
    const streak = w.gx?.streak ? goalStreak(w, feed, sources, unit === "docs" ? "n" : "q", ymd, g.done) : null;
    return { ...g, unit: en ? (unit === "docs" ? "docs" : "pcs") : g.unit, noTarget: false, items: null, groups: [], streak };
  }
  const items = filterGoalItems((kind === "posts" ? feed?.posts : feed?.tasks) ?? [], w.gx);
  const value = feed ? items.filter((i) => i.done).length : null;
  const t = goalTargetX(w, feed, ymd, items.length);
  const target = t ?? 0, holiday = t === 0, noTarget = t == null;
  const v = value ?? 0;
  const pct = target > 0 ? Math.round((v / target) * 100) : 0;
  const pace = target > 0 && w.goalPace !== false ? goalPaceFrac(w, now) : null;
  const shouldBe = target > 0 ? Math.round(goalPaceFrac(w, now) * target) : null;
  const done = target > 0 && v >= target;
  const behind = target > 0 && !done && value != null && w.goalBehindPct != null && shouldBe != null && ((shouldBe - v) / target) * 100 > w.goalBehindPct;
  const split = w.gx?.split ?? (goalLookOf(w) === "big_platform" ? (kind === "posts" ? "platform" : "brand") : null);
  return {
    value, target, unit: en ? TV_GOAL_KINDS[kind].unitEn : TV_GOAL_KINDS[kind].unitTh, pct, pace, shouldBe, behind, done, holiday, noTarget,
    items, groups: split ? goalGroups(items, split, feed?.brands) : [],
    streak: w.gx?.streak ? goalStreak(w, feed, [kind], "n", ymd, done) : null,
  };
}

/** แผนกนี้ว่างไหม (ไม่มีการ์ดที่มีตัวเลขเลย) — ตั้ง "ข้ามจอที่ว่าง" แล้วจอนี้จะไม่ขึ้น */
export const deptIsEmpty = (s: DeptSummary | null | undefined) => !s || s.totals.withData === 0;

// ── แม่แบบตั้งต้น (ข้อเสนอ 2 · กดเดียวได้จอทั้งจอ) ─────────

export function templateFor(dept: DeptKey, summary?: DeptSummary | null): TvLayout {
  const cards = (summary?.cards ?? []).filter((c) => c.hasData);
  const id = (s: string) => `t-${dept}-${s}`;
  if (dept === "production") {
    const mo = "/master/manufacturing-orders";
    const mr = "/master/material-readiness";   // ตัวคำนวณเดียวกับหน้าความพร้อมวัตถุดิบ
    return { widgets: [
      { id: id("late"), type: "kpi", x: 0, y: 0, w: 4, h: 3, title: "เลยกำหนดส่ง", card: mo, metric: "overdue", alertOver: 0, color: "slate" },
      { id: id("ready"), type: "kpi", x: 4, y: 0, w: 4, h: 3, title: "ของครบ พร้อมผลิต", card: mr, metric: "status", status: "ready", color: "green" },
      { id: id("cal"), type: "calendar", x: 0, y: 3, w: 8, h: 6, title: "ปฏิทินส่งลูกค้า", card: mo, calMode: "month", alertOver: 0 },
      { id: id("miss"), type: "ready", x: 8, y: 0, w: 8, h: 9, title: "ยังไม่พร้อม / ขาดอะไร", card: mr, limit: 14, alertOver: null },
    ] };
  }
  const first = cards[0]?.key ?? null;
  const second = cards[1]?.key ?? null;
  const ws: TvWidget[] = [
    { id: id("open"), type: "kpi", x: 0, y: 0, w: 4, h: 3, title: "งานที่ยังเปิด", metric: "open", color: "blue" },
    { id: id("late"), type: "kpi", x: 4, y: 0, w: 4, h: 3, title: "เลยกำหนด", metric: "overdue", alertOver: 0, color: "slate" },
    { id: id("clock"), type: "clock", x: 8, y: 0, w: 4, h: 3 },
    { id: id("chart"), type: "chart", x: 12, y: 0, w: 4, h: 3, title: "ตามสถานะ", card: first, chart: "pie" },
    { id: id("list"), type: "list", x: 0, y: 3, w: second ? 8 : 16, h: 6, title: cards[0]?.label ?? "รายการงาน", card: first, limit: 8, alertOver: 0 },
  ];
  if (second) ws.push({ id: id("list2"), type: "list", x: 8, y: 3, w: 8, h: 6, title: cards[1]?.label, card: second, limit: 8, alertOver: 0 });
  return { widgets: ws };
}

// ── ค่าตั้งทีวี (china_app_settings skey = TV_SETTINGS_KEY) ──

export const TV_SETTINGS_KEY = "tv_kiosk_settings";
/** anim = ระดับแอนิเมชันเฉพาะจอนี้ (ไม่ใส่ = ตามค่าหลัก look.mode) · pop = เหตุการณ์ที่เด้งจอแจ้งเตือน (ไม่ใส่ = ค่าเริ่มต้น) */
/** theme = ธีมเฉพาะจอนี้ (ไม่ใส่ = ตามธีมหลัก look.theme) */
export type TvPlaylistItem = { dept: DeptKey; seconds: number; on: boolean; anim?: TvAnimMode; pop?: TvPopEvent[]; look?: TvLookOverride; theme?: TvThemeKey };

// ── จอแจ้งเตือนเด้ง (เจ้าของเลือก 2026-12-07 รอบ 2) ──
export type TvPopEvent = "new" | "done" | "late" | "alert";
export const TV_POP_EVENTS: Record<TvPopEvent, { label: string; hint: string }> = {
  new: { label: "งานใหม่เข้า", hint: "เช่น ผลิตเปิดใบสั่งงาน · มีงานใหม่ในรายการ" },
  done: { label: "งานเสร็จ", hint: "งานหายจากรายการ = ปิดแล้ว" },
  late: { label: "เพิ่งเลยกำหนด", hint: "งานที่เพิ่งเลยวันส่งวันนี้" },
  alert: { label: "กล่องเป็นสีแดง", hint: "ตัวเลขเกินเกณฑ์ที่ตั้งในกล่อง" },
};
export const TV_POP_KEYS = Object.keys(TV_POP_EVENTS) as TvPopEvent[];
export const DEFAULT_POP: TvPopEvent[] = ["new", "done", "late", "alert"];
export const popEventsFor = (s: TvSettings, dept: DeptKey): TvPopEvent[] => s.playlist.find((p) => p.dept === dept)?.pop ?? DEFAULT_POP;
const cleanPop = (v: unknown): TvPopEvent[] | undefined => (Array.isArray(v) ? TV_POP_KEYS.filter((k) => v.includes(k)) : undefined);

/** เทียบแถวงานของจอ 2 รอบ → งานใหม่ / งานที่หายไป (เสร็จ) / งานที่เพิ่งเลยกำหนด — รอบแรก (prev = null) ไม่มีเหตุการณ์ */
export function rowEvents(prev: Map<string, StatusRow> | null, next: Map<string, StatusRow>): { added: StatusRow[]; removed: StatusRow[]; late: StatusRow[] } {
  if (!prev) return { added: [], removed: [], late: [] };
  const added: StatusRow[] = [], removed: StatusRow[] = [], late: StatusRow[] = [];
  for (const [k, r] of next) {
    const old = prev.get(k);
    if (!old) added.push(r);
    else if ((r.daysOverdue ?? 0) > 0 && !((old.daysOverdue ?? 0) > 0)) late.push(r);
  }
  for (const [k, r] of prev) if (!next.has(k)) removed.push(r);
  return { added, removed, late };
}

// ── สถานะสด: ประกาศ + ทดสอบเสียง (china_app_settings skey = TV_LIVE_KEY · แยกจากค่าตั้งเพื่อไม่ให้ร่างค่าตั้งทับ) ──
export const TV_LIVE_KEY = "tv_kiosk_live";
/** devices = ขึ้นเฉพาะเครื่องเหล่านี้ (ไม่มี = ทุกเครื่อง) */
export type TvAnnounce = { id: string; text: string; until: string | null; by: string | null; at: string; devices?: string[] };
export type TvSoundTest = { id: string; kind: TvSoundKind; dept: DeptKey | null; device: string | null; at: string };
/** กรอบเล็งขอบจอ (overscan) — ทีวีเครื่องนั้นโชว์กรอบ + ไม้บรรทัด % ทับจอ seconds วินาที (0 = ปิดกรอบ) */
export type TvGuide = { id: string; device: string | null; seconds: number; at: string };
export type TvLive = { announce: TvAnnounce | null; soundTest: TvSoundTest | null; guide?: TvGuide | null; urgent?: TvUrgent[]; urgentAnim?: TvUrgentAnim; announceStyle?: TvAnnounceStyle; flow?: TvFlowAlert[] };

// ── แจ้งเตือนจากกฎอัตโนมัติ (ป๊อปตั้งค่าแจ้งเตือน 2026-12-13 ข้อ 3): เด้งการ์ดกลางจอ secs วินาที · สี/ไอคอน/เสียงตามกฎ · devices ว่าง = ทุกจอ ──
export type TvFlowTone = "info" | "ok" | "warn" | "bad";
export const TV_FLOW_COLORS: Record<TvFlowTone, string> = { info: "#0284c7", ok: "#059669", warn: "#d97706", bad: "#dc2626" };
/** image = r2 key รูปจากเอกสาร (รอบ 3) · round = มุมมน */
export type TvFlowAlert = { id: string; title: string; text: string; tone: TvFlowTone; icon?: string; image?: string; round?: boolean;
  /** รอบ 4: ข้อความแบบแต่งได้ (lib/msg-format) · ฟอนต์ · แอนิเมชันเข้า (lib/notif-style) */
  rich?: string; font?: string; anim?: string;
  /** รอบ 6: GIF ขยับ (ลิงก์) */
  gif?: string; sound: boolean; secs: number; devices?: string[]; at: string };
export const TV_FLOW_MAX = 30;
/** เก่ากว่านี้ไม่เด้งแล้ว (ทีวีดึงทุก ~1 นาที) */
export const TV_FLOW_FRESH_MS = 15 * 60_000;
export function cleanTvFlow(v: unknown): TvFlowAlert | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.slice(0, 60) : "", title = typeof o.title === "string" ? o.title.trim().slice(0, 160) : "";
  const at = typeof o.at === "string" && !Number.isNaN(Date.parse(o.at)) ? o.at : "";
  if (!id || !title || !at) return null;
  const devices = Array.isArray(o.devices) ? o.devices.filter((x): x is string => typeof x === "string" && !!x).slice(0, 30).map((x) => x.slice(0, 60)) : [];
  return {
    id, title, text: typeof o.text === "string" ? o.text.slice(0, 300) : "", tone: (o.tone as TvFlowTone) in TV_FLOW_COLORS ? (o.tone as TvFlowTone) : "info",
    ...(typeof o.icon === "string" && /^i:[a-z0-9-]{1,40}$/.test(o.icon) ? { icon: o.icon } : {}),
    ...(typeof o.gif === "string" && /^(https:\/\/|\/api\/r2-image\?)[^\s"'<>]{1,600}$/.test(o.gif) ? { gif: o.gif } : {}),
    ...(typeof o.rich === "string" && o.rich.trim() ? { rich: o.rich.slice(0, 600) } : {}),
    ...(typeof o.font === "string" && /^[a-z0-9:-]{1,40}$/.test(o.font) ? { font: o.font } : {}),
    ...(typeof o.anim === "string" && /^(none|pop|slide|shake|blink|party)$/.test(o.anim) ? { anim: o.anim } : {}),
    ...(typeof o.image === "string" && /^[\w\-./%()]{1,300}$/.test(o.image) ? { image: o.image, round: o.round !== false } : {}),
    sound: o.sound !== false, secs: clampN(o.secs, 5, 120, 10), ...(devices.length ? { devices } : {}), at,
  };
}
/** แจ้งเตือนที่ยังสดของเครื่องนี้ (deviceId ว่าง = ดูรวม) */
export const flowForFeed = (list: TvFlowAlert[] | undefined, deviceId: string | null, now: Date): TvFlowAlert[] =>
  (list ?? []).filter((a) => now.getTime() - Date.parse(a.at) < TV_FLOW_FRESH_MS && (!deviceId || !a.devices?.length || a.devices.includes(deviceId)));

// ── หน้าตาแถบประกาศขึ้นทีวี (สเปกรอบ 2 §3.2 — แยกจากประกาศด่วน) ──
// ธีม: original = แถบส้มแบบเดิม · follow = ตามธีมจอ · หรือธีมกลางแบบใดก็ได้ (lib/tv-themes · custom = ธีมแต่งเองของจอ)
// แอนิเมชันเข้า เลือกได้ 1 แบบ + ตัวหนังสือวิ่ง + ความเร็ว · เก็บใน live.announceStyle (ใช้กับประกาศที่ขึ้นอยู่ทันที)
// ป้ายตามดีไซน์ (artifact 61452100… ENT.tv) · "none" ไม่โชว์เป็นปุ่ม (แตะซ้ำ = ไม่เลือก)
export const TV_ANN_ENTER = [["slide", "เลื่อนลงมา"], ["zoom", "ซูมเข้า"], ["bounce", "เด้งดึ๋ง"], ["fade", "ค่อยๆ ชัด"], ["none", "ไม่มี"]] as const;
/** ระหว่างค้างจอ — เลือกได้อย่างเดียว (ดีไซน์ LV.tv) · none = นิ่ง */
export const TV_ANN_LOOP = [["marquee", "ข้อความวิ่งเลื่อน (ขวา → ซ้าย)"], ["blink", "กะพริบ"], ["pulse", "เต้นตุบ"], ["glow", "เรืองแสง"], ["shake", "สั่นเป็นช่วง"], ["none", "ไม่มี"]] as const;
/** ความแรง (ดีไซน์ CALMO) — วินาทีแรกที่ทำท่า แล้วเบาลง · 0 = แรงตลอด · -1 = ไม่ทำท่าซ้ำเลย (ประหยัดเครื่อง) */
export const TV_ANIM_CALM: [number, string][] = [[0, "แรงตลอด"], [10, "10 วิแรกแรง แล้วเหลือแค่ขอบกะพริบ"], [30, "30 วิแรกแรง แล้วเบาลง"], [60, "1 นาทีแรกแรง แล้วเบาลง"], [-1, "ไม่ทำท่าซ้ำเลย (ประหยัดเครื่อง)"]];
const cleanCalm = (v: unknown, d: number): number => { const c = Number(v); return !Number.isFinite(c) ? d : c < 0 ? -1 : Math.min(600, Math.round(c)); };
export const TV_ANN_SPEED = [["calm", "ช้า"], ["normal", "ปานกลาง"], ["fast", "เร็ว"]] as const;
export type TvAnnEnter = (typeof TV_ANN_ENTER)[number][0];
export type TvAnnSpeed = (typeof TV_ANN_SPEED)[number][0];
export type TvAnnLoop = (typeof TV_ANN_LOOP)[number][0];
export type TvAnnTheme = "original" | "follow" | TvThemeKey;
/** loop = ระหว่างค้างจอ (1 แบบ) · calmAfter = ความแรง (TV_ANIM_CALM) · ของเก่ามีแค่ marquee:boolean → แปลงใน cleanAnnounceStyle */
export type TvAnnounceStyle = { theme: TvAnnTheme; enter: TvAnnEnter; loop: TvAnnLoop; speed: TvAnnSpeed; calmAfter: number };
/** ค่าตั้งต้น = หน้าตาเดิม (แถบส้ม · ไม่มีแอนิเมชันเข้า · วิ่งเมื่อข้อความยาว) */
export const DEFAULT_ANNOUNCE_STYLE: TvAnnounceStyle = { theme: "original", enter: "none", loop: "marquee", speed: "normal", calmAfter: 0 };
export function cleanAnnounceStyle(v: unknown): TvAnnounceStyle | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const d = DEFAULT_ANNOUNCE_STYLE;
  return {
    theme: o.theme === "original" || o.theme === "follow" ? o.theme : isThemeKey(o.theme) ? o.theme : d.theme,
    enter: TV_ANN_ENTER.find(([k]) => k === o.enter)?.[0] ?? d.enter,
    loop: TV_ANN_LOOP.find(([k]) => k === o.loop)?.[0] ?? (o.marquee === false ? "none" : d.loop),
    speed: TV_ANN_SPEED.find(([k]) => k === o.speed)?.[0] ?? d.speed,
    calmAfter: cleanCalm(o.calmAfter, d.calmAfter),
  };
}
/** วินาทีต่อรอบของตัวหนังสือวิ่ง (ยาวมาก = นานขึ้น อ่านทัน) */
export function marqueeSeconds(text: string, speed: TvAnnSpeed): number {
  const [per, min] = speed === "calm" ? [0.35, 22] : speed === "fast" ? [0.14, 8] : [0.24, 14];
  return Math.max(min, Math.round(text.length * per));
}
/** วิ่งไหม: ปิดแอนิเมชันจอ = นิ่ง · แบบเดิม (original) วิ่งเมื่อยาวเกิน 60 ตัว · เปิดตัวหนังสือวิ่ง = วิ่งเสมอ */
export const announceRuns = (st: TvAnnounceStyle, text: string, motion: boolean): boolean =>
  motion && st.loop === "marquee" && (st.theme !== "original" || text.length > 60);

// ── ประกาศด่วน (เจ้าของเลือก 2026-12-08 ข้อ 1-4): ป๊อปค้างกลางจอ · ตั้งเวลา · แนบสินค้า+จำนวน · รูป · เลือกเครื่อง ──
export type TvUrgentItem = { sku_id: string | null; code: string | null; name: string; image: string | null; qty: number | null; unit: string | null };
export type TvUrgent = {
  id: string; title: string; detail: string; items: TvUrgentItem[]; images: string[];
  /** เริ่มขึ้นจอ (ISO) · until = null = ค้างจนกว่าจะกดเอาลง */
  startAt: string; until: string | null;
  /** ว่าง = ทุกเครื่อง */
  devices?: string[];
  by: string | null; at: string; updatedAt?: string;
  /** กดเอาลงแล้ว (ISO) · deletedAt = อยู่ถังขยะ */
  endedAt?: string | null; deletedAt?: string | null;
  /** ไม่มี = ใช้ค่าเริ่มต้นกลาง */
  anim?: TvUrgentAnim;
};
export const TV_URGENT_MAX = 60;
// แอนิเมชันประกาศด่วน (เจ้าของเลือก 2026-12-08): ตอนขึ้น 1 แบบ + ระหว่างค้างหลายแบบ · ต่อประกาศ หรือใช้ค่าเริ่มต้นกลาง (live.urgentAnim)
// ป้ายตามดีไซน์ (ENT.u / LV.u) · ตอนขึ้นเลือกได้หลายแบบ (2026-12-08 รอบดีไซน์) · "none" = ของเก่า ไม่โชว์เป็นปุ่ม
export const TV_URGENT_ENTER = [["pop", "เด้งขยาย"], ["drop", "ตกลงจากบน+เด้ง"], ["slide", "สไลด์จากขวา"], ["zoom", "พุ่งเข้าหาจอ"], ["fade", "ค่อยๆ ชัด"], ["none", "ไม่ขยับ"]] as const;
export const TV_URGENT_LOOP = [["ring", "ขอบแดงกะพริบ"], ["shake", "ป้ายสั่นทุก 4 วิ"], ["beat", "ตัวเลขจำนวนเต้น"], ["siren", "จอแดงวูบแบบไซเรน"], ["bar", "แถบไฟวิ่งบนสุด"]] as const;
export type TvUrgentEnter = (typeof TV_URGENT_ENTER)[number][0];
export type TvUrgentLoop = (typeof TV_URGENT_LOOP)[number][0];
/** enter = ตอนขึ้น (หลายแบบพร้อมกัน · ว่าง = ไม่ขยับ) · calmAfter = TV_ANIM_CALM (0 แรงตลอด · -1 ไม่ทำท่าซ้ำ)
 *  theme = ธีมป๊อป (ไม่มี = การ์ดขาวขอบแดงแบบเดิม · follow = ตามธีมจอ) */
export type TvUrgentAnim = { enter: TvUrgentEnter[]; loop: TvUrgentLoop[]; calmAfter: number; theme?: TvAnnTheme };
export const DEFAULT_URGENT_ANIM: TvUrgentAnim = { enter: ["pop"], loop: ["ring", "shake", "beat", "siren", "bar"], calmAfter: 10 };
export function cleanUrgentAnim(v: unknown): TvUrgentAnim | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  // ของเก่า enter เป็นข้อความเดียว ("none" = ไม่ขยับ) → อาร์เรย์
  const rawEn: unknown[] = Array.isArray(o.enter) ? o.enter : typeof o.enter === "string" ? [o.enter] : DEFAULT_URGENT_ANIM.enter;
  const enter = TV_URGENT_ENTER.map(([k]) => k).filter((k) => k !== "none" && rawEn.includes(k));
  const loop = Array.isArray(o.loop) ? TV_URGENT_LOOP.map(([k]) => k).filter((k) => (o.loop as unknown[]).includes(k)) : DEFAULT_URGENT_ANIM.loop;
  const theme = o.theme === "original" || o.theme === "follow" ? o.theme : isThemeKey(o.theme) ? o.theme : undefined;
  return { enter, loop, calmAfter: cleanCalm(o.calmAfter, DEFAULT_URGENT_ANIM.calmAfter), ...(theme && theme !== "original" ? { theme } : {}) };
}
/** แอนิเมชันที่ใช้จริงของประกาศนี้ — ตั้งเอง > ค่าเริ่มต้นกลาง > ค่าระบบ */
export const urgentAnimOf = (u: Pick<TvUrgent, "anim">, live: Pick<TvLive, "urgentAnim"> | null | undefined): TvUrgentAnim => u.anim ?? live?.urgentAnim ?? DEFAULT_URGENT_ANIM;
const s0 = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const isoOr = (v: unknown, d: string | null) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : d);
export function cleanTvUrgent(v: unknown): TvUrgent | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const id = s0(o.id, 40), title = s0(o.title, 120);
  if (!id || !title) return null;
  const items: TvUrgentItem[] = (Array.isArray(o.items) ? o.items : []).slice(0, 8).flatMap((x) => {
    const it = (x ?? {}) as Record<string, unknown>;
    const name = s0(it.name, 160) || s0(it.code, 80);
    if (!name) return [];
    const q = it.qty == null || it.qty === "" ? null : Number(it.qty);
    return [{ sku_id: s0(it.sku_id, 60) || null, code: s0(it.code, 80) || null, name, image: s0(it.image, 600) || null, qty: q != null && Number.isFinite(q) && q >= 0 ? Math.round(q * 100) / 100 : null, unit: s0(it.unit, 20) || null }];
  });
  const images = (Array.isArray(o.images) ? o.images : []).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 6).map((x) => x.slice(0, 600));
  const devices = Array.isArray(o.devices) ? o.devices.filter((x): x is string => typeof x === "string" && !!x).slice(0, 50).map((x) => x.slice(0, 60)) : [];
  const startAt = isoOr(o.startAt, null) ?? new Date(0).toISOString();
  return {
    id, title, detail: s0(o.detail, 1000), items, images, startAt, until: isoOr(o.until, null),
    ...(devices.length ? { devices } : {}),
    by: s0(o.by, 60) || null, at: isoOr(o.at, startAt)!, ...(o.updatedAt ? { updatedAt: isoOr(o.updatedAt, null)! } : {}),
    endedAt: isoOr(o.endedAt, null), deletedAt: isoOr(o.deletedAt, null),
    ...(cleanUrgentAnim(o.anim) ? { anim: cleanUrgentAnim(o.anim)! } : {}),
  };
}
export type TvUrgentState = "scheduled" | "live" | "ended" | "trash";
export function urgentState(u: TvUrgent, now: Date): TvUrgentState {
  if (u.deletedAt) return "trash";
  const t = now.getTime();
  if (u.endedAt || (u.until && Date.parse(u.until) <= t)) return "ended";
  return Date.parse(u.startAt) > t ? "scheduled" : "live";
}
/** ประกาศด่วนที่ขึ้นจอตอนนี้ของเครื่องนี้ (ล่าสุดก่อน) · deviceId ว่าง = ดูตัวอย่างรวม → เห็นทุกอัน */
export function activeUrgent(live: TvLive | null | undefined, now: Date, deviceId: string | null | undefined): TvUrgent[] {
  return (live?.urgent ?? [])
    .filter((u) => urgentState(u, now) === "live" && (!u.devices?.length || !deviceId || u.devices.includes(deviceId)))
    .sort((a, b) => Date.parse(b.startAt) - Date.parse(a.startAt));
}
/** ส่งไปทีวี: ตัดอันที่จบ/อยู่ถังขยะ + ของเครื่องอื่นทิ้ง (เก็บอันตั้งเวลาไว้ ทีวีจะขึ้นเองเมื่อถึงเวลา) */
export function urgentForFeed(list: TvUrgent[] | undefined, deviceId: string | null, now: Date): TvUrgent[] {
  return (list ?? []).filter((u) => { const st = urgentState(u, now); return (st === "live" || st === "scheduled") && (!deviceId || !u.devices?.length || u.devices.includes(deviceId)); });
}
export function cleanTvLive(v: unknown): TvLive {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const a = (o.announce && typeof o.announce === "object" ? o.announce : null) as Record<string, unknown> | null;
  const t = (o.soundTest && typeof o.soundTest === "object" ? o.soundTest : null) as Record<string, unknown> | null;
  const g = (o.guide && typeof o.guide === "object" ? o.guide : null) as Record<string, unknown> | null;
  return {
    announce: a && typeof a.text === "string" && a.text.trim() && typeof a.id === "string"
      ? { id: a.id.slice(0, 40), text: a.text.slice(0, 300), until: typeof a.until === "string" ? a.until : null, by: typeof a.by === "string" ? a.by.slice(0, 60) : null, at: typeof a.at === "string" ? a.at : new Date(0).toISOString(),
          ...(Array.isArray(a.devices) && a.devices.length ? { devices: a.devices.filter((x): x is string => typeof x === "string").slice(0, 50).map((x) => x.slice(0, 60)) } : {}) }
      : null,
    soundTest: t && typeof t.id === "string" && (TV_SOUND_KINDS as readonly string[]).includes(String(t.kind))
      ? { id: t.id.slice(0, 40), kind: t.kind as TvSoundKind, dept: typeof t.dept === "string" && deptByKey(t.dept) ? (t.dept as DeptKey) : null, device: typeof t.device === "string" ? t.device.slice(0, 60) : null, at: typeof t.at === "string" ? t.at : new Date(0).toISOString() }
      : null,
    ...(g && typeof g.id === "string"
      ? { guide: { id: g.id.slice(0, 40), device: typeof g.device === "string" ? g.device.slice(0, 60) : null, seconds: clampN(g.seconds, 0, 300, 60), at: typeof g.at === "string" ? g.at : new Date(0).toISOString() } }
      : {}),
    ...(Array.isArray(o.urgent) ? { urgent: o.urgent.map(cleanTvUrgent).filter((u): u is TvUrgent => !!u).slice(0, TV_URGENT_MAX) } : {}),
    ...(cleanUrgentAnim(o.urgentAnim) ? { urgentAnim: cleanUrgentAnim(o.urgentAnim)! } : {}),
    ...(cleanAnnounceStyle(o.announceStyle) ? { announceStyle: cleanAnnounceStyle(o.announceStyle)! } : {}),
    ...(Array.isArray(o.flow) ? { flow: o.flow.map(cleanTvFlow).filter((a): a is TvFlowAlert => !!a).slice(-TV_FLOW_MAX) } : {}),
  };
}
/** คำสั่งกรอบเล็งที่ยังสด (ส่งมาไม่เกิน 2 นาที) ของเครื่องนี้ — ทางสำรองเมื่อช่องสดหลุด */
export const freshGuide = (live: TvLive | null | undefined, now: Date, deviceId: string | null | undefined): TvGuide | null =>
  live?.guide && now.getTime() - Date.parse(live.guide.at) < 120_000 && (!live.guide.device || live.guide.device === deviceId) ? live.guide : null;
/** ประกาศที่ยังไม่หมดเวลา (until = null = จนกว่าจะเอาลง) */
export const activeAnnounce = (live: TvLive | null | undefined, now: Date): TvAnnounce | null =>
  live?.announce && (!live.announce.until || Date.parse(live.announce.until) > now.getTime()) ? live.announce : null;
/** ประกาศนี้ขึ้นที่เครื่องนี้ไหม (deviceId ว่าง = ดูตัวอย่างรวมใน ERP → เห็นทุกประกาศ) */
export const announceForDevice = (a: TvAnnounce | null, deviceId: string | null | undefined): TvAnnounce | null =>
  !a || !a.devices?.length || !deviceId || a.devices.includes(deviceId) ? a : null;
/** ทดสอบเสียงที่ยังสด (ส่งมาไม่เกิน 2 นาที) — ทางสำรองเมื่อช่องสดหลุด */
export const freshSoundTest = (live: TvLive | null | undefined, now: Date): TvSoundTest | null =>
  live?.soundTest && now.getTime() - Date.parse(live.soundTest.at) < 120_000 ? live.soundTest : null;

// ── หน้าตา + แอนิเมชันจอ (เจ้าของเลือก 2026-12-07: ดิจิทัลมืด + ข้อ 1-8, 10-12) ──
/** full = เต็ม · lite = ประหยัดเครื่อง (ตัดเส้นสแกน + พื้นหลังขยับ) · off = นิ่งทั้งจอ */
export type TvAnimMode = "full" | "lite" | "off";
export const TV_ANIM_LABEL: Record<TvAnimMode, string> = { full: "เต็ม", lite: "ประหยัดเครื่อง", off: "ปิด (นิ่ง)" };
export type TvLook = {
  /** ธีม (ของกลาง lib/tv-themes) · custom = ธีมแต่งเอง (ค่าอยู่ที่ custom) */
  theme: TvThemeKey;
  custom: TvCustomTheme;
  /** ลวดลายประดับการ์ด (auto = ตามธีม) · สไตล์นับถอยหลังเปลี่ยนจอบนหัวจอกลาง */
  deco: TvDeco | "auto";
  cdStyle: TvCdStyle;
  mode: TvAnimMode;
  /** นาฬิกามีวินาที + โคลอนกะพริบ */
  seconds: boolean;
  /** ตัวเลขวิ่งนับขึ้น/ลง */
  countUp: boolean;
  /** รูปสินค้าในแถวรายการ · bigImages = รูปใหญ่ */
  images: boolean;
  bigImages: boolean;
  /** รายการเลื่อนขึ้นเองวนไป เมื่อแถวเกินกล่อง */
  scroll: boolean;
  /** กล่องแดงกะพริบขอบ */
  pulse: boolean;
  /** แถบความคืบหน้าใต้แถว (วิ่งตอนขึ้นจอ) */
  bars: boolean;
  /** แถบข่าววิ่งบนหัวจอ (งานเลยกำหนดของจอนั้น) */
  ticker: boolean;
  /** เส้นสแกนวิ่งผ่านจอ */
  scan: boolean;
  /** พื้นหลังตารางเส้นขยับ */
  grid: boolean;
  /** QR บนจอ (หัวจอ = หน้าสถานะแผนก · จอแจ้งเตือน = เปิดงานนั้น) */
  qr: boolean;
};
export const DEFAULT_TV_LOOK: TvLook = {
  theme: "digital", custom: DEFAULT_CUSTOM_THEME, deco: "auto", cdStyle: "digits", mode: "full", seconds: true, countUp: true, images: true, bigImages: true,
  scroll: true, pulse: true, bars: true, ticker: true, scan: true, grid: true, qr: true,
};
/** สวิตช์เปิด-ปิดทีละอย่าง (ป้ายใช้ร่วม: แท็บหน้าตาจอ + แผงแอนิเมชันในหน้าจัดจอ) */
export type TvLookToggle = Exclude<keyof TvLook, "theme" | "mode" | "custom" | "deco" | "cdStyle">;
export const TV_LOOK_TOGGLES: [TvLookToggle, string][] = [
  ["seconds", "นาฬิกามีวินาที (โคลอนกะพริบ)"],
  ["countUp", "ตัวเลขวิ่งนับขึ้น/ลง เมื่อข้อมูลเปลี่ยน"],
  ["images", "รูปสินค้าในแถวตาราง (ไม่มีรูป = ไอคอนกล่อง)"],
  ["bigImages", "รูปสินค้าใหญ่ขึ้น (เห็นชัดจากไกล แต่แถวต่อจอลดลง)"],
  ["scroll", "รายการเลื่อนขึ้นเองวนไป เมื่องานเกินกล่อง (สูงสุด 30)"],
  ["pulse", "กล่องสีแดงกะพริบขอบ"],
  ["bars", "แถบความคืบหน้าใต้แถว"],
  ["ticker", "แถบข่าววิ่งบนหัวจอ (งานเลยกำหนดของจอนั้น)"],
  ["scan", "เส้นสแกนวิ่งผ่านจอ (กินเครื่องนิดหน่อย)"],
  ["grid", "พื้นหลังตารางเส้นขยับ (กินเครื่องนิดหน่อย)"],
  ["qr", "QR บนจอ (หัวจอ = หน้าสถานะแผนก · จอเด้ง = เปิดงานนั้น)"],
];
/** ค่าเฉพาะจอ (ว่าง = ตามค่าหลัก) */
export type TvLookOverride = Partial<Record<TvLookToggle, boolean>>;
function cleanLookOverride(v: unknown): TvLookOverride | undefined {
  if (!v || typeof v !== "object") return undefined;
  const o = v as Record<string, unknown>;
  const out: TvLookOverride = {};
  for (const [k] of TV_LOOK_TOGGLES) if (typeof o[k] === "boolean") out[k] = o[k] as boolean;
  return Object.keys(out).length ? out : undefined;
}
/** ค่าหลัก + ค่าเฉพาะจอ */
export const mergeLook = (look: TvLook, own?: TvLookOverride | null): TvLook => (own ? { ...look, ...own } : look);

/** สิ่งที่จอจะทำจริง (รวมระดับแอนิเมชันของจอนั้นแล้ว) — motion=false = ไม่มีอะไรขยับ */
export type TvLookFlags = Omit<TvLook, "mode"> & { motion: boolean; base?: TvLook; frozen?: boolean };
export function lookFlags(look: TvLook, mode: TvAnimMode = look.mode): TvLookFlags {
  const motion = mode !== "off";
  const heavy = mode === "full";
  return {
    theme: look.theme, custom: look.custom, deco: look.deco, cdStyle: look.cdStyle, seconds: look.seconds, images: look.images, bigImages: look.images && look.bigImages, bars: look.bars, ticker: look.ticker, qr: look.qr,
    motion, countUp: motion && look.countUp, scroll: motion && look.scroll, pulse: motion && look.pulse,
    scan: heavy && look.scan, grid: heavy && look.grid, base: look,
  };
}
/** หน้าตาของกล่อง: กล่องตั้งแอนิเมชันเอง → ใช้ระดับนั้น (หน้าจัดจอตอนหยุด = นิ่งเสมอ) */
export function boxLook(L: TvLookFlags, w: Pick<TvWidget, "anim">): TvLookFlags {
  if (!w.anim || !L.base || L.frozen) return L;
  return { ...lookFlags(L.base, w.anim), theme: L.theme, custom: L.custom, deco: L.deco };
}
/** ระดับแอนิเมชันของจอแผนกนี้ (ค่าเฉพาะจอ → ค่าหลัก) */
export function lookForDept(s: TvSettings, dept: DeptKey | null | undefined): TvLookFlags {
  const p = dept ? s.playlist.find((x) => x.dept === dept) : undefined;
  const look = mergeLook(s.look, p?.look);
  return lookFlags(p?.theme ? { ...look, theme: p.theme } : look, p?.anim ?? s.look.mode);
}
/** หน้าแก้ layout: หน้าตาเหมือนทีวี แต่นิ่ง (ลากวางได้สบายตา) */
export const editorLook = (look: TvLook | null | undefined): TvLookFlags => lookFlags(look ?? DEFAULT_TV_LOOK, "off");
const ANIM_MODES: TvAnimMode[] = ["full", "lite", "off"];
const animOf = (v: unknown): TvAnimMode | undefined => (ANIM_MODES.includes(v as TvAnimMode) ? (v as TvAnimMode) : undefined);
function cleanLook(v: unknown): TvLook {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_TV_LOOK;
  const b = (k: keyof TvLook) => (o[k] === undefined ? (d[k] as boolean) : o[k] === true);
  return {
    theme: cleanThemeKey(o.theme, d.theme), custom: cleanCustomTheme(o.custom), deco: o.deco === undefined ? d.deco : cleanDeco(o.deco), cdStyle: cleanCdStyle(o.cdStyle),
    mode: animOf(o.mode) ?? d.mode,
    seconds: b("seconds"), countUp: b("countUp"), images: b("images"), bigImages: b("bigImages"), scroll: b("scroll"),
    pulse: b("pulse"), bars: b("bars"), ticker: b("ticker"), scan: b("scan"), grid: b("grid"), qr: b("qr"),
  };
}
// ── หัวจอกลาง (เจ้าของเลือก 2026-12-07 รอบ 3) — แถบบนค้างทุกจอ ไม่กระพริบตอนวนแผนก ──
/** on = ใช้หัวจอกลาง (ปิด = หัวจอเดิมในแต่ละจอแผนก) · announce = ประกาศขึ้นบนหัวจอ หรือแถบล่างเดิม */
export type TvHead = {
  on: boolean; logo: boolean; clock: boolean; date: boolean; rotation: boolean; countdown: boolean; updated: boolean; announce: "top" | "bottom";
  /** นาฬิกาหัวจอ: รูปแบบเวลา (ว่าง = ตามสวิตช์ นาฬิกามีวินาที แบบเดิม) · สีตัวเลข (ว่าง = ตามธีม) — เจ้าของเลือก 2026-12-15 */
  fmt?: TvClockFormat;
  clockColor?: string;
};
export const DEFAULT_TV_HEAD: TvHead = { on: true, logo: true, clock: true, date: true, rotation: true, countdown: true, updated: true, announce: "top" };
export type TvHeadToggle = Exclude<keyof TvHead, "on" | "announce" | "fmt" | "clockColor">;
export const TV_HEAD_TOGGLES: [TvHeadToggle, string][] = [
  ["logo", "โลโก้บริษัท (บริษัทตั้งต้นที่หน้า ตั้งค่า › บริษัท · ยังไม่อัปโลโก้ = ขึ้นชื่อบริษัท)"],
  ["clock", "นาฬิกา (มีวินาทีตามสวิตช์ นาฬิกามีวินาที)"],
  ["date", "วันที่ไทย"],
  ["rotation", "รายชื่อจอในรอบ (จอที่กำลังโชว์เป็นสีเด่น)"],
  ["countdown", "จอถัดไปใน N วินาที"],
  ["updated", "เวลาอัปเดตข้อมูลล่าสุด"],
];
export function cleanHead(v: unknown): TvHead {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_TV_HEAD;
  const b = (k: TvHeadToggle | "on") => (o[k] === undefined ? d[k] : o[k] === true);
  return {
    on: b("on"), logo: b("logo"), clock: b("clock"), date: b("date"), rotation: b("rotation"), countdown: b("countdown"), updated: b("updated"),
    announce: o.announce === "bottom" ? "bottom" : o.announce === "top" ? "top" : d.announce,
    ...(o.fmt === "hm" || o.fmt === "hms" || o.fmt === "12h" || o.fmt === "thai" ? { fmt: o.fmt } : {}),
    ...(cleanHex(o.clockColor) ? { clockColor: cleanHex(o.clockColor) } : {}),
  };
}
/** หัวจอที่ใช้จริงของจอแผนก: ค่าที่ตั้งเฉพาะจอนี้ทับค่ากลาง · ไม่มี = ค่ากลาง (ทีวี /tv + หน้าจัดจอ) */
export function headForLayout(global: TvHead, l: Pick<TvLayout, "head"> | null | undefined): TvHead {
  return l?.head ? { ...global, ...l.head } : global;
}
/** อีกกี่วินาทีถึงจอถัดไป (ปัดขึ้น · ไม่ติดลบ) */
export const secondsToNext = (slideAt: number, seconds: number, nowMs: number): number => Math.max(0, Math.ceil((slideAt + seconds * 1000 - nowMs) / 1000));
const TH_DAY_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];
const TH_MON_SHORT = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
/** "จันทร์ 7 ธ.ค. 2569" เวลาไทย (คำนวณเอง ไม่พึ่ง Intl ของเบราว์เซอร์กล่องเก่า) */
export function thaiDateText(d: Date): string {
  const b = new Date(d.getTime() + 7 * 3600_000);
  return `${TH_DAY_FULL[b.getUTCDay()]} ${b.getUTCDate()} ${TH_MON_SHORT[b.getUTCMonth()]} ${b.getUTCFullYear() + 543}`;
}
/** ประกาศขึ้นที่ไหน: หัวจอ (ใช้หัวจอกลาง + เลือก "บน") หรือแถบล่างเดิม */
export const announceAt = (head: TvHead): "top" | "bottom" => (head.on && head.announce === "top" ? "top" : "bottom");

export type TvSettings = {
  playlist: TvPlaylistItem[];
  skipEmpty: boolean;
  /** หยุดค้างไว้ (กด OK) แล้วเล่นต่อเองหลังกี่นาที */
  resumeMin: number;
  /** ข้อมูลเก่ากว่ากี่นาที → แถบ "ข้อมูลไม่อัปเดต" */
  staleMin: number;
  /** ทีวีเงียบ (ไม่ส่งสัญญาณ) เกินกี่นาที → แจ้ง Discord */
  offlineMin: number;
  night: { on: boolean; from: string; to: string; mode: "clock" | "dim" };
  /** alert = เสียงเตือนตอนกล่องเพิ่งเป็นสีแดง · alertRepeatMin = ยังแดงอยู่ดังซ้ำทุกกี่นาที (0 = ไม่ซ้ำ)
   *  alertIgnoreQuiet = เสียงเตือนดังแม้ช่วงงดแจ้งเตือน Discord (กลางคืนยังเงียบ) · stale = เสียงตอนข้อมูลไม่อัปเดต */
  sound: { on: boolean; volume: number; newWork: boolean; doneWork: boolean; alert: boolean; alertRepeatMin: number; alertIgnoreQuiet: boolean; stale: boolean };
  /** มี widget แดง → แถบแดงตัวใหญ่ติดบนสุดทุกจอ */
  alertBanner: boolean;
  /** กันจอค้างภาพ: ขยับทั้งจอ 2 พิกเซลทุก 5 นาที */
  burnIn: boolean;
  /** หน้าตา + แอนิเมชัน */
  look: TvLook;
  /** จอแจ้งเตือนเด้ง (เปิด/ปิด · ค้างกี่วินาที · เด้งรอบละไม่เกินกี่ใบ) — เลือกเหตุการณ์รายแผนกที่ playlist[].pop */
  popup: { on: boolean; seconds: number; max: number };
  /** สรุปงานตอนเช้า (จอเต็ม ทุกแผนก) */
  morning: { on: boolean; at: string; seconds: number };
  /** ระยะเว้นขอบจอ (overscan) เป็น % ของจอ แต่ละด้าน 0–10 — ทีวีบางรุ่นขยายภาพเกินกรอบ ขอบ/มุมโดนตัด → ย่อทั้งจอให้อยู่ในกรอบที่เหลือ */
  overscan: TvOverscan;
  /** หัวจอกลาง (ค้างทุกจอ) — อยู่หัวข้อ หน้าตาจอ (ตั้งแยกเครื่องได้) */
  head: TvHead;
  /** เวลางาน (เริ่ม · พัก · เลิก) ชุดเดียวทั้งโรงงาน — นาฬิกาทราย + ข้อความล่างนาฬิกาใช้ · ค่ากลางเท่านั้น (ไม่อยู่ในหัวข้อตั้งแยกเครื่อง) */
  shift: TvShift;
  /** ค่าตั้งนาฬิกาตั้งต้นของกล่องนาฬิกาใหม่ทุกจอ (ปุ่ม "ใช้เป็นค่าเริ่มต้น" ในหน้าจัดจอ) · null = แบบเดิม */
  clockDef: TvClock | null;
  /** สีประเภทงาน (key → #hex) ตั้งครั้งเดียวใช้ทุกจอ · ไม่ตั้ง = สีชุดตั้งต้น (lib/tv-rows jobColorOf) · ค่ากลางเท่านั้น */
  jobColors?: Record<string, string>;
  /** ชุดหน้าตาแถวที่บันทึกไว้ (ใช้ซ้ำกับกล่องรายการ/ปฏิทินอื่น) · ค่ากลางเท่านั้น */
  rowPresets?: TvRowPreset[];
};
/** ชุดหน้าตาแถว: ช่องที่โชว์ + ลำดับ + หน้าตาแต่ละช่อง */
export type TvRowPreset = { id: string; name: string; cols?: TvRowField[]; fmt?: TvRowFmt };
export const TV_ROW_PRESET_MAX = 30;
export function cleanRowPresets(v: unknown): TvRowPreset[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const seen = new Set<string>();
  const out: TvRowPreset[] = [];
  for (const raw of v.slice(0, TV_ROW_PRESET_MAX)) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    const id = str(o.id, 40), name = (str(o.name, 60) ?? "").trim();
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const cols = listOf(o.cols, (x) => TV_ROW_FIELDS.some(([k]) => k === x), 11) as TvRowField[] | undefined;
    const fmt = cleanRowFmt(o.fmt);
    out.push({ id, name, ...(cols ? { cols } : {}), ...(fmt ? { fmt } : {}) });
  }
  return out.length ? out : undefined;
}
export type TvOverscan = { top: number; right: number; bottom: number; left: number };
export const TV_OVERSCAN_MAX = 10;
export const NO_OVERSCAN: TvOverscan = { top: 0, right: 0, bottom: 0, left: 0 };
export const TV_OVERSCAN_SIDES: [keyof TvOverscan, string][] = [["top", "บน"], ["bottom", "ล่าง"], ["left", "ซ้าย"], ["right", "ขวา"]];
/** ทีละ 0.5% · 0–10 · ค่าเสีย = 0 */
const pct = (v: unknown) => { const n = Math.round(Number(v) * 2) / 2; return Number.isFinite(n) ? Math.min(TV_OVERSCAN_MAX, Math.max(0, n)) : 0; };
export function cleanOverscan(v: unknown): TvOverscan {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { top: pct(o.top), right: pct(o.right), bottom: pct(o.bottom), left: pct(o.left) };
}
export const hasOverscan = (o: TvOverscan | null | undefined) => !!o && (o.top > 0 || o.right > 0 || o.bottom > 0 || o.left > 0);
/** ข้อความสั้น เช่น "ทุกด้าน 3%" / "บน 2% · ซ้าย 3%" / "ไม่เว้นขอบ" */
export function overscanLabel(o: TvOverscan): string {
  if (!hasOverscan(o)) return "ไม่เว้นขอบ";
  if (o.top === o.right && o.right === o.bottom && o.bottom === o.left) return `ทุกด้าน ${o.top}%`;
  return TV_OVERSCAN_SIDES.filter(([k]) => o[k] > 0).map(([k, l]) => `${l} ${o[k]}%`).join(" · ");
}
// เจ้าของเลือก 2026-12-06: ทีวี 1 เครื่อง · วน ผลิต → ออกแบบ → QC → งาน WIP → คอนเทนต์ · 30 วินาที/จอ
export const DEFAULT_TV_SETTINGS: TvSettings = {
  playlist: (["production", "design", "qc", "production-wip", "content"] as DeptKey[]).map((dept) => ({ dept, seconds: 30, on: true })),
  skipEmpty: true, resumeMin: 10, staleMin: 5, offlineMin: 10,
  night: { on: true, from: "19:00", to: "07:30", mode: "clock" },
  sound: { on: true, volume: 60, newWork: true, doneWork: true, alert: true, alertRepeatMin: 15, alertIgnoreQuiet: true, stale: false },
  alertBanner: true, burnIn: true, look: DEFAULT_TV_LOOK,
  popup: { on: true, seconds: 8, max: 3 },
  morning: { on: true, at: "08:00", seconds: 60 },
  overscan: NO_OVERSCAN,
  head: DEFAULT_TV_HEAD,
  shift: DEFAULT_TV_SHIFT,
  clockDef: null,
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export function cleanTvSettings(v: unknown): TvSettings {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_TV_SETTINGS;
  const seen = new Set<string>();
  const playlist: TvPlaylistItem[] = [];
  if (Array.isArray(o.playlist)) for (const it of o.playlist) {
    const p = (it ?? {}) as Record<string, unknown>;
    const dept = String(p.dept ?? "");
    if (!deptByKey(dept) || seen.has(dept)) continue;
    seen.add(dept);
    const anim = animOf(p.anim);
    const pop = cleanPop(p.pop);
    const look = cleanLookOverride(p.look);
    const theme = isThemeKey(p.theme) ? p.theme : undefined;
    playlist.push({ dept: dept as DeptKey, seconds: clampN(p.seconds, 10, 600, 30), on: p.on !== false, ...(anim ? { anim } : {}), ...(pop ? { pop } : {}), ...(look ? { look } : {}), ...(theme ? { theme } : {}) });
  }
  for (const dd of DEPARTMENTS) if (!seen.has(dd.key)) playlist.push({ dept: dd.key, seconds: 30, on: !Array.isArray(o.playlist) && d.playlist.some((x) => x.dept === dd.key) });
  if (!Array.isArray(o.playlist)) playlist.sort((a, b) => idxOr(d.playlist, a.dept) - idxOr(d.playlist, b.dept));
  const n = (o.night ?? {}) as Record<string, unknown>;
  const s = (o.sound ?? {}) as Record<string, unknown>;
  return {
    playlist,
    skipEmpty: o.skipEmpty === undefined ? d.skipEmpty : o.skipEmpty === true,
    resumeMin: clampN(o.resumeMin, 1, 120, d.resumeMin),
    staleMin: clampN(o.staleMin, 2, 120, d.staleMin),
    offlineMin: clampN(o.offlineMin, 5, 720, d.offlineMin),
    night: {
      on: n.on === undefined ? d.night.on : n.on === true,
      from: typeof n.from === "string" && HHMM.test(n.from) ? n.from : d.night.from,
      to: typeof n.to === "string" && HHMM.test(n.to) ? n.to : d.night.to,
      mode: n.mode === "dim" ? "dim" : "clock",
    },
    sound: {
      on: s.on === undefined ? d.sound.on : s.on === true,
      volume: clampN(s.volume, 0, 100, d.sound.volume),
      newWork: s.newWork !== false, doneWork: s.doneWork !== false,
      alert: s.alert !== false,
      alertRepeatMin: s.alertRepeatMin === 0 ? 0 : clampN(s.alertRepeatMin, 5, 240, d.sound.alertRepeatMin),
      alertIgnoreQuiet: s.alertIgnoreQuiet !== false,
      stale: s.stale === true,
    },
    alertBanner: o.alertBanner === undefined ? d.alertBanner : o.alertBanner === true,
    burnIn: o.burnIn === undefined ? d.burnIn : o.burnIn === true,
    look: cleanLook(o.look),
    popup: (() => { const p = (o.popup ?? {}) as Record<string, unknown>; return { on: p.on === undefined ? d.popup.on : p.on === true, seconds: clampN(p.seconds, 3, 30, d.popup.seconds), max: clampN(p.max, 1, 10, d.popup.max) }; })(),
    overscan: cleanOverscan(o.overscan),
    morning: (() => { const m = (o.morning ?? {}) as Record<string, unknown>; return { on: m.on === undefined ? d.morning.on : m.on === true, at: typeof m.at === "string" && HHMM.test(m.at) ? m.at : d.morning.at, seconds: clampN(m.seconds, 15, 600, d.morning.seconds) }; })(),
    head: cleanHead(o.head),
    shift: cleanShift(o.shift),
    clockDef: cleanClock(o.clockDef) ?? null,
    ...(cleanJobColors(o.jobColors) ? { jobColors: cleanJobColors(o.jobColors)! } : {}),
    ...(cleanRowPresets(o.rowPresets) ? { rowPresets: cleanRowPresets(o.rowPresets)! } : {}),
  };
}
// ── ตั้งค่าแยกทีละเครื่อง (เจ้าของเลือก 2026-12-07) ──
// ค่ากลาง = ค่าเริ่มต้นของทุกเครื่อง · แต่ละเครื่องเลือก "ตั้งเอง" เป็นหัวข้อ ๆ — เก็บเฉพาะหัวข้อที่ตั้งเองใน erp_tv_devices.settings_override
// หัวข้อที่ไม่ได้ตั้งเอง = ตามค่ากลางเสมอ (แก้ค่ากลางแล้วเปลี่ยนตาม) · offlineMin (แจ้ง Discord ทีวีหลุด) = ค่าเดียวทุกเครื่อง
export type TvSettingGroup = "playlist" | "look" | "sound" | "alerts" | "options" | "screen";
export const TV_SETTING_GROUPS: Record<TvSettingGroup, { label: string; keys: (keyof TvSettings)[] }> = {
  playlist: { label: "รายการวน", keys: ["playlist", "skipEmpty"] },
  look: { label: "หน้าตาจอ", keys: ["look", "head"] },
  sound: { label: "เสียง", keys: ["sound"] },
  alerts: { label: "จอเด้ง + สรุปเช้า", keys: ["popup", "morning"] },
  options: { label: "กลางคืน + ตัวเลือก", keys: ["night", "alertBanner", "burnIn", "resumeMin", "staleMin"] },
  screen: { label: "ขอบจอ", keys: ["overscan"] },
};
export const TV_SETTING_GROUP_KEYS = Object.keys(TV_SETTING_GROUPS) as TvSettingGroup[];
/** ช่องที่ตั้งได้แค่ค่ากลาง (ไม่อยู่ในหัวข้อตั้งแยกเครื่อง): แจ้งทีวีหลุด · เวลางาน · ค่าเริ่มกล่องนาฬิกา */
export const TV_CENTRAL_ONLY_KEYS: (keyof TvSettings)[] = ["offlineMin", "shift", "clockDef"];
export type TvDeviceOverride = Partial<TvSettings>;
/** ทำความสะอาดค่าเฉพาะเครื่อง — หัวข้อที่มีอย่างน้อย 1 ช่อง = ตั้งเอง (เก็บครบทุกช่องของหัวข้อนั้น) · ช่องที่ไม่รู้จัก/offlineMin ทิ้ง */
export function cleanTvOverride(v: unknown): TvDeviceOverride {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const full = cleanTvSettings(o);
  const out: Record<string, unknown> = {};
  for (const g of TV_SETTING_GROUP_KEYS) {
    const keys = TV_SETTING_GROUPS[g].keys;
    if (keys.some((k) => o[k] !== undefined)) for (const k of keys) out[k] = full[k];
  }
  return out as TvDeviceOverride;
}
/** หัวข้อที่เครื่องนี้ตั้งเอง */
export const overrideGroups = (ov: TvDeviceOverride | null | undefined): TvSettingGroup[] =>
  ov ? TV_SETTING_GROUP_KEYS.filter((g) => TV_SETTING_GROUPS[g].keys.some((k) => ov[k] !== undefined)) : [];
/** ค่าที่เครื่องนี้ใช้จริง = ค่ากลาง + หัวข้อที่ตั้งเอง */
export function mergeTvSettings(base: TvSettings, ov: unknown): TvSettings {
  return { ...base, ...cleanTvOverride(ov) };
}
/** ตัดค่าเฉพาะหัวข้อที่เลือกตั้งเอง จากค่าที่รวมแล้ว (หน้า /admin/tv ใช้ตอนบันทึก) */
export function pickOverride(s: TvSettings, groups: Iterable<TvSettingGroup>): TvDeviceOverride {
  const out: Record<string, unknown> = {};
  for (const g of groups) for (const k of TV_SETTING_GROUPS[g].keys) out[k] = s[k];
  return out as TvDeviceOverride;
}

const idxOr = (list: TvPlaylistItem[], k: string) => { const i = list.findIndex((x) => x.dept === k); return i < 0 ? 99 : i; };

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** ตอนนี้อยู่ในช่วงกลางคืนไหม (เวลาไทย · ข้ามเที่ยงคืนได้) */
export function isNightAt(night: TvSettings["night"], d: Date): boolean {
  if (!night.on) return false;
  const m = bangkokClock(d).min, f = toMin(night.from), t = toMin(night.to);
  if (f === t) return false;
  return f < t ? m >= f && m < t : m >= f || m < t;
}

// ── สกรีนเซฟเวอร์ Windows (มินิพีซี · โปรแกรม ERPScreensaver) ──
/** เครื่องนี้เป็นโปรแกรมสกรีนเซฟเวอร์ไหม — ดูจาก user agent ที่โปรแกรมต่อท้าย "ERPScreensaver/<เวอร์ชัน>"
 *  สกรีนเซฟเวอร์โชว์เฉพาะตอนเครื่องว่าง → เงียบตอนมีคนใช้เครื่อง = ปกติ (ไม่นับว่าทีวีหลุด · ไม่แจ้ง Discord) */
export function isScreensaverAgent(agent: string | null | undefined): boolean {
  return !!agent && /\bERPScreensaver\/\d/i.test(agent);
}

/** เลขรุ่นโปรแกรมสกรีนเซฟเวอร์จาก user agent ("ERPScreensaver/1.0.1" → "1.0.1") · ไม่ใช่สกรีนเซฟเวอร์ = null */
export function screensaverVersionOf(agent: string | null | undefined): string | null {
  return agent?.match(/\bERPScreensaver\/(\d+(?:\.\d+)*)/i)?.[1] ?? null;
}
/** รุ่น a เก่ากว่า b ไหม (เทียบทีละตัวเลข "1.0.9" < "1.0.10") · อ่านไม่ออก = false */
export function isOlderVersion(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  if ([...pa, ...pb].some((n) => !Number.isFinite(n))) return false;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] ?? 0, y = pb[i] ?? 0;
    if (x !== y) return x < y;
  }
  return false;
}
/** ตัวติดตั้งรุ่นล่าสุด (อ่านจาก latest.yml ของ electron-updater ที่ erp-img /dl/erp-screensaver/) */
export type ScreensaverRelease = { version: string; file: string; size: number | null; url: string };
/** โฟลเดอร์ดาวน์โหลดบนตัวเสิร์ฟรูป erp-img (เส้น /dl/ = เฉพาะโฟลเดอร์ downloads/ ใน R2) */
export const SCREENSAVER_DL_PATH = "/dl/erp-screensaver/";
/** แกะ latest.yml → รุ่น + ชื่อไฟล์ + ขนาด (ไฟล์ .exe ตัวแรก) · อ่านไม่ออก = null */
export function parseScreensaverLatest(yml: string, base: string): ScreensaverRelease | null {
  const version = yml.match(/^version:\s*['"]?([\d.]+)['"]?\s*$/m)?.[1];
  const file = yml.match(/url:\s*['"]?([^\s'"]+\.exe)['"]?/)?.[1] ?? yml.match(/^path:\s*['"]?([^\s'"]+\.exe)['"]?/m)?.[1];
  if (!version || !file || !/^[\w.-]+$/.test(file)) return null;
  const size = Number(yml.match(/^\s*size:\s*(\d+)/m)?.[1]);
  return { version, file, size: Number.isFinite(size) && size > 0 ? size : null, url: `${base.replace(/\/+$/, "")}${SCREENSAVER_DL_PATH}${file}` };
}

/** ช่วงกลางคืน + ช่วงผ่อนหลังเช้า (ทีวีเปิดเครื่อง/ต่อเน็ตอยู่) — ไม่นับว่า "ทีวีหลุด" (ทีวีปิดตามตั้งเวลาของทีวีเอง) */
export function offlineCheckPaused(night: TvSettings["night"], d: Date, graceMin: number): boolean {
  if (!night.on) return false;
  if (isNightAt(night, d)) return true;
  const m = bangkokClock(d).min, t = toMin(night.to);
  const since = (m - t + 1440) % 1440;
  return since < graceMin;
}

/** จอที่จะวน (ปิด/ไม่รู้จัก ตัดออก · ข้ามจอว่างถ้าตั้งไว้ · ว่างหมด = เอาจอแรกไว้ไม่ให้จอดำ) */
export function activeScreens<T extends { dept: DeptKey; summary: DeptSummary | null }>(settings: TvSettings, screens: T[]): T[] {
  const on = settings.playlist.filter((p) => p.on).map((p) => screens.find((s) => s.dept === p.dept)).filter((s): s is T => !!s);
  if (!settings.skipEmpty) return on;
  const full = on.filter((s) => !deptIsEmpty(s.summary));
  return full.length ? full : on.slice(0, 1);
}

/** เทียบ 2 รอบดึงข้อมูล → งานใหม่ / งานที่หายไป (เสร็จ) — ใช้เล่นเสียงข่าวดี */
export function workDiff(prev: Set<string> | null, next: Set<string>): { added: number; removed: number } {
  if (!prev) return { added: 0, removed: 0 };
  let added = 0, removed = 0;
  for (const k of next) if (!prev.has(k)) added++;
  for (const k of prev) if (!next.has(k)) removed++;
  return { added, removed };
}

// ── เสียงทีวี (ตาราง erp_tv_sounds · ของกลาง sound-slot) ──
// ช่องกลาง = new / done / alert / stale · ช่องเฉพาะแผนก = "<ชนิด>@<แผนก>" (ไม่มีไฟล์ = ใช้ช่องกลาง → ไม่มีอีก = เสียงสังเคราะห์ของระบบ)
export const TV_SOUND_KINDS = ["new", "done", "alert", "stale"] as const;
export type TvSoundKind = (typeof TV_SOUND_KINDS)[number];
export const TV_SOUND_MAX_SEC = 5;
export const TV_SOUND_INFO: Record<TvSoundKind, { label: string; when: string; base: string }> = {
  new: { label: "งานเข้าใหม่", when: "มีงานใหม่โผล่บนจอ", base: "ติ๊ง-ต่อง ขึ้น" },
  done: { label: "งานเสร็จ (ข่าวดี)", when: "งานหายไปจากรายการ = เสร็จแล้ว", base: "ติ๊ง 3 โน้ต" },
  alert: { label: "เตือนกล่องแดง", when: "กล่องเพิ่งเปลี่ยนเป็นสีแดง (เกินเกณฑ์)", base: "ตื๊ด-ตื๊ด ต่ำ" },
  stale: { label: "ข้อมูลไม่อัปเดต", when: "จอดึงข้อมูลไม่ได้นานเกินที่ตั้ง", base: "ตึ้ง ต่ำยาว" },
};
export const tvSoundKey = (kind: TvSoundKind, dept?: DeptKey | null) => (dept ? `${kind}@${dept}` : kind);
export function parseTvSoundKey(k: unknown): { kind: TvSoundKind; dept: DeptKey | null } | null {
  if (typeof k !== "string" || k.length > 60) return null;
  const [kind, dept, extra] = k.split("@");
  if (extra !== undefined || !(TV_SOUND_KINDS as readonly string[]).includes(kind)) return null;
  if (dept === undefined) return { kind: kind as TvSoundKind, dept: null };
  return deptByKey(dept) ? { kind: kind as TvSoundKind, dept: dept as DeptKey } : null;
}
/** ช่องที่จะเล่นจริง: แผนกมีไฟล์ → ช่องแผนก · ไม่งั้นช่องกลางมีไฟล์ → ช่องกลาง · ไม่มีเลย = null (ใช้เสียงสังเคราะห์) */
export function pickTvSoundKey(hasAudio: (key: string) => boolean, kind: TvSoundKind, dept: DeptKey | null): string | null {
  if (dept && hasAudio(tvSoundKey(kind, dept))) return tvSoundKey(kind, dept);
  return hasAudio(kind) ? kind : null;
}
/** ควรเล่นเสียงเตือนรอบนี้ไหม — กล่องแดงใหม่ = ดังทันที · ยังแดงอยู่ = ดังซ้ำเมื่อครบ repeatMin (0 = ไม่ซ้ำ)
 *  รอบแรกหลังเปิดจอ (prev = null) ไม่ดัง — ผู้เรียกตั้ง lastAt = ตอนนั้น ถ้ามีกล่องแดงค้าง จะได้ดังซ้ำตามรอบ */
export function alertSoundDue(prev: Set<string> | null, next: Set<string>, lastAt: number | null, now: number, repeatMin: number): boolean {
  if (!next.size) return false;
  if (!prev) return false;
  for (const k of next) if (!prev.has(k)) return true;
  return repeatMin > 0 && lastAt !== null && now - lastAt >= repeatMin * 60_000;
}
